// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AnimationStudio from "../../src/components/animation/AnimationStudio";
import { productionPhase } from "../../src/components/animation/DirectorBoard";
import { animationMessage } from "../../src/components/animation/messages";
import { PageVisibilityContext } from "../../src/components/ui/LocalNavigation";
import ProjectCover from "../../src/components/discover/ProjectCover";
import { api } from "../../src/lib/client-api.js";

vi.mock("../../src/lib/client-api.js", () => ({ api:vi.fn(), requestKey:() => "key" }));
vi.mock("next-intl", () => ({ useLocale:() => "zh" }));
vi.mock("../../src/components/ui/NavigationLink", () => ({ default:() => null }));
vi.mock("../../src/components/video/VideoProjectManager", () => ({ default:() => null, useVideoProjects:() => ({ open:false }) }));
vi.mock("../../src/i18n/navigation", () => ({ Link:() => null }));
vi.mock("../../src/hooks/useNavigationRouter", () => ({ useNavigationRouter:() => ({}) }));
vi.mock("../../src/components/animation/AnimationWorkspace", () => ({ default:({children}) => children, Flyout:() => null }));
vi.mock("../../src/components/animation/Inspector", () => ({ Inspector:() => null, ToolRail:() => null }));
vi.mock("../../src/components/animation/AnimationStatement", () => ({ default:() => null, ProductionSpend:() => null, useProductionCredits:() => null }));
vi.mock("../../src/components/animation/ExportPanel", () => ({ default:() => null, useFilmExports:() => ({ jobs:[] }) }));
vi.mock("../../src/components/animation/StudioComposer", () => ({ default:() => null, ComposerParameters:() => null, DirectorChoice:() => null }));
vi.mock("../../src/components/animation/ShotSketch", () => ({ default:() => null }));
vi.mock("../../src/components/animation/AnimationTimeline", () => ({ Poster:() => null }));
vi.mock("../../src/components/studio/AssetImage", () => ({ default:() => null }));

const shots = Array.from({ length:8 }, (_,i) => ({
  shotId:`s${i+1}`, index:i+1, ready:i<6, voiced:true, narration:"旁白", title:`朝代 ${i+1}`,
  duration:i === 7 ? 16.206 : 10, description:"地图",
}));
const initial = { account:"owner", fileId:"f", versions:[], shared:[], session:{
  id:"s", kind:"html", name:"历史", ratio:"16:9", width:1280, height:720, duration:86.206,
  messages:[{ id:"u", role:"user", text:"中国朝代" }, { id:"plan", role:"assistant", kind:"script",
    plan:{ scenes:shots.map(({title}) => ({ title, duration:16.155 })) } }],
}, run:{ id:"r", status:"running", workerReady:true, revision:123, steps:14, version:2, busy:true,
  usage:{ background:true, speech:true, pendingVisuals:[] },
  progress:{ phase:"visual", operation:"drawing", targets:[7], ready:6, total:8, spoken:8, lines:8, duration:86.206, shots } } };
const done = { ...initial, fileId:"final", run:{ ...initial.run, busy:false, status:"completed", revision:456,
  progress:{ ...initial.run.progress, operation:"", phase:"completed", targets:[], ready:8, shots:shots.map(s => ({ ...s, ready:true })) } } };
const advance = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const watches = () => api.mock.calls.filter(([url]) => url.includes("watch="));
let watch, opening;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback) { this.callback=callback; }
    observe() { this.callback([{ isIntersecting:true }]); }
    disconnect() {}
  });
  watch = vi.fn().mockResolvedValue({ unchanged:true });
  opening = initial;
  api.mockImplementation(async url => {
    if (url.includes("open=1")) return opening;
    if (url.includes("watch=")) return watch();
    if (url.includes("/files?")) return new Promise(() => {});
    if (url.includes("catalog=1")) return { models:[], voices:[] };
    throw new Error(url);
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("renders the current shot on first open while files are still pending, with no preview or edit actions", async () => {
  const { container } = render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  expect(api.mock.calls.some(([url]) => url.includes("/files?"))).toBe(true);
  expect(screen.getAllByText("绘制第 7 镜 · 朝代 7")).toHaveLength(2);
  expect(screen.getByText("画面 · 6/8")).toBeTruthy();
  expect(screen.getByText("人声 · 8/8")).toBeTruthy();
  expect(screen.getByText("规划时长 129.24 秒")).toBeTruthy();
  expect(container.querySelector(".an-state-card").textContent).toMatch(/86.206s.*画面 6\/8.*人声 8\/8/);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("6");
  expect(screen.getAllByText("画面已保存")).toHaveLength(6);
  expect(container.querySelector(".an-frames [data-active=true] h3").textContent).toBe("朝代 7");
  expect(screen.queryByText(/绘制第 1 镜|可预览范围|定位预览|修订本镜/)).toBeNull();
});

it("shows a queue notice and resumes on the next server update without a manual retry",async()=>{
  opening={...initial,run:{...initial.run,busy:false,progress:{...initial.run.progress,phase:"queued",operation:"",targets:[]}}};
  render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  expect(screen.getAllByText(/排队中，空出名额后自动继续/).length).toBeGreaterThan(0);
  expect(screen.getByText("画面 · 6/8")).toBeTruthy();
  watch.mockResolvedValueOnce(initial);
  await advance(3001);
  expect(screen.queryByText(/排队中，空出名额后自动继续/)).toBeNull();
  expect(screen.getAllByText("绘制第 7 镜 · 朝代 7")).toHaveLength(2);
  expect(api.mock.calls.filter(([,options])=>options?.method==="POST")).toHaveLength(0);
});

it("observes a same-revision batch, keeps watching and separates completion from preview loading", async () => {
  const batch = { ...initial, run:{ ...initial.run, progress:{ ...initial.run.progress, operation:"batch", targets:[7,8] } } };
  watch.mockResolvedValueOnce(batch).mockResolvedValueOnce(done);
  const { container } = render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  await advance(3001);
  expect(screen.getAllByText("正在制作画面")).toHaveLength(2);
  expect(screen.getAllByText("绘制第 7、8 镜")).toHaveLength(2);
  await advance(3001);
  expect(watches().map(([url]) => new URL(url, "https://local.invalid").searchParams.get("operation"))).toEqual(["drawing","batch"]);
  expect(container.querySelector(".an-state-card").textContent).toContain("制作完成，正在加载预览");
  expect(screen.queryByText("成片已就绪")).toBeNull();
  expect(screen.getByText("画面 · 8/8")).toBeTruthy();
  expect(api.mock.calls.filter(([,options]) => options?.method === "POST")).toHaveLength(0);
});

it("stops hidden polling, refreshes immediately on return and keeps confirmed counts during reconnect", async () => {
  const studio = visible => <PageVisibilityContext.Provider value={visible}><AnimationStudio sessionId="s"/></PageVisibilityContext.Provider>;
  const { rerender } = render(studio(true));
  await advance(1);
  await advance(1);
  rerender(studio(false));
  const before = watches().length;
  await advance(10000);
  expect(watches()).toHaveLength(before);
  watch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(done);
  rerender(studio(true));
  await advance(1);
  expect(watches()).toHaveLength(before+1);
  expect(screen.getAllByText(/正在重连，显示上次同步的进度/)).toHaveLength(2);
  expect(screen.getByText("画面 · 6/8")).toBeTruthy();
  await advance(6000);
  expect(screen.getByText("画面 · 8/8")).toBeTruthy();
});

it.each([
  ["a rough storyboard", { natural:true, target:50, cues:[{ id:1, start:0, end:4 }, { id:2, start:4, end:12 }, { id:0, start:12, end:50 }] },
    /已识别 2 段分镜。.*不会念出来。你写的时间只作参考，配音保持正常语速，成片可能比 50 秒短或长。配音后按实录调整每镜时长。/],
  ["a storyboard without times", { natural:true, cues:[{ id:1, start:null, end:null }, { id:2, start:null, end:null }] }, /已识别 2 段分镜。.*不会念出来。配音后按实录调整每镜时长。/],
  ["an ordinary script", undefined, /配音后按实录调整每镜时长。/],
])("explains pictures and timing before approval for %s", async (_, storyboard, expected) => {
  const scenes=["一团面，怎么就变大了？", "先看这一秒。"].map((narration,i) => ({ shotId:`s${i}`, title:narration, description:"面团", narration, duration:4, transition:"cut" }));
  const question={ id:"plan", role:"assistant", kind:"script", voiceSteps:2, options:[], sound:{ voice:{ mode:"native" }, effects:true, captions:"outline", music:"original", tone:"auto" },
    plan:{ title:"面团", autoDuration:true, scenes, writing:{ stage:"approval", meta:{ brief:"", ...(storyboard ? { storyboard } : {}) } } } };
  api.mockImplementation(async url => url.includes("open=1") ? { ...initial, session:{ ...initial.session, messages:[initial.session.messages[0], question] },
    run:{ ...initial.run, busy:false, status:"waiting_input", progress:null } } : url.includes("catalog=1") ? { models:[], voices:[] } : new Promise(() => {}));
  render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  const text=screen.getByRole("region", { name:"制作前核对" }).textContent;
  expect(text).toMatch(expected);
  expect(text.includes("已识别")).toBe(!!storyboard);
});

it("does not infer a shot from the draft, missing targets, or a pending redraw", () => {
  const phase = progress => productionPhase({ usage:{ pendingVisuals:[1] }, progress }, initial.session, true);
  expect(phase(null)).toBe("正在同步制作进度");
  expect(phase({ phase:"visual", targets:[] })).toBe("正在绘制画面");
  expect(phase({ phase:"voice", targets:[5] })).toBe("正在为第 5 镜配音");
});

it("checks an interrupted script approval once and keeps a retry visible until the author confirms",async()=>{
  const image="asset_calendar_00001";
  const replay={screens:{[image]:{w:1280,h:720}},steps:[{image,action:"click",box:[.2,.3,.1,.06]}]};
  const question={id:"plan",role:"assistant",kind:"script",tools:["assign_screens"],options:[],
    sound:{voice:{mode:"off"},effects:true,captions:"outline",music:"original",tone:"auto"},
    plan:{title:"日历",scenes:[{shotId:"one",title:"开场",description:"日历",narration:"点击记录。",duration:5,replay}],
      writing:{stage:"approval",meta:{},screens:[{image:1,id:image,w:1280,h:720,used:true}]}}};
  const saved={...initial,fileId:null,session:{...initial.session,messages:[initial.session.messages[0],question]},
    run:{...initial.run,channel:"editor",busy:false,status:"waiting_input",progress:null}};
  const submit=vi.fn().mockRejectedValueOnce({code:"ANIMATION_RUN_BUSY",status:409}).mockResolvedValue(initial);
  const check=vi.fn().mockResolvedValue(saved);
  api.mockImplementation(async (url,options)=>{
    if (url.includes("open=1")) return saved;
    if (url.includes("catalog=1")) return {models:[{id:"editor",label:"导演",pricing:{estimatePerCall:[1,2]}}],voices:[]};
    if (url.includes("action=message")) return submit(options.body);
    if (url==="/api/animation/agent?sessionId=s") return check();
    if (url.includes("watch=")) return watch();
    return new Promise(()=>{});
  });
  const {container}=render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  const button=screen.getByRole("button",{name:"确认脚本，开始制作"});
  await act(async()=>button.click());
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({approve:true,revision:123}));
  expect(button.disabled).toBe(true);
  expect(button.textContent).toContain("核对");
  await advance(6000);
  expect(check).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledOnce();
  expect(container.querySelector(".an-chat [role=alert]").textContent).toContain("脚本仍待确认");
  expect(button.disabled).toBe(false);
  await act(async()=>button.click());
  expect(submit).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/脚本仍待确认/)).toBeNull();
  expect(screen.queryByRole("button",{name:"确认脚本，开始制作"})).toBeNull();
});

it("distinguishes illustration planning from narration, retries and paid image production",()=>{
  const usage={artPlanning:{planned:0,count:21,directed:false}};
  const phase=name=>productionPhase({status:"running",usage,progress:{phase:name}},initial.session,true);
  expect(phase("voice")).toContain("录制解说词");
  expect(phase("visual")).toBe("正在设计插画和运镜");
  usage.artPlanning.planned=6;
  expect(phase("retry")).toContain("自动重试");
  expect(animationMessage("ANIMATION_RETRIES_EXHAUSTED",true,usage)).toContain("第 7 张插画规划未完成");
  expect(animationMessage("ANIMATION_RETRIES_EXHAUSTED",true,{...usage,writingStage:"board"})).toContain("定稿已保存");
  usage.artPlanning.directed=true;
  usage.artProgress={done:2,total:21};
  expect(phase("illustrating")).toContain("已完成 2/21 张");
});

it("explains narration capacity repairs during a scheduled retry",()=>{
  const run={status:"running",usage:{writingStage:"write",writingIssue:"script_duration"},progress:{phase:"retry"}};
  expect(productionPhase(run,initial.session,true)).toContain("按时长调整稿件和配音分段");
});

it("keeps the overlength reason and the author's decision visible on reopening without dispatching",async()=>{
  const question={id:"q",role:"assistant",kind:"question",tools:["plan_narration"],problem:true,
    text:"完整朗读预计需要 1900 秒，单片最多 30 分钟（1800 秒）。逐字保留请分篇提交。",options:["允许精简，保留主要内容"]};
  const saved={...initial,fileId:null,session:{...initial.session,messages:[initial.session.messages[0],question]},
    run:{...initial.run,busy:false,status:"waiting_input",usage:{background:true,writingStage:"plan"},progress:{phase:"waiting_input",shots:[]}}};
  api.mockImplementation(async url=>url.includes("open=1")?saved:{models:[],voices:[]});
  render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  expect(screen.getByText(/完整朗读预计需要 1900 秒/)).toBeTruthy();
  expect(screen.getByRole("button",{name:"允许精简，保留主要内容"})).toBeTruthy();
  await advance(60000);
  expect(api.mock.calls.some(([url])=>url.includes("action=step"))).toBe(false);
});

it("keeps the board available after a preview failure and drops it when opening a different project", async () => {
  api.mockImplementation(async url => {
    if (url.includes("sessionId=other")) return new Promise(() => {});
    if (url.includes("open=1")) return done;
    if (url.includes("/files?")) throw Object.assign(new Error("missing"), { code:"ANIMATION_MEDIA_MISSING" });
    return { models:[], voices:[] };
  });
  const { rerender } = render(<AnimationStudio sessionId="s"/>);
  await advance(1);
  expect(screen.getByText("画面 · 8/8")).toBeTruthy();
  expect(screen.getAllByText("制作完成，预览加载失败")).toHaveLength(2);
  expect(screen.getByRole("button",{name:"重试"})).toBeTruthy();
  expect(screen.queryByText("成片已就绪")).toBeNull();
  rerender(<AnimationStudio sessionId="other"/>);
  expect(screen.queryByText("画面 · 8/8")).toBeNull();
});

it("loads only matching animation covers in a grid with unversioned studio videos", async () => {
  const film = { id:"a", name:"动画", source:"animation", kind:"html", status:"completed", currentVersion:2 };
  const cover = { id:"a", currentVersion:2, width:640, height:360, preview:"<p>Preview</p>" };
  api.mockResolvedValue({ covers:[cover] });
  const cards = row => <>
    <ProjectCover row={{ id:"v", kind:"video", version:3 }} zh/>
    <ProjectCover row={row} zh/>
  </>;
  const { rerender } = render(cards(film));
  expect(screen.getByText("单镜头视频")).toBeTruthy();
  expect(screen.queryByTitle("动画")).toBeNull();
  await advance(50);
  expect(screen.getByTitle("动画").getAttribute("srcdoc")).toBe(cover.preview);
  rerender(cards({ ...film, currentVersion:3 }));
  await advance(50);
  expect(screen.queryByTitle("动画")).toBeNull();
  expect(api.mock.calls.map(([url]) => url)).toEqual(["/api/animation/covers?id=a","/api/animation/covers?id=a"]);
});

it("batches visible cards, retains 6/8 across unchanged reads and stops after completion", async () => {
  const row = { source:"animation", kind:"html", currentVersion:2, status:"running", promptDuration:129 };
  const projects = ["a","b"].map(id => ({ ...row, id, ready:6, total:8, cursor:id+"-1", promptDuration:86.206 }));
  const responses = [projects, [], projects.map(entry => ({ ...entry, status:"completed" }))];
  const requests = [];
  api.mockImplementation(async url => {
    if (!url.includes("progress=1")) return { covers:[] };
    requests.push(new URL(url, "https://local.invalid").searchParams);
    return { projects:responses.shift() };
  });
  render(<>{projects.map(({id}) => <ProjectCover key={id} row={{ ...row, id }} zh/>)}</>);
  await advance(50);
  expect(requests[0].getAll("id")).toEqual(["a","b"]);
  expect(screen.getAllByText("制作中 · 6/8 镜")).toHaveLength(2);
  expect(screen.getAllByText("1:26")).toHaveLength(2);
  await advance(3050);
  expect(requests[1].getAll("cursor")).toEqual(["a-1","b-1"]);
  expect(screen.getAllByText("制作中 · 6/8 镜")).toHaveLength(2);
  await advance(3050);
  expect(screen.queryByText(/制作中/)).toBeNull();
  await advance(10000);
  expect(requests).toHaveLength(3);
});
