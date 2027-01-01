// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import VideoRecords from "../../src/app/[locale]/admin/video-records/page.js";

const mock = vi.hoisted(() => ({api:vi.fn(), copy:vi.fn(), ask:vi.fn()}));
vi.mock("@/lib/client-api", () => ({api:mock.api, requestKey:() => "test-key"}));
vi.mock("@/components/animation/DirectorControls", () => ({useDecision:() => [mock.ask,null]}));
vi.mock("@/components/ui/Modal", () => ({default:({children}) => <div role="dialog">{children}</div>}));

const record = {
  id:"task-123456789012345", owner:"owner-123456789012345", email:"studio@example.test", project:"project-123456789012345",
  kind:"html", name:"中国王朝的更替", version:2, status:"completed", created:"2026-12-01T09:00:00Z",
  updated:"2026-12-01T09:11:00Z", ended:"2026-12-01T09:10:12Z", duration:"72.5",
  credits:37, pending:"5", heldCredits:4, speech:{requested:12, ready:10, provider:"voice"},
};
const detail = {
  item:record, jobs:[], transactions:[], attempts:[],
  events:[{id:"event-id",stage:"voice",status:"succeeded",gatewayRequestId:"gateway-id",auditionId:"sample-id",model:"seed-tts-2.0",units:100}],
  charges:[{id:"charge-id",creditsCharged:37,reversible:true,idempotencyKey:"settlement-id"}],
};
const params = url => Object.fromEntries(new URL(url, "https://example.test").searchParams);
const latest = () => params(mock.api.mock.calls.at(-1)[0]);
const button = name => screen.getByRole("button",{name});
const click = name => fireEvent.click(button(name));
const change = (name,value) => fireEvent.change(screen.getByLabelText(name), {target:{value}});
const loaded = () => screen.findByRole("table",{name:"视频生成记录"});

let canManage;
beforeEach(() => {
  canManage = false;
  mock.ask.mockResolvedValue(false);
  Object.defineProperty(navigator, "clipboard", {value:{writeText:mock.copy}, configurable:true});
  mock.api.mockImplementation(async url => {
    const q = params(url);
    if (url.endsWith("/video-concurrency")) return {
      config:{total:3,script:3,visual:3,voice:3,perUser:3},active:{total:3,script:2,visual:1,voice:0},canManage,
    };
    if (q.detail) return {...detail, canManage};
    if (url.endsWith("/costs")) return {rows:{},groups:[],micros:1500000,known:1,total:1,pending:0,status:"ready"};
    if (q.metrics) return {
      since:"2026-12-01T00:00:00.000Z",until:"2026-12-08T00:00:00.000Z",
      rows:[{provider:"model-a",stage:"visual",failed:2,succeeded:9,attempts:11,retries:1,requested:0}],
    };
    if (q.samples) return {items:[], more:false};
    return {items:q.project === "不存在" ? [] : [record], more:q.page === "1"};
  });
});
afterEach(() => {cleanup();vi.unstubAllGlobals();vi.clearAllMocks();});

it("keeps both counters visible through a pause and refreshes the saved shots independently of speech", async () => {
  const summary = {count:18, visuals:7, spoken:14, lines:16, whole:false};
  const paused = {...record, status:"paused", error:"ANIMATION_RETRIES_EXHAUSTED", summary};
  mock.api.mockResolvedValueOnce({items:[paused]});
  render(<VideoRecords/>);
  const list = within(await loaded());
  expect(list.getByText("已暂停")).toBeTruthy();
  expect(list.getByText("这一步暂时没有成功")).toBeTruthy();
  expect(list.getByText("分镜 7/18")).toBeTruthy();
  expect(list.getByText("配音 10/12")).toBeTruthy();

  mock.api.mockResolvedValueOnce({items:[{...record,status:"running",summary:{...summary,visuals:8}}]});
  click("刷新记录");
  const next = within(await loaded());
  expect(next.getByText("分镜 8/18")).toBeTruthy();
  expect(next.getByText("配音 10/12")).toBeTruthy();
  expect(next.queryByText("这一步暂时没有成功")).toBeNull();
  expect(mock.api.mock.calls).toHaveLength(2);
});

it("shows zero saved shots, full tracks and silent films without inventing a storyboard for drafts", async () => {
  const film = {...record,speech:null};
  mock.api.mockResolvedValueOnce({items:[
    {...record,id:"art",kind:"illustration",status:"running",summary:{count:15,visuals:0,lines:12,spoken:10}},
    {...film,id:"whole",summary:{count:25,visuals:25,whole:true}},
    {...film,id:"silent",summary:{count:9,visuals:9,lines:0,spoken:0}},
    {...film,id:"draft",status:"waiting_input",summary:null},
  ]});
  render(<VideoRecords/>);
  const [,art,whole,silent,draft] = within(await loaded()).getAllByRole("row");
  expect(art.textContent).toContain("分镜 0/15");
  expect(art.textContent).toContain("配音 10/12");
  expect(whole.textContent).toContain("分镜 25/25");
  expect(whole.textContent).toContain("整轨旁白");
  expect(silent.textContent).toContain("分镜 9/9");
  expect(silent.textContent).not.toContain("配音");
  expect(draft.textContent).not.toContain("分镜");
});

it("shows the same shot count in the list and detail with legacy narration totals", async () => {
  const item = {...record,speech:null,summary:{count:20,visuals:20,lines:16,spoken:16,music:true}};
  mock.api.mockResolvedValueOnce({items:[item]}).mockResolvedValueOnce({...detail,item});
  render(<VideoRecords/>);
  const list = within(await loaded());
  expect(list.getByText("分镜 20/20")).toBeTruthy();
  expect(list.getByText("配音 16/16")).toBeTruthy();
  click(/查看明细/);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("分镜 20/20")).toBeTruthy();
  expect(dialog.getByText("全片配音 16/16 段")).toBeTruthy();
  expect(dialog.getByText("有曲目或乐谱")).toBeTruthy();
});

it("shows live occupancy to administrators without allowing changes",async()=>{
  render(<VideoRecords/>);
  await loaded();
  click("并发设置");
  expect((await screen.findByLabelText("人声合成")).disabled).toBe(true);
  expect(screen.getByLabelText("全站总并发").value).toBe("3");
  expect(screen.getByText("全站执行中 3 / 3")).toBeTruthy();
  expect(screen.getByText("全站执行中 2 / 3")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"保存设置"})).toBeNull();
});

it("lets root change each lane and the default account limit with an audit reason",async()=>{
  canManage=true;
  render(<VideoRecords/>);
  await loaded();
  click("并发设置");
  await screen.findByLabelText("文案与分镜规划");
  change("全站总并发","6");
  change("人声合成","5");
  change("每个账号默认上限","2");
  expect(button("保存设置").disabled).toBe(true);
  change("调整原因","错峰调整");
  change("画面生成","0");
  expect(button("保存设置").disabled).toBe(true);
  change("画面生成","4");
  click("保存设置");
  await waitFor(()=>expect(mock.api).toHaveBeenCalledWith("/api/admin/video-concurrency",{
    method:"PATCH",key:"test-key",body:{config:{total:6,script:3,visual:4,voice:5,perUser:2},reason:"错峰调整"},
  }));
  await screen.findByLabelText("每个账号默认上限");
});

it("keeps unfinished input separate from fast filters, submits dates inclusively and resets pagination", async () => {
  render(<VideoRecords/>);
  const list = await loaded();
  expect(list.textContent).toContain(record.email);
  expect(list.textContent).toContain("配音 10/12");
  expect(list.textContent).toContain("01:13");
  expect(list.textContent).toContain("耗时 10:12");
  expect(list.textContent).toContain("37待结算 5 · 预留 4");
  expect(list.textContent).not.toContain(record.id);
  change("项目名或 ID","  年代  ");
  click("SVG 动画");
  await loaded();
  expect(latest()).toEqual({type:"svg",page:"1"});
  click("更多筛选");
  change("起始日期","2026-12-03");
  change("结束日期","2026-12-01");
  expect(button("查询").disabled).toBe(true);
  change("结束日期","2026-12-05");
  change("全部状态","failed");
  change("模型或通道","model");
  change("音色或语音通道","speaker");
  change("失败阶段","voice");
  change(/任务 \/ 试听/,"query-id");
  click("查询");
  await loaded();
  expect(latest()).toEqual({type:"svg",page:"1",q:"query-id",project:"年代",status:"failed",model:"model",voice:"speaker",stage:"voice",
    from:new Date("2026-12-03T00:00:00").toISOString(), to:new Date("2026-12-06T00:00:00").toISOString()});
  click("下一页");
  await loaded();
  expect(latest().page).toBe("2");
  click("最新在前");
  await loaded();
  expect(latest()).toMatchObject({page:"1",order:"asc",project:"年代"});
  click("移除阶段 · 配音失败");
  await loaded();
  expect(latest().stage).toBeUndefined();
  click("清空筛选");
  await loaded();
  expect(latest()).toEqual({page:"1"});
});

it("falls back to the account ID and shows audition emails independently", async () => {
  mock.api.mockResolvedValueOnce({items:[{...record, email:null}], more:false});
  render(<VideoRecords/>);
  const list = await loaded();
  expect(within(list).getByRole("button", {name:"查看用户 " + record.owner + " 的记录"})).toBeTruthy();
  expect(list.textContent).not.toContain(record.email);
  const email = "another.studio+sample@long.example.test";
  mock.api.mockResolvedValueOnce({items:[{
    id:"sample-01", createdAt:record.created, userId:"audition-owner", email,
    provider:"studio", model:"voice", status:"succeeded", audioMs:1040, characters:12,
  }], more:false});
  click("独立试听");
  expect(await screen.findByText(email)).toBeTruthy();
  expect(screen.getByText("audition-owner")).toBeTruthy();
});

it("supports project and owner shortcuts, empty results and retry", async () => {
  mock.api.mockRejectedValueOnce(new Error("offline"));
  render(<VideoRecords/>);
  await screen.findByRole("alert");
  click("重试");
  await loaded();
  click(/中国王朝的更替 · 查看本项目/);
  await loaded();
  expect(latest()).toEqual({project:record.project,page:"1"});
  click(/查看用户/);
  await loaded();
  expect(latest()).toEqual({account:record.owner,page:"1"});
  change("项目名或 ID","不存在");
  click("查询");
  await screen.findByText("没有符合条件的视频记录");
  click("查看全部记录");
  await loaded();
  expect(latest()).toEqual({page:"1"});
});

it("queries cost only in details and keeps copy, event IDs and independent audition lookup accessible", async () => {
  render(<VideoRecords/>);
  await loaded();
  expect(mock.api).toHaveBeenCalledTimes(1);
  click(/查看明细/);
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByText("¥1.50");
  expect(dialog.getByText(/原始输入.*未留存/)).toBeTruthy();
  expect(mock.api.mock.calls.filter(([url]) => url.endsWith("/costs"))).toHaveLength(1);
  expect(mock.api.mock.calls.at(-1)[1].body).toEqual({id:record.id});
  expect(dialog.queryByText("退回本笔")).toBeNull();
  expect(dialog.getByText(record.email)).toBeTruthy();
  click("复制用户邮箱");
  expect(mock.copy).toHaveBeenCalledWith(record.email);
  click("复制任务 ID");
  await waitFor(() => expect(dialog.getAllByText("已复制")).toHaveLength(2));
  expect(mock.copy).toHaveBeenCalledWith(record.id);
  expect(dialog.queryByText("gateway-id")).toBeNull();
  fireEvent.click(dialog.getByRole("button",{name:"展开"}));
  expect(dialog.getByText("gateway-id")).toBeTruthy();
  click(/查原流水/);
  await screen.findByText("暂无记录");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mock.api.mock.calls.map(([url]) => params(url))).toContainEqual({q:"sample-id",page:"1",samples:"1"});
});

it("filters illustrated films and shows the actual planning range and failure without expanding a row",async()=>{
  render(<VideoRecords/>);
  await loaded();
  const item={...record,kind:"illustration",status:"paused",error:"ANIMATION_RETRIES_EXHAUSTED"};
  mock.api.mockResolvedValueOnce({items:[item],more:false});
  click("插画视频");
  await screen.findByText("插画视频 · V2");
  expect(latest().type).toBe("illustration");
  mock.api.mockResolvedValueOnce({...detail,item,events:[{id:"failed",stage:"visual",status:"failed",errorCode:"ANIMATION_MODEL_TIMEOUT",
    submittedAt:record.created,endedAt:record.updated,agentTrace:{source:"worker",strategy:"illustrations",firstPicture:7,lastPicture:9,retry:1}}]});
  click(/查看明细/);
  const dialog=within(await screen.findByRole("dialog"));
  await dialog.findByText("¥1.50");
  const operations=within(dialog.getByRole("columnheader",{name:"用量"}).closest("table"));
  expect(operations.getByText("插画规划")).toBeTruthy();
  expect(operations.getByText("第 7–9 张")).toBeTruthy();
  expect(operations.getByText("ANIMATION_MODEL_TIMEOUT")).toBeTruthy();
});

it("distinguishes standalone SVG checks from shot order errors, including historical rows",async()=>{
  render(<VideoRecords/>);
  await loaded();
  const item={...record,kind:"svg"};
  const events=["scope","svg_motion","svg_duration"].map((issue,index)=>({
    id:"svg-"+index,stage:"visual",status:"failed",submittedAt:record.created,
    agentTrace:{source:"worker",issue,waitMs:10,retry:index,strategy:index?"svg_patch":undefined,
      calls:[{name:index?"repair_svg":"contract_check",issue}],noCharge:true},
  }));
  mock.api.mockResolvedValueOnce({...detail,item,events});
  click(/查看明细/);
  const dialog=within(await screen.findByRole("dialog"));
  await dialog.findByText("¥1.50");
  const operations=within(dialog.getByRole("columnheader",{name:"用量"}).closest("table"));
  expect(operations.getByText("SVG 未通过完成检查")).toBeTruthy();
  expect(operations.getByText("SVG 缺少可见图形或 SMIL 动画")).toBeTruthy();
  expect(operations.getByText("SVG 动画时长无效")).toBeTruthy();
  const rows=operations.getAllByRole("button",{name:"展开"});
  fireEvent.click(rows[0]);
  expect(dialog.queryByText(/超出分镜范围/)).toBeNull();
  fireEvent.click(rows[1]);
  expect(dialog.getByText(/第 1 次重试.*局部修复 SVG 草稿/)).toBeTruthy();
  expect(dialog.getByText("repair_svg")).toBeTruthy();
  expect(dialog.getAllByText("本次未扣用户积分").length).toBeGreaterThan(0);
});

it("identifies the two isolated drawing attempts in the operation details",async()=>{
  render(<VideoRecords/>);
  await loaded();
  mock.api.mockResolvedValueOnce({...detail,events:["rebuild","compact"].map((strategy,i)=>({
    id:"drawing-"+i,stage:"visual",shot:12,status:i?"succeeded":"failed",createdAt:record.created,submittedAt:record.created,
    agentTrace:{source:"worker",strategy,targets:[12],retry:3+i,waitMs:30000},
  }))});
  click(/查看明细/);
  const dialog=within(await screen.findByRole("dialog"));
  await dialog.findByText("¥1.50");
  const operations=within(dialog.getByRole("columnheader",{name:"用量"}).closest("table"));
  const rows=operations.getAllByRole("button",{name:"展开"});
  fireEvent.click(rows[0]);
  expect(dialog.getByText(/第 3 次重试.*重组上下文，单镜绘制/)).toBeTruthy();
  fireEvent.click(rows[1]);
  expect(dialog.getByText(/第 4 次重试.*精简上下文，单镜绘制/)).toBeTruthy();
  expect(dialog.getByText("目标镜头 12")).toBeTruthy();
});

it("shows the first submission only inside the record and copies exact line breaks as plain text",async()=>{
  render(<VideoRecords/>);
  const list=await loaded();
  const prompt="标题可选，正文逐字保留。";
  const manuscript="  开篇\n\n第二行 <b>原文</b>  ";
  expect(list.textContent).not.toContain(prompt);
  mock.api.mockResolvedValueOnce({...detail,originalInput:{prompt,manuscript,origin:"project",name:"稿件.txt",flexible:true,seconds:600}});
  click(/查看明细/);
  const dialog=within(await screen.findByRole("dialog"));
  fireEvent.click(await dialog.findByText(/原始输入.*项目首版.*自动时长/));
  expect(dialog.getByLabelText("创作要求").textContent).toBe(prompt);
  expect(dialog.getByLabelText("视频原稿").textContent).toBe(manuscript);
  expect(dialog.getByLabelText("视频原稿").querySelector("b")).toBeNull();
  click("复制视频原稿");
  await dialog.findByText("已复制");
  expect(mock.copy).toHaveBeenCalledWith(manuscript);
});

it("keeps root-only refunds behind the reason and confirmation controls", async () => {
  canManage = true;
  render(<VideoRecords/>);
  await loaded();
  click(/查看明细/);
  await screen.findByText("¥1.50");
  expect(button("退回本笔").disabled).toBe(true);
  fireEvent.click(screen.getByText(/运营操作/));
  change("原因或工单号","工单 123");
  click("退回本笔");
  await waitFor(() => expect(mock.ask).toHaveBeenCalledTimes(1));
  expect(mock.api.mock.calls.some(([url,opts]) => url === "/api/admin/video-records" && opts.method === "POST")).toBe(false);
});

// A held film: the detail view reports it paused, and a POST answers as given.
function heldFilm(answer) {
  canManage = true;
  const read = mock.api.getMockImplementation();
  mock.api.mockImplementation(async (url,opts) => {
    if (url === "/api/admin/video-records" && opts?.method === "POST") return answer();
    const data = await read(url,opts);
    return data.item ? {...data, item:{...data.item, status:"paused", error:"INSUFFICIENT_CREDITS"}} : data;
  });
}
const posts = () => mock.api.mock.calls.filter(([url,opts]) => url === "/api/admin/video-records" && opts?.method === "POST").map(([,opts]) => opts.body);

it("lets root restart a held film for its owner only after a reason and a confirmation", async () => {
  heldFilm(async () => ({ok:true,version:2,did:["resume"]}));
  render(<VideoRecords/>);
  await loaded();
  click(/查看明细/);
  await screen.findByText("¥1.50");
  expect(button(/拉起任务/).disabled).toBe(true);
  change("原因或工单号","工单 123");
  click(/拉起任务/);
  await waitFor(() => expect(mock.ask).toHaveBeenCalledTimes(1));
  expect(mock.ask.mock.calls[0][0]).toMatch(/代账号 owner-123456789012345 继续制作 V2.*从该用户积分扣除/);
  expect(posts()).toEqual([]);
  mock.ask.mockResolvedValue(true);
  click(/拉起任务/);
  await screen.findByText(/已拉起/);
  expect(posts()).toEqual([{id:record.id,runId:record.id,reason:"工单 123",action:"resume",confirm:true}]);
});

it("says in plain words why a film could not be restarted and offers nothing for a finished one", async () => {
  canManage = true;
  render(<VideoRecords/>);
  await loaded();
  click(/查看明细/);
  await screen.findByText("¥1.50");
  expect(screen.queryByRole("button",{name:/拉起任务/})).toBeNull();
  cleanup();
  heldFilm(async () => {throw Object.assign(new Error("INSUFFICIENT_CREDITS"),{code:"INSUFFICIENT_CREDITS"});});
  mock.ask.mockResolvedValue(true);
  render(<VideoRecords/>);
  await loaded();
  click(/查看明细/);
  await screen.findByText("¥1.50");
  change("原因或工单号","工单 123");
  click(/拉起任务/);
  await screen.findByText("用户可用积分不足，充值后再拉起。");
});

it("drills into diagnostic failures and removes the bound channel with the time window", async () => {
  render(<VideoRecords/>);
  await loaded();
  click("通道诊断");
  fireEvent.click(await screen.findByRole("button",{name:"2"}));
  await loaded();
  expect(latest()).toMatchObject({failureChannel:"model-a",stage:"visual",since:"2026-12-01T00:00:00.000Z",until:"2026-12-08T00:00:00.000Z"});
  click(/移除诊断区间/);
  await loaded();
  expect(latest()).toEqual({page:"1"});
});

it("plays a finished film from the list and offers a retry after a failure", async () => {
  const load = vi.fn(async () => Response.json({code:"VIDEO_FILE_MISSING"}, {status:404}));
  vi.stubGlobal("fetch", load);
  render(<VideoRecords/>);
  await loaded();
  expect(load).not.toHaveBeenCalled();
  click("播放视频 · 中国王朝的更替 V2");
  const dialog = within(await screen.findByRole("dialog"));
  expect((await dialog.findByRole("alert")).textContent).toContain("已被用户删除");
  expect(load.mock.calls[0][0]).toBe("/api/admin/video-records/playback");
  expect(JSON.parse(load.mock.calls[0][1].body)).toEqual({id:record.id});
  load.mockImplementation(async () => Response.json({kind:"mp4", src:"/api/admin/assets/film", width:720, height:1280}));
  fireEvent.click(dialog.getByRole("button",{name:"重新加载"}));
  await dialog.findByRole("group",{name:"视频播放器"});
  expect(document.querySelector("video").getAttribute("src")).toBe("/api/admin/assets/film#t=0.1");
  expect(load.mock.calls[1][1].headers["X-Film-Stream"]).toBeUndefined();
  click("关闭");
  expect(document.querySelector("video")).toBeNull();
});

it("restores an animation in the sandboxed player only after a click in the details", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const load = vi.fn(async () => Response.json({kind:"html", preview:"<main>film</main>", width:1280, height:720, duration:4, tracks:[], audio:[]}));
  vi.stubGlobal("fetch", load);
  render(<VideoRecords/>);
  await loaded();
  click(/查看明细/);
  const dialog = within(await screen.findByRole("dialog"));
  const play = await dialog.findByRole("button",{name:"播放视频"});
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(play);
  const frame = await dialog.findByTitle("视频作品");
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.getAttribute("srcdoc")).toBe("<main>film</main>");
  expect(load).toHaveBeenCalledTimes(1);
});

it("hides playback for unfinished versions, failed jobs and plans without footage", async () => {
  const job = {...record, kind:"video", version:null, operation:"video", status:"succeeded"};
  mock.api.mockResolvedValueOnce({more:false, items:[
    {...record, id:"running", status:"running"}, {...job, id:"failed", status:"failed"},
    {...job, id:"plan", operation:"motion-plan"}, {...job, id:"film", name:"可播放"},
  ]});
  render(<VideoRecords/>);
  await loaded();
  expect(screen.getAllByRole("button",{name:/播放视频/}).map(b => b.getAttribute("aria-label"))).toEqual(["播放视频 · 可播放"]);
});
