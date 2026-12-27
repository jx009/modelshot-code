// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import AnimationStudio from "../../src/components/animation/AnimationStudio";
import {api} from "../../src/lib/client-api";
import {prepareAnimation} from "../../src/lib/video/animation-media";

vi.mock("../../src/lib/client-api",()=>({api:vi.fn(),requestKey:()=>"key"}));
vi.mock("../../src/lib/video/animation-media",async original=>({...await original(),prepareAnimation:vi.fn()}));
vi.mock("next-intl",()=>({useLocale:()=>"zh"}));
vi.mock("../../src/components/ui/NavigationLink",()=>({default:()=>null}));
vi.mock("../../src/components/ui/Modal",()=>({default:({children})=><div role="dialog">{children}</div>}));
vi.mock("../../src/components/video/VideoProjectManager",()=>({default:()=>null,useVideoProjects:()=>({open:false})}));
vi.mock("../../src/i18n/navigation",()=>({Link:()=>null}));
vi.mock("../../src/hooks/useNavigationRouter",()=>({useNavigationRouter:()=>({})}));
vi.mock("../../src/components/animation/AnimationWorkspace",()=>({default:({children})=>children,Flyout:()=>null}));
vi.mock("../../src/components/animation/Inspector",()=>({Inspector:()=>null,ToolRail:()=>null}));
vi.mock("../../src/components/animation/AnimationStatement",()=>({default:()=>null,ProductionSpend:()=>null,useProductionCredits:()=>null}));
vi.mock("../../src/components/animation/ExportPanel",()=>({default:()=>null,useFilmExports:()=>({jobs:[]})}));
vi.mock("../../src/components/animation/StudioComposer",()=>({default:()=>null,ComposerParameters:()=>null,DirectorChoice:()=>null}));
const seek=vi.fn();
vi.mock("../../src/components/animation/AnimationPreview",async()=>{
  const {useImperativeHandle}=await import("react");
  return {default:function Preview({ref,initialTime,onStart}) {
    useImperativeHandle(ref,()=>({seek,time:()=>initialTime,pause:vi.fn()}));
    return <button type="button" data-start={initialTime} onClick={onStart}>整片播放</button>;
  }};
});

const shots=Array.from({length:57},(_,i)=>({
  index:i+1,shotId:"shot-"+(i+1),start:i*9,duration:9,ready:true,title:"标题 "+(i+1),
  narration:"第 "+(i+1)+" 句旁白",voiceId:"take-"+(i+1),voiceDuration:2,
}));
const file={id:"new",preview:"<html/>",mode:"scenes",duration:513,ratio:"16:9",scenes:shots,
  tracks:[{kind:"music",src:"music"},{kind:"voice",shot:46,event:0,src:"other"},
    {kind:"voice",shot:47,event:0,src:"data:audio/wav;base64,TkVX"}]};
const original={...file,id:"old",tracks:[],createdAt:"2026-12-20",version:2,
  scenes:[shots[0],{...shots[46],index:2,start:9,voiceId:"original",voiceSourceOffset:.5,voiceTempo:1.1}]};
const advance=(ms=1)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms);});
let play;
beforeEach(()=>{
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  HTMLElement.prototype.scrollIntoView=vi.fn();
  vi.spyOn(document,"hidden","get").mockReturnValue(false);
  const active=new WeakSet();
  vi.spyOn(HTMLMediaElement.prototype,"paused","get").mockImplementation(function(){return !active.has(this);});
  play=vi.spyOn(HTMLMediaElement.prototype,"play").mockImplementation(async function(){
    active.add(this);this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(function(){active.delete(this);});
  prepareAnimation.mockImplementation(async data=>data);
});
afterEach(()=>{cleanup();delete HTMLElement.prototype.scrollIntoView;vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});

async function open({targets=["shot-47"],operation="revoice",current=file,previous=original}={}) {
  const snapshot={account:"owner",fileId:current.id,versions:[2],shared:[],
    session:{id:"session",kind:"html",name:"长片",duration:513,width:1280,height:720,ratio:"16:9",messages:[{id:"u",role:"user",text:"拍一段视频"}]},
    run:{id:"run",status:"candidate",version:3,steps:1,revision:10,usage:{operation,voiceTargets:targets,fromVersion:2,credits:1}}};
  api.mockImplementation(async url=>{
    if (url.includes("catalog=1")) return {models:[],voices:[]};
    if (url.includes("open=1")) return snapshot;
    if (url.includes("/files?")) return url.includes("version=2")?previous:current;
    throw new Error(url);
  });
  const view=render(<AnimationStudio sessionId="session"/>);
  await advance();
  return view;
}

it("opens on the revoiced shot, plays only its existing take, stops and replays without a new request",async()=>{
  const {container}=await open();
  expect(screen.getByText("整片播放").dataset.start).toBe("414");
  const card=within(screen.getByRole("region",{name:"第 47 镜 · 新版旁白"}));
  expect(card.getByText("第 47 句旁白")).toBeTruthy();
  expect(card.queryByRole("button",{name:"选择换声片段"})).toBeNull();
  const audio=container.querySelector(".vs-shot-audition audio");
  const requests=api.mock.calls.length;
  expect(play).not.toHaveBeenCalled();
  fireEvent.click(card.getByText("只听本段"));
  expect(seek).toHaveBeenCalledWith(414);
  expect(audio.src).toBe(file.tracks[2].src);
  expect(audio.paused).toBe(false);
  audio.currentTime=2;
  await advance(80);
  expect(audio.paused).toBe(true);
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.click(card.getByText("只听本段"));
  expect(audio.currentTime).toBe(0);
  fireEvent.click(screen.getByText("整片播放"));
  expect(audio.paused).toBe(true);
  expect(api.mock.calls).toHaveLength(requests);
});

it("offers only changed shots in film order and cancels the previous take when switching",async()=>{
  const {container}=await open({targets:["shot-47","shot-3"]});
  const audio=container.querySelector(".vs-shot-audition audio");
  fireEvent.click(screen.getByText("只听本段"));
  expect(audio.getAttribute("src")).toBe("/api/assets/take-3");
  fireEvent.click(screen.getByRole("button",{name:"选择换声片段"}));
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.click(screen.getByRole("option",{name:/第 47 镜/}));
  expect(audio.paused).toBe(true);
  expect(seek).toHaveBeenLastCalledWith(414);
  fireEvent.click(screen.getByText("只听本段"));
  expect(container.querySelector(".vs-shot-audition audio").src).toBe(file.tracks[2].src);
  expect(play).toHaveBeenCalledTimes(2);
});

it("compares the same shot ID in a retimed original and stops the other recording on each switch",async()=>{
  const {container}=await open();
  const audio=container.querySelector(".vs-shot-audition audio");
  fireEvent.click(screen.getByText("只听本段"));
  fireEvent.click(screen.getByText("对比原版"));await advance();
  expect(audio.paused).toBe(true);
  const dialog=screen.getByRole("dialog"),view=within(dialog);
  expect(view.getByText("整片播放").dataset.start).toBe("9");
  expect(view.getByText("第 2 镜 · 原版旁白")).toBeTruthy();
  fireEvent.click(view.getByText("只听本段"));
  const old=dialog.querySelector("audio");
  expect(old.getAttribute("src")).toBe("/api/assets/original");
  expect(old.currentTime).toBe(.5);
  expect(old.playbackRate).toBe(1.1);
  fireEvent.click(view.getByText(/对齐切换/));
  expect(old.paused).toBe(true);
  expect(view.getByText("第 47 镜 · 新版旁白")).toBeTruthy();
  expect(view.getByText("整片播放").dataset.start).toBe("414");
  expect(api.mock.calls.some(([,options])=>options?.method==="POST")).toBe(false);
});

it("can play before the rest of a long soundtrack finishes, without resetting at handoff",async()=>{
  let finish;
  prepareAnimation.mockImplementationOnce((data,session,signal,visual)=>{
    visual({...data,preparing:true,tracks:[]});
    return new Promise(resolve=>{finish=()=>resolve(data);});
  });
  const {container}=await open();
  fireEvent.click(screen.getByText("只听本段"));
  const audio=container.querySelector(".vs-shot-audition audio");
  expect(audio.getAttribute("src")).toBe("/api/assets/take-47");
  expect(screen.getByText("应用新版").disabled).toBe(true);
  await act(async()=>finish());
  expect(container.querySelector(".vs-shot-audition audio")).toBe(audio);
  expect(audio.paused).toBe(false);
  expect(play).toHaveBeenCalledTimes(1);
  expect(screen.getByText("应用新版").disabled).toBe(false);
});

it("pauses, scrubs and resumes within the selected take without confirming a required speech review",async()=>{
  const current={...file,scenes:shots.map(s=>s.index===47?{...s,voiceReview:{status:"review"}}:s)};
  const {container}=await open({current});
  const card=within(screen.getByRole("region",{name:"第 47 镜 · 新版旁白"}));
  const audio=container.querySelector(".vs-shot-audition audio");
  fireEvent.click(card.getByText("只听本段"));
  audio.currentTime=.75;await advance(35);
  fireEvent.click(card.getByText("暂停"));
  expect(audio.paused).toBe(true);
  fireEvent.change(card.getByRole("slider"),{target:{value:"1.2"}});
  fireEvent.click(card.getByText("只听本段"));
  expect(audio.currentTime).toBe(1.2);
  audio.currentTime=2;await advance(60);
  expect(audio.paused).toBe(true);
  expect(screen.getByText("应用新版").disabled).toBe(true);
  expect(screen.getByText("已听完，确认人声完整").disabled).toBe(true);
});

it("does not substitute another take for a silent original",async()=>{
  const previous={...original,scenes:original.scenes.map(s=>({...s,voiceId:null}))};
  await open({previous});
  fireEvent.click(screen.getByText("对比原版"));await advance();
  const dialog=within(screen.getByRole("dialog"));
  expect(dialog.getByText("原版第 2 镜没有旁白")).toBeTruthy();
  expect(dialog.queryByText("只听本段")).toBeNull();
  expect(play).not.toHaveBeenCalled();
});

it.each([{operation:"shot"},{targets:["unknown"]},{targets:[]}])("never guesses a recording for unrelated edits or missing IDs %j",async args=>{
  await open(args);
  expect(screen.queryByText("只听本段")).toBeNull();
  expect(screen.getByText("预览候选版，再决定是否应用")).toBeTruthy();
});
