// @vitest-environment jsdom
import {createRef} from "react";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import AnimationPreview from "../../src/components/animation/AnimationPreview.jsx";

vi.mock("../../src/components/animation/AnimationTimeline.jsx",()=>({default:()=>null}));
vi.mock("../../src/components/animation/AnimationWorkspace.jsx",()=>({Flyout:()=>null}));
vi.mock("../../src/components/animation/DirectorControls.jsx",()=>({Choice:()=>null}));

afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

const voice={kind:"voice",src:"take",start:0,duration:4,volume:1,tempo:1};
function preview(tracks=[voice],resume=vi.fn(async()=>{})) {
  const clips=[],ref=createRef();
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  vi.spyOn(document,"hidden","get").mockReturnValue(false);
  vi.stubGlobal("Audio",class extends EventTarget {
    constructor() {super();clips.push(this);}
    readyState=0;duration=12;paused=true;seeking=false;position=0;seeks=[];
    set currentTime(value) {this.seeking=true;this.position=value;this.seeks.push(value);}
    get currentTime() {return this.position;}
    play=vi.fn(async()=>{this.paused=false;});
    pause() {this.paused=true;}
    load() {}
    removeAttribute() {}
    ready() {this.readyState=3;this.dispatchEvent(new Event("canplay"));}
  });
  vi.stubGlobal("AudioContext",class {
    resume=resume;currentTime=0;
    createMediaStreamDestination() {return {stream:{getTracks:()=>[]}};}
    createGain() {return {connect(){},gain:{value:1,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){}}};}
    createMediaElementSource() {return {connect(){}};}
    close() {}
  });
  const {container}=render(<AnimationPreview ref={ref} tracks={tracks} preview="<main/>" duration={8} width={640} height={360} autoPlay={false}/>);
  const source=container.querySelector("iframe").contentWindow;
  const post=vi.spyOn(source,"postMessage").mockImplementation(()=>{});
  const report=data=>act(()=>{window.dispatchEvent(new MessageEvent("message",{source,data:{source:"animation-preview",...data}}));});
  report({type:"ready",duration:8,controllable:true});
  const toggle=()=>fireEvent.click(container.querySelector(".an-play"));
  const starts=()=>post.mock.calls.map(([message])=>message).filter(m=>m.type==="play");
  return {clips,toggle,starts,report,ref};
}

it("holds the first frame for both the output device and the opening mix, not later dialogue",async()=>{
  let wake;
  const resume=vi.fn(()=>new Promise(resolve=>{wake=resolve;}));
  const {toggle,clips,starts,report}=preview([voice,{...voice,kind:"score",start:.15,src:"music"},{...voice,start:4,src:"next"}],resume);
  toggle();
  expect(resume).toHaveBeenCalledOnce();
  report({type:"audio-clock",time:.8});
  await act(async()=>{clips[0].ready();clips[1].ready();});
  expect(starts()).toEqual([]);
  expect(clips[0].play).not.toHaveBeenCalled();
  await act(async()=>{wake();});
  expect(starts()).toEqual([{type:"play",time:0}]);
  report({type:"time",time:.008,playing:true});
  report({type:"audio-clock",time:.016});
  expect(clips[0].seeks).toEqual([]);
  expect(clips[0].play).toHaveBeenCalledOnce();
  expect(clips[1].play).not.toHaveBeenCalled();
  expect(clips[2].play).not.toHaveBeenCalled();
});

it("does not release the film at metadata or chase ticks while the decoder is starting",async()=>{
  const {toggle,clips,starts,report}=preview();
  toggle();
  const clip=clips[0];
  await act(async()=>{clip.readyState=1;clip.dispatchEvent(new Event("loadedmetadata"));});
  expect(starts()).toEqual([]);
  await act(async()=>{clip.ready();});
  expect(starts()).toEqual([{type:"play",time:0}]);
  let finish;
  clip.play.mockImplementationOnce(()=>new Promise(resolve=>{clip.paused=false;finish=resolve;}));
  report({type:"time",time:0,playing:true});
  report({type:"audio-clock",time:.3});
  expect(clip.seeks).toEqual([]);
  expect(clip.play).toHaveBeenCalledOnce();
  await act(async()=>{finish();});
});

it("cancels a cold start on seek and waits for the trimmed, retimed source to settle on retry",async()=>{
  const {toggle,clips,starts,ref}=preview([{...voice,offset:.5,tempo:1.25}]);
  toggle();
  act(()=>ref.current.seek(2));
  await act(async()=>{clips[0].ready();});
  expect(starts()).toEqual([]);
  expect(clips[0].seeks).toEqual([]);
  await act(async()=>{toggle();});
  expect(clips[0].seeks).toEqual([3]);
  expect(starts()).toEqual([]);
  await act(async()=>{clips[0].seeking=false;clips[0].dispatchEvent(new Event("seeked"));});
  expect(starts()).toEqual([{type:"play",time:2}]);
  expect(clips).toHaveLength(1);
});

it("allows a second click to cancel, with no late restart or error",async()=>{
  const {toggle,clips,starts}=preview();
  toggle();toggle();
  await act(async()=>{clips[0].ready();});
  expect(starts()).toEqual([]);
  expect(screen.queryByRole("alert")).toBeNull();
  await act(async()=>{toggle();});
  expect(starts()).toEqual([{type:"play",time:0}]);
});

it("keeps the playhead stopped on timeout and lets the user choose silent playback",async()=>{
  vi.useFakeTimers();
  const {toggle,starts}=preview();
  toggle();
  await act(async()=>{await vi.advanceTimersByTimeAsync(8100);});
  expect(starts()).toEqual([]);
  expect(screen.getByRole("alert").textContent).toMatch(/Audio/);
  fireEvent.click(screen.getByLabelText("Mute preview"));
  toggle();
  expect(starts()).toEqual([{type:"play",time:0}]);
});
