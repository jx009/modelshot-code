import { afterEach, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { getCreationEnv } from "../../src/lib/creation/access.js";
import { startAnimationQueue } from "../../src/lib/domain/studio/animation-queue.js";
import { watchAnimationRun, workerOwnsRun } from "../../src/components/animation/animation-watch.js";
import { elapsedText, productionHistory } from "../../src/components/animation/production-time.js";
import { confirmProduction, confirmResume } from "../../src/components/animation/StudioSettings.jsx";
import { visualTurn, patchDrawing, rejectedDrawing } from "../../src/lib/domain/studio/animation-visual-turn.js";
import { resultTrace } from "../../src/lib/domain/studio/animation-agent-trace.js";
import { productionStats } from "../../src/lib/video/operation-trace.js";
import { serverProduction, startAnimation } from "../../src/components/video/animation-creation.js";
import { directorWatch, sideCalls } from "../../src/lib/domain/studio/animation-recovery.js";

const { candidates, settings, leases, step, api } = vi.hoisted(() => ({
  candidates:vi.fn(), settings:vi.fn(async()=>[]), leases:vi.fn(async()=>[]), step:vi.fn(), api:vi.fn()
}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma:{
  animationRun:{ findMany:candidates }, systemConfig:{findMany:settings}, $queryRaw:leases,
} }));
vi.mock("../../src/lib/domain/studio/animation-agent.js", () => ({ stepAnimationSession:step }));
vi.mock("../../src/lib/creation/access.js", () => ({ getCreationEnv:vi.fn(), assertCreationAccess:vi.fn() }));
vi.mock("../../src/lib/client-api.js", () => ({ api, requestKey:()=>"create-key" }));
vi.mock("../../src/lib/studio/project-list.js", () => ({ invalidateProjectLists:vi.fn() }));

const run = { id:"r", sessionId:"s", userId:"u", version:1, session:{ currentVersion:1 },
  updatedAt:new Date(), lockedUntil:null, eventSequence:2 };

it("keeps project wall time across interrupted versions and freezes on delivery",()=>{
  const start=Date.UTC(2026,11,19,12,33,3);
  const end=start+5661000;
  const latest={version:7,steps:1,status:"completed",projectStartedAt:start,createdAt:end-465000,completedAt:end,serverAt:end+86400000};
  const messages=[{role:"user",at:start},{role:"assistant",at:start+6000},{role:"user",at:latest.createdAt},{role:"assistant",at:end}];
  const timing=productionHistory(messages,latest).timing;
  expect(elapsedText(timing.projectElapsed,true)).toBe("1小时34分21秒");
  expect(elapsedText(timing.elapsed,true)).toBe("7分45秒");
  expect(productionHistory(messages,{...latest,completedAt:null,pausedAt:end+500,status:"paused"}).timing.projectElapsed).toBe(5661500);
  expect(productionHistory(messages,{...latest,completedAt:null,status:"running",serverAt:end+1000}).timing.projectElapsed).toBe(5662000);
});

it("asks again before resuming only when the quote was refreshed",async()=>{
  const options={zh:true,ready:true,model:{label:"fixture"}};
  const ask=vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  expect(await confirmResume(ask,options)).toBeNull();
  expect(ask.mock.calls[0].slice(2)).toEqual(["继续制作"]);
  expect(await confirmResume(ask,options)).toEqual({background:true});
  expect(await confirmResume(ask,{...options,ready:false})).toEqual({background:false});
});

it("resumes at once when nothing about the price changed",async()=>{
  const ask=vi.fn();
  expect(await confirmResume(ask,{zh:true,ready:true,model:null})).toEqual({background:true});
  expect(await confirmResume(ask,{zh:true,ready:false,model:null})).toEqual({background:false});
  expect(ask).not.toHaveBeenCalled();
});

it("plans consecutive writes within the actual budget and avoids existing, deferred and locked shots",()=>{
  const missing=[{index:4},{index:5},{index:6},{index:7}];
  const plan=(list=missing,prior={},limit=32000,range)=>visualTurn(list,prior,limit,range)?.indices;
  expect(plan()).toEqual([4,5,6]);
  expect(plan(missing,{},16000)).toEqual([4,5]);
  expect(plan(missing,{sceneTokens:8000},16000)).toEqual([4]);
  expect(plan(missing,{},32000,{to:5})).toEqual([4,5]);
  expect(plan([missing[0],missing[2]])).toEqual([4]);
  expect(plan([missing[0],{index:5,ready:true}])).toEqual([4]);
  expect(plan([{index:4,locked:true}])).toBeUndefined();
  expect(plan(missing,{truncated:true})).toEqual([4]);
  expect(plan(missing,{visualRecovery:{index:4}})).toEqual([4]);
});

it("edits only an exact fragment of the server draft and refuses ambiguous changes",()=>{
  const draft=rejectedDrawing({index:12,html:"<svg><g/><g/></svg>",css:".a{}",tracks:[],secret:"omit"});
  expect(draft).not.toHaveProperty("secret");
  const edit={field:"html",before:"<g/>",after:"<path/>"};
  expect(()=>patchDrawing(draft,{index:12,edits:[edit]})).toThrow(/exactly/);
  expect(()=>patchDrawing(draft,{index:2,tracks:[]})).toThrow();
  expect(patchDrawing(draft,{index:12,edits:[{...edit,field:"css",before:".a",after:".b"}]}).css).toBe(".b{}");
  expect(draft.css).toBe(".a{}");
  expect(rejectedDrawing({...draft,html:"a".repeat(25000)})).toBeNull();
});

it("measures request gaps after completion and excludes later exports and reused assets",()=>{
  const events=[
    {stage:"visual",submittedAt:"2026-12-19T13:22:02Z",endedAt:"2026-12-19T13:24:08Z",agentTrace:{retry:1,issue:"duration"}},
    {stage:"visual",submittedAt:"2026-12-19T12:54:28Z",endedAt:"2026-12-19T12:56:01Z",saved:true},
    {stage:"reuse",submittedAt:"2026-12-19T13:00:00Z"},
    {stage:"export",submittedAt:"2026-12-19T18:00:00Z"},
    {stage:"voice",submittedAt:null},
  ];
  expect(productionStats(events)).toMatchObject({requests:2,visual:2,saved:1,retries:1,checks:1,recorded:1,gap:{ms:1561000}});
  expect(productionStats(events.slice(2))).toBeNull();
});

it("limits admin diagnostics to safe tool identifiers, shot numbers and reason codes",()=>{
  const text="private-prompt";
  const reply={message:{tool_calls:[{function:{name:text,arguments:text}},{function:{name:"write_scene",arguments:JSON.stringify({index:8,html:text})}}]}};
  const trace=resultTrace({source:"worker",retry:1},reply,{names:[],results:[{}, {content:JSON.stringify({ok:false,error:"Missing or invalid target: "+text})}],problem:"Missing or invalid target: "+text},{stalled:1});
  // A rejected drawing is described by sizes and counts, never by its content.
  expect(trace.calls).toEqual([{name:"unknown",skipped:true},{name:"write_scene",shot:8,issue:"target",
    drawing:{html:text.length,css:0,tracks:0,compoundTargets:0,symbols:0,uses:0,castSymbols:0,castOther:0,castUses:0}}]);
  expect(JSON.stringify(trace)).not.toContain(text);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("sends the server choice with creation even while the worker heartbeat is reconnecting",async()=>{
  const catalog={backgroundEnabled:true,backgroundReady:false};
  const brief={kind:"html",draft:{ratio:"16:9"},model:{id:"motion",terms:"terms"},intent:{},seconds:120,
    sound:{voice:{mode:"off"}},preferredSound:{voice:{mode:"off"}},direction:"",prompt:"My video"};
  api.mockResolvedValue({sessionId:"s"});
  const create=background=>startAnimation(brief,{current:null},"u",{background});
  await create(serverProduction(catalog));
  await create(serverProduction(catalog,false));
  await create(serverProduction({backgroundEnabled:false,backgroundReady:true}));
  expect(api.mock.calls.map(([,options])=>options.body.background)).toEqual([true,false,false]);
  expect(serverProduction(null)).toBe(false);
  expect(serverProduction({backgroundReady:true})).toBe(true);
  expect(api.mock.calls[0][0]).toBe("/api/animation/agent?action=create");
});

it("keeps reading a slow non-streaming response while the body makes progress",async()=>{
  vi.useFakeTimers();
  const watch=directorWatch(async()=>{});
  try {
    let writer;
    const source=new ReadableStream({start(controller){writer=controller;}});
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(source,{headers:{"x-oneapi-request-id":"gw"}})));
    const response=await watch.fetch("https://example.invalid");
    expect(response.headers.get("x-oneapi-request-id")).toBe("gw");
    const reading=response.json();
    for (const text of ['{"ok":','true}']) {
      await vi.advanceTimersByTimeAsync(180000);
      writer.enqueue(new TextEncoder().encode(text));
      await vi.advanceTimersByTimeAsync(1);
    }
    writer.close();
    expect(await reading).toEqual({ok:true});
    expect(watch.signal.aborted).toBe(false);
  } finally { await watch.finish(); }
  expect(vi.getTimerCount()).toBe(0);
});

it("includes the first call and queue delays but excludes script approval and manual pauses", () => {
  const start = Date.UTC(2026, 11, 18, 23, 55);
  const messages = [
    { id:"a", role:"user", at:start },
    { id:"b", role:"assistant", tools:["write_story"], at:start + 20000 },
    { id:"c", role:"assistant", kind:"script", tools:["confirm_script"], at:start + 60000 },
    { id:"d", role:"user", at:start + 600000 },
    { id:"e", role:"assistant", tools:["library_voice"], at:start + 630000 },
    { id:"f", role:"assistant", tools:["write_scene","complete"], at:start + 4301000, pausedMs:60000 },
  ];
  const { groups, timing } = productionHistory(messages, {status:"completed", steps:4, createdAt:start});
  expect(groups.map(g=>g.id)).toEqual(["a","log-b","c","d","log-e"]);
  expect(groups[1]).toMatchObject({start,end:start + 60000,elapsed:60000});
  expect(groups[2]).toBe(messages[2]);
  expect(groups[4]).toMatchObject({start:start + 600000,end:start + 4301000,elapsed:3641000});
  expect(timing).toEqual({start,elapsed:3701000,live:false});
  expect(elapsedText(timing.elapsed,true)).toBe("1小时1分41秒");
  expect(elapsedText(timing.elapsed,false)).toBe("1h 1m 41s");
});

it("keeps the clock on the current version across reloads, revoices and pauses", () => {
  const previous = [{id:"q",role:"user",at:1000},{id:"a",role:"assistant",at:2000,tools:["write_scene"]}];
  const active = {createdAt:20000,serverAt:26000,steps:0,status:"running"};
  expect(productionHistory(previous,active).timing).toEqual({start:20000,elapsed:6000,live:true});
  const messages = [...previous, {id:"v",role:"assistant",at:24000,tools:["library_voice"]}];
  const paused = productionHistory(messages,{...active,steps:1,status:"paused",pausedAt:25000});
  expect(paused.groups.at(-1)).toMatchObject({start:20000,elapsed:4000});
  expect(paused.timing).toEqual({start:20000,elapsed:5000,live:false});
  expect(productionHistory(messages,{...active,steps:1,serverAt:46000,stepPausedMs:20000}).timing.elapsed).toBe(6000);
  expect(productionHistory(previous,{...active,status:"completed"}).timing).toBeNull();
  expect(productionHistory([{role:"assistant",tools:["write_scene"]}],{...active,steps:1}).timing).toBeNull();
});

it("starts on the server from one action and starts nothing when the dialog is closed", async () => {
  const options = { zh:true, model:{}, notes:[], ready:true, background:false, title:"本次制作授权" };
  const ask = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  expect(await confirmProduction(ask, options)).toBeNull();
  // One button, no in-page alternative.
  expect(ask.mock.calls[0].slice(2)).toEqual(["立即生成"]);
  expect(await confirmProduction(ask, options)).toEqual({background:true});
  expect(await confirmProduction(ask, {...options, accept:"继续制作"})).toEqual({background:true});
  expect(ask.mock.calls[2][2]).toBe("继续制作");
  // Without a worker the film can only advance in the open page.
  expect(await confirmProduction(ask, {...options, ready:false})).toEqual({background:false});
});

it("continues speech while a slow visual request is in flight, then drains both on shutdown", async () => {
  vi.useFakeTimers();
  let endVisual, endVoice;
  const visual = new Promise(resolve => { endVisual = resolve; });
  const voice = new Promise(resolve => { endVoice = resolve; });
  const scene = {...run,tokenUsage:{written:true}};
  const line = {...run,id:"voice",sessionId:"second",tokenUsage:{voicePending:true}};
  candidates.mockResolvedValueOnce([scene]).mockResolvedValueOnce([scene,line]).mockResolvedValue([scene,{...line,eventSequence:3}]);
  step.mockReturnValueOnce(visual).mockResolvedValueOnce(true).mockReturnValueOnce(voice);
  const stop = startAnimationQueue();
  await vi.advanceTimersByTimeAsync(5001);
  expect(step.mock.calls.map(([,req])=>[req.runId,req.steps])).toEqual([["r",2],["voice",2],["voice",3]]);
  expect(step).toHaveBeenCalledWith("u", {runId:"r",sessionId:"s",steps:2,workerRevision:run.updatedAt.getTime()});
  const {where,orderBy} = candidates.mock.calls[0][0];
  expect(where).toMatchObject({status:"running",tokenUsage:{path:["background"],equals:true}});
  expect(orderBy).toEqual([{updatedAt:"asc"},{id:"asc"}]);
  const drained=vi.fn();
  const stopped=stop().then(drained);
  endVisual(true);
  await vi.advanceTimersByTimeAsync(10000);
  expect(drained).not.toHaveBeenCalled();
  endVoice(true);
  await stopped;
  expect(drained).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("skips a page of saturated accounts and respects live limits in other workers", async()=>{
  vi.useFakeTimers();
  settings.mockResolvedValue([{key:"animation_concurrency:user:u",value:"1"},
    {key:"animation_concurrency",value:JSON.stringify({total:6,script:3,visual:3,voice:3,perUser:3})}]);
  leases.mockResolvedValue([{id:"other",userId:"u",lane:"script"},...[1,2,3].map(i=>({id:"s"+i,userId:"x"+i,lane:"visual"}))]);
  const page=Array.from({length:16},(_,i)=>({...run,id:"r"+i}));
  candidates.mockResolvedValueOnce(page).mockResolvedValueOnce([
    {...run,id:"draw",userId:"free",tokenUsage:{boardApproved:true}},
    {...run,id:"speak",userId:"free",tokenUsage:{voicePending:true}},
  ]);
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(step.mock.calls.map(([,req])=>req.runId)).toEqual(["speak"]);
    expect(candidates.mock.calls[1][0].where.AND[1].OR[1].id.gt).toBe("r15");
  } finally { await stop(); }
});

it("limits three video steps per user across phases and picks up changes without a restart", async()=>{
  vi.useFakeTimers();
  let end;
  const running=new Promise(resolve=>{end=resolve;});
  step.mockReturnValue(running);
  const rows=[{}, {voicePending:true}, {written:true}, {voicePending:true}].map((tokenUsage,i)=>({...run,id:"r"+i,tokenUsage}));
  const higher={key:"animation_concurrency",value:JSON.stringify({total:5,perUser:3,script:3,voice:3,visual:3})};
  settings.mockResolvedValue([higher]);
  candidates.mockResolvedValue(rows);
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(step).toHaveBeenCalledTimes(3);
    settings.mockResolvedValue([{key:"animation_concurrency",value:JSON.stringify({total:1,perUser:1,script:1,voice:1,visual:1})}]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(step).toHaveBeenCalledTimes(3);
    settings.mockResolvedValue([higher,{key:"animation_concurrency:user:u", value:"4"}]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(step.mock.calls.map(([,req])=>req.runId)).toEqual(["r0","r1","r2","r3"]);
  } finally {end(true); await stop();}
});

it("shares three global slots across accounts and refills a freed slot without waiting on the other two",async()=>{
  vi.useFakeTimers();
  const rows=[{}, {voicePending:true}, {written:true}, {voicePending:true}].map((tokenUsage,i)=>({
    ...run,id:"r"+i,userId:"u"+i,tokenUsage,
  }));
  candidates.mockResolvedValueOnce(rows).mockResolvedValue(rows.slice(1));
  let releaseFirst, releaseOthers;
  const first=new Promise(resolve=>{releaseFirst=resolve;});
  const others=new Promise(resolve=>{releaseOthers=resolve;});
  step.mockReturnValueOnce(first).mockReturnValue(others);
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(step.mock.calls.map(([id])=>id)).toEqual(["u0","u1","u2"]);
    releaseFirst(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(step.mock.calls.map(([id])=>id)).toEqual(["u0","u1","u2","u3"]);
  } finally {releaseFirst(true); releaseOthers(true); await stop();}
});

it("reserves each lane independently and never submits a duplicate run from one batch",async()=>{
  vi.useFakeTimers();
  settings.mockResolvedValue([{key:"animation_concurrency",value:JSON.stringify({total:10,perUser:3,script:3,voice:3,visual:3})}]);
  const rows=[{}, {voicePending:true}, {reviewPending:true}].flatMap((tokenUsage,k)=>
    Array.from({length:4},(_,i)=>({...run,id:k+"-"+i,userId:"user"+i,tokenUsage})));
  candidates.mockResolvedValueOnce([rows[0],...rows]);
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(step.mock.calls.map(([,req])=>req.runId)).toEqual(["0-0","0-1","0-2","1-0","1-1","1-2","2-0","2-1","2-2"]);
  } finally { await stop(); }
});

it("backs off on no progress and does not redispatch after shutdown during a step", async () => {
  vi.useFakeTimers();
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  candidates.mockResolvedValue([run]);
  step.mockResolvedValueOnce(undefined).mockReturnValueOnce(pending);
  const stop = startAnimationQueue();
  await vi.advanceTimersByTimeAsync(4999);
  expect(step).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(step).toHaveBeenCalledTimes(2);
  const stopped = stop();
  finish(true);
  await stopped;
  await vi.advanceTimersByTimeAsync(10000);
  expect(step).toHaveBeenCalledTimes(2);
});

it("queries for missing, null or due retry times before choosing the oldest project",async()=>{
  vi.useFakeTimers();
  candidates.mockResolvedValueOnce([{...run,id:"ready"}]);
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(0);
    const {where,orderBy}=candidates.mock.calls[0][0];
    expect(where.AND).toEqual([{OR:[
      {tokenUsage:{path:["retryAt"],equals:Prisma.AnyNull}},
      {tokenUsage:{path:["retryAt"],lte:Date.now()}},
    ]}]);
    expect(orderBy).toEqual([{updatedAt:"asc"},{id:"asc"}]);
    expect(step.mock.calls[0][1].runId).toBe("ready");
  } finally { await stop(); }
});

it("rechecks access after a temporary database outage before dispatching",async()=>{
  vi.useFakeTimers();
  candidates.mockResolvedValue([run]);
  getCreationEnv.mockRejectedValueOnce(Object.assign(new Error(),{code:"P1001"}));
  const stop=startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(4999);
    expect(step).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(getCreationEnv).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenCalledTimes(1);
  } finally { await stop(); }
});

it("only delegates running, explicitly authorized versions to a live worker", () => {
  const current = {status:"running",usage:{background:true},workerReady:true};
  expect(workerOwnsRun(current)).toBe(true);
  expect(workerOwnsRun({...current,usage:{background:false}})).toBe(false);
  expect(workerOwnsRun({...current,workerReady:false})).toBe(false);
  expect(workerOwnsRun({...current,status:"waiting_input"})).toBe(false);
  expect(workerOwnsRun({...current,status:"paused"})).toBe(false);
});

it("reconnects after a read failure without posting a paid step or polling past a change", async () => {
  vi.useFakeTimers();
  const update=vi.fn(), connection=vi.fn();
  const next={run:{id:"r",revision:8,status:"waiting_input"}};
  api.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({unchanged:true}).mockResolvedValueOnce(next);
  const close=watchAnimationRun({sessionId:"s",runId:"r",revision:7,immediate:true,update,connection});
  await vi.advanceTimersByTimeAsync(5000);
  expect(connection).toHaveBeenLastCalledWith(false);
  expect(api).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(10000);
  expect(connection).toHaveBeenLastCalledWith(true);
  expect(update).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledWith(next);
  expect(api).toHaveBeenCalledTimes(3);
  for (const [url, options] of api.mock.calls) {
    expect(url).toBe("/api/animation/agent?sessionId=s&watch=r&revision=7");
    expect(options.method ?? "GET").toBe("GET");
  }
  close();
});

it("discards late progress after leaving the page", async () => {
  vi.useFakeTimers();
  const update=vi.fn(), connection=vi.fn();
  let finish;
  api.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  const close=watchAnimationRun({sessionId:"s",runId:"r",revision:7,immediate:true,update,connection});
  await vi.advanceTimersByTimeAsync(0);
  close();
  expect(api.mock.calls[0][1].signal.aborted).toBe(true);
  finish({run:{revision:8}});
  await vi.advanceTimersByTimeAsync(15000);
  expect(update).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledTimes(1);
});

// 同一步里一起重画的其他截图。
it("runs the side calls together, keeps the lease while they are out and lets one failure stand alone",async()=>{
  vi.useFakeTimers();
  try {
    const open={},started=[];
    const send=(row,signal)=>new Promise((resolve,reject)=>{
      started.push(row);
      open[row]={resolve,reject};
      signal.addEventListener("abort",()=>reject(new Error("aborted")));
    });
    const renew=vi.fn(async()=>{});
    const side=sideCalls(["b","c","d"],send,renew);
    // 三个调用同时发出，不等前一个回来。
    expect(started).toEqual(["b","c","d"]);
    expect(renew).not.toHaveBeenCalled();
    const settled=side.settle();
    // 主调用回来以后立刻续一次，之后每分钟续一次。
    await vi.advanceTimersByTimeAsync(0);
    expect(renew).toHaveBeenCalledTimes(1);
    open.c.resolve("page c");
    open.b.reject(Object.assign(new Error("limited"),{code:"ANIMATION_MODEL_LIMITED"}));
    await vi.advanceTimersByTimeAsync(125000);
    expect(renew).toHaveBeenCalledTimes(3);
    open.d.resolve("page d");
    const results=await settled;
    expect(results.map(item=>[item.row,item.reply,item.error?.code])).toEqual([["b",undefined,"ANIMATION_MODEL_LIMITED"],["c","page c",undefined],["d","page d",undefined]]);
    // 都回来以后不再续。
    await vi.advanceTimersByTimeAsync(180000);
    expect(renew).toHaveBeenCalledTimes(3);

    // 租约续不上：还没回来的调用一起停掉，已经回来的结果照样交出去。
    const lost=sideCalls(["e","f"],send,vi.fn(async()=>{ throw new Error("busy"); }));
    open.e.resolve("page e");
    expect((await lost.settle()).map(item=>[item.row,item.reply,item.error?.message])).toEqual([["e","page e",undefined],["f",undefined,"aborted"]]);
    // 主调用没成：全部停掉，不留下没人接的错误。
    const stopped=sideCalls(["g"],send,renew);
    stopped.stop();
    expect((await stopped.settle())[0].error.message).toBe("aborted");
  } finally {
    vi.useRealTimers();
  }
});
