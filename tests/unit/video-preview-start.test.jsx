// @vitest-environment jsdom
import {createRef} from "react";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import AnimationPreview from "../../src/components/animation/AnimationPreview.jsx";
import {soundtrack} from "../../src/lib/video/preview-audio.js";

vi.mock("../../src/components/animation/AnimationTimeline.jsx",()=>({default:()=>null}));
vi.mock("../../src/components/animation/AnimationWorkspace.jsx",()=>({Flyout:({children})=>children}));
vi.mock("../../src/components/animation/DirectorControls.jsx",()=>({Choice:()=>null}));

afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

const voice={kind:"voice",src:"take",start:0,duration:4,volume:1,tempo:1};
function preview(tracks=[voice],resume=vi.fn(async()=>{}),props={}) {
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
    createGain() {return {connect(){},gain:{value:1,cancelScheduledValues(){},setValueAtTime(value){this.value=value;},linearRampToValueAtTime(){}}};}
    createMediaElementSource(clip) {return {connect(node){clip.gain=node.gain;}};}
    async close() {}
  });
  const {container}=render(<AnimationPreview ref={ref} tracks={tracks} preview="<main/>" duration={8} width={640} height={360} autoPlay={false} {...props}/>);
  const source=container.querySelector("iframe").contentWindow;
  const post=vi.spyOn(source,"postMessage").mockImplementation(()=>{});
  const report=data=>act(()=>{window.dispatchEvent(new MessageEvent("message",{source,data:{source:"animation-preview",...data}}));});
  report({type:"ready",duration:8,controllable:true});
  const toggle=()=>fireEvent.click(container.querySelector(".an-play"));
  const starts=()=>post.mock.calls.map(([message])=>message).filter(m=>m.type==="play");
  return {clips,toggle,starts,report,ref,post};
}

function phone(resume) {
  vi.stubGlobal("matchMedia",()=>({matches:true,addEventListener(){},removeEventListener(){}}));
  let paint, device;
  vi.stubGlobal("requestAnimationFrame",fn=>{paint=fn;return 1;});
  vi.stubGlobal("cancelAnimationFrame",()=>{paint=null;});
  const run=preview([{...voice,src:"data:audio/wav;base64,AA=="}],resume,{
    workbench:true, onFrame:vi.fn(),scenes:[{index:1,start:0,duration:4,ready:true},{index:2,start:4,duration:4,ready:true}],
  });
  const nodes=[];
  Object.assign(AudioContext.prototype,{
    state:"running",
    decodeAudioData:async()=>({duration:4}),
    createBufferSource(){
      device=this;
      const node={connect(){},disconnect(){},start:vi.fn(),stop:vi.fn(),playbackRate:{}};
      nodes.push(node);return node;
    },
    createGain(){return {context:this,connect(){},disconnect(){},gain:{cancelScheduledValues(){},setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){}}};},
  });
  return {...run,nodes,tick:time=>act(()=>{device.currentTime=time;paint();})};
}

it("keeps the phone editor on the audio clock when old frame messages arrive, including pause and a manual seek",async()=>{
  const {toggle,tick,clips,nodes,report,starts,post,ref}=phone();
  const seek=screen.getByLabelText("Playback position");
  fireEvent.click(screen.getByLabelText("Show timeline"));
  expect(screen.getByLabelText("Hide timeline")).toBeTruthy();
  await act(async()=>toggle());
  expect(starts()).toEqual([]);
  expect(clips).toHaveLength(0);
  expect(nodes).toHaveLength(1);
  tick(.55);
  report({type:"time",time:0,playing:false});
  report({type:"audio-clock",time:.01});
  expect(ref.current.time()).toBeCloseTo(.525);
  const paints=()=>post.mock.calls.map(([data])=>data).filter(m=>m.request<0);
  expect(paints()).toHaveLength(1);
  report({type:"time",request:paints()[0].request,time:0,playing:false});
  expect(paints().at(-1).time).toBeCloseTo(.525);
  toggle();
  expect(nodes[0].stop).toHaveBeenCalledTimes(2);
  expect(post.mock.calls.at(-1)[0]).toMatchObject({type:"seek",request:expect.any(Number)});
  fireEvent.change(seek,{target:{value:"2.5"}});
  report({type:"time",request:paints().at(-1).request,time:.525,playing:false});
  expect(ref.current.time()).toBe(2.5);
  await act(async()=>toggle());
  expect(nodes[1].start).toHaveBeenCalledWith(expect.any(Number),2.5);
  fireEvent.change(seek,{target:{value:"3.2"}});
  expect(nodes[1].stop).toHaveBeenCalledTimes(2);
  expect(ref.current.time()).toBe(3.2);
});

it("holds the phone audio clock for a late illustration and resumes only an uninterrupted play",async()=>{
  const {toggle,tick,nodes,report,ref}=phone();
  await act(async()=>toggle());
  tick(.6);
  const position=ref.current.time();
  report({type:"pictures",state:"loading",time:position});
  expect(nodes[0].stop).toHaveBeenCalled();
  expect(screen.getByText("Loading artwork…")).toBeTruthy();
  report({type:"pictures",state:"ready"});
  await act(async()=>{});
  expect(nodes[1].start).toHaveBeenCalledWith(expect.any(Number),position);
  report({type:"pictures",state:"loading",time:position});
  act(()=>ref.current.seek(2));
  report({type:"pictures",state:"ready"});
  await act(async()=>{});
  expect(nodes).toHaveLength(2);
  expect(ref.current.time()).toBe(2);
});

it("cancels a phone start during device wake-up and stops output when leaving the page",async()=>{
  let wake;
  const resume=vi.fn(async()=>{}).mockImplementationOnce(()=>new Promise(resolve=>{wake=resolve;}));
  const {toggle,nodes}=phone(resume);
  toggle();toggle();
  await act(async()=>wake());
  expect(nodes).toHaveLength(0);
  await act(async()=>toggle());
  expect(nodes).toHaveLength(1);
  vi.spyOn(document,"hidden","get").mockReturnValue(true);
  act(()=>document.dispatchEvent(new Event("visibilitychange")));
  expect(nodes[0].stop).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Play")).toBeTruthy();
});

it("ignores intermediate seek responses and references only the frame where a finger lifts",async()=>{
  const {toggle,ref,post,report}=phone();
  const seek=screen.getByLabelText("Playback position");
  seek.setPointerCapture=vi.fn();
  vi.stubGlobal("PointerEvent",class extends MouseEvent {
    pointerId=42;isPrimary=true;
  });
  await act(async()=>toggle());
  fireEvent.pointerDown(seek,{button:0});
  expect(seek.setPointerCapture).toHaveBeenCalledWith(42);
  fireEvent.change(seek,{target:{value:"1"}});
  fireEvent.change(seek,{target:{value:"2.5"}});
  report({type:"time",time:1,playing:false});
  expect(ref.current.time()).toBe(2.5);
  fireEvent.pointerUp(seek);
  const last=post.mock.calls.at(-1)[0];
  expect(last).toMatchObject({type:"seek",time:2.5});
  expect(last.request).toBeGreaterThan(0);
  report({...last,type:"time",playing:false});
  expect(ref.current.pendingFrame()).toBe(false);
});

it("bounds a shot loop on the phone audio device before the next image can paint",async()=>{
  const {toggle,nodes,tick,ref}=phone();
  await act(async()=>toggle());
  tick(.55);
  await act(async()=>fireEvent.change(screen.getByLabelText("Repeat"),{target:{value:"shot"}}));
  const loop=nodes.at(-1);
  expect(loop.start).toHaveBeenCalledWith(expect.any(Number),expect.closeTo(.525));
  expect(loop.stop).toHaveBeenCalledWith(expect.closeTo(4.05));
  await act(async()=>tick(4.12));
  expect(nodes.at(-1)).not.toBe(loop);
  expect(nodes.at(-1).start).toHaveBeenCalledWith(expect.any(Number),0);
  expect(ref.current.time()).toBe(0);
});

it("cancels a pending speed change when returning to 1× without restarting old decoders",async()=>{
  const {toggle,clips,nodes,starts,tick}=phone();
  await act(async()=>toggle());
  tick(.55);
  const speed=screen.getByLabelText("Speed");
  fireEvent.change(speed,{target:{value:"1.5"}});
  expect(clips).toHaveLength(1);
  expect(nodes[0].stop).toHaveBeenCalledTimes(2);
  await act(async()=>fireEvent.change(speed,{target:{value:"1"}}));
  await act(async()=>clips[0].ready());
  expect(clips[0].play).not.toHaveBeenCalled();
  expect(starts()).toEqual([]);
  expect(nodes.at(-1).start).toHaveBeenCalledWith(expect.any(Number),expect.closeTo(.525));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("does not re-seek a buffered media element until the outstanding seek settles",async()=>{
  const {clips}=preview();
  const bus=soundtrack([voice]);
  clips[0].ready();
  bus.sync(1,true,1.5);
  expect(clips[0].seeks).toEqual([1]);
  await act(async()=>{});
  bus.sync(1.5,true,1.5);
  bus.sync(2,true,1.5);
  expect(clips[0].seeks).toEqual([1]);
  clips[0].seeking=false;
  bus.sync(2.5,true,1.5);
  expect(clips[0].seeks).toEqual([1,2.5]);
  bus.close();
});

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
  expect(clips[0].play).toHaveBeenCalledOnce();
  report({type:"time",time:.008,playing:true});
  report({type:"audio-clock",time:.016});
  expect(clips[0].seeks).toEqual([]);
  expect(clips[0].play).toHaveBeenCalledOnce();
  expect(clips[1].gain.value).toBe(0);
  expect(clips[1].paused).toBe(true);
  report({type:"audio-clock",time:.155});
  expect(clips[1].gain.value).toBe(1);
  expect(clips[1].paused).toBe(false);
  expect(clips[1].seeks).toEqual([]);
  expect(clips[2].play).not.toHaveBeenCalled();
});

it("does not release the film at metadata or chase ticks while the decoder is starting",async()=>{
  const {toggle,clips,starts,report}=preview();
  toggle();
  const clip=clips[0];
  await act(async()=>{clip.readyState=1;clip.dispatchEvent(new Event("loadedmetadata"));});
  expect(starts()).toEqual([]);
  let finish;
  clip.play.mockImplementationOnce(()=>new Promise(resolve=>{clip.paused=false;finish=resolve;}));
  await act(async()=>{clip.ready();});
  expect(starts()).toEqual([]);
  report({type:"time",time:0,playing:true});
  report({type:"audio-clock",time:.5});
  expect(clip.seeks).toEqual([]);
  expect(clip.play).toHaveBeenCalledOnce();
  await act(async()=>{finish();});
  expect(starts()).toEqual([{type:"play",time:0}]);
  report({type:"audio-clock",time:.016});
  expect(clip.play).toHaveBeenCalledOnce();
  expect(clip.seeks).toEqual([]);
});

it("waits for a cold output clock even if resume and canplay have already resolved",async()=>{
  const {toggle,clips,starts}=preview();
  let rendered=0, frame;
  AudioContext.prototype.getOutputTimestamp=()=>({contextTime:rendered});
  vi.stubGlobal("requestAnimationFrame",fn=>{frame=fn;return 1;});
  toggle();
  await act(async()=>{clips[0].ready();});
  expect(clips[0].play).not.toHaveBeenCalled();
  expect(starts()).toEqual([]);
  await act(async()=>{rendered=.012;frame();});
  expect(clips[0].play).toHaveBeenCalledOnce();
  expect(starts()).toEqual([{type:"play",time:0}]);
});

it("stops all opening clips on cancellation while one play promise is outstanding",async()=>{
  const {toggle,clips,starts,ref}=preview([voice,{...voice,kind:"music",src:"song"}]);
  toggle();
  let finish;
  clips[0].play.mockImplementationOnce(()=>new Promise(resolve=>{clips[0].paused=false;finish=resolve;}));
  await act(async()=>{clips.forEach(clip=>clip.ready());});
  expect(starts()).toEqual([]);
  expect(clips[0].paused).toBe(false);
  expect(clips[0].gain.value).toBe(0);
  expect(clips[1].paused).toBe(true);
  expect(clips[1].play).toHaveBeenCalledOnce();
  act(()=>ref.current.seek(1));
  expect(clips.every(clip=>clip.paused)).toBe(true);
  await act(async()=>{finish();});
  expect(clips.every(clip=>clip.play.mock.calls.length===1)).toBe(true);
  expect(starts()).toEqual([]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("never starts clips before capture when preparing a recording",async()=>{
  const {clips}=preview();
  const bus=soundtrack([voice,{...voice,kind:"music",src:"song"}]);
  const ready=bus.prepare(0,1,{signal:new AbortController().signal,recording:true});
  clips.forEach(clip=>clip.ready());
  await ready;
  expect(clips.every(clip=>clip.play.mock.calls.length===0)).toBe(true);
  bus.sync(0,true);
  expect(clips.every(clip=>clip.play.mock.calls.length===1)).toBe(true);
  bus.close();
});

it("keeps the first frame stopped after a rejected play and lets the user retry",async()=>{
  const {toggle,clips,starts}=preview();
  toggle();
  clips[0].play.mockRejectedValueOnce(new Error("start failed"));
  await act(async()=>{clips[0].ready();});
  expect(starts()).toEqual([]);
  expect(screen.getByRole("alert")).toBeTruthy();
  toggle();
  await act(async()=>{clips[1].ready();});
  expect(starts()).toEqual([{type:"play",time:0}]);
  expect(screen.queryByRole("alert")).toBeNull();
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
