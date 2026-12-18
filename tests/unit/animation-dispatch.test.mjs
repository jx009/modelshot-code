import { afterEach, expect, it, vi } from "vitest";
import { startAnimationQueue } from "../../src/lib/domain/studio/animation-queue.js";
import { watchAnimationRun, workerOwnsRun } from "../../src/components/animation/animation-watch.js";
import { elapsedText, productionHistory } from "../../src/components/animation/production-time.js";
import { confirmProduction } from "../../src/components/animation/StudioSettings.jsx";

const { findFirst, step, api } = vi.hoisted(() => ({ findFirst:vi.fn(), step:vi.fn(), api:vi.fn() }));
vi.mock("../../src/lib/prisma.js", () => ({ prisma:{ animationRun:{ findFirst } } }));
vi.mock("../../src/lib/domain/studio/animation-agent.js", () => ({ stepAnimationSession:step }));
vi.mock("../../src/lib/creation/access.js", () => ({ getCreationEnv:vi.fn(), assertCreationAccess:vi.fn() }));
vi.mock("../../src/lib/client-api.js", () => ({ api }));

const run = { id:"r", sessionId:"s", userId:"u", version:1, session:{ currentVersion:1 },
  updatedAt:new Date(), lockedUntil:null, eventSequence:2 };
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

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

it("does not infer billing consent from closing the dialog, local mode or worker availability", async () => {
  const options = { zh:true, model:{}, notes:[], ready:true, background:false, title:"本次制作授权", accept:"开始制作" };
  const ask = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce("alternative")
    .mockResolvedValueOnce(true).mockResolvedValueOnce(true);
  expect(await confirmProduction(ask, options)).toBeNull();
  expect(ask.mock.calls[0].slice(2)).toEqual(["授权后台制作并计费", undefined, "仅本页制作"]);
  expect(await confirmProduction(ask, options)).toEqual({background:false});
  expect(await confirmProduction(ask, options)).toEqual({background:true});
  expect(await confirmProduction(ask, {...options, ready:false})).toEqual({background:false});
  expect(ask.mock.calls[3][2]).toBe("开始制作");
});

it("dispatches the next eligible run immediately after commit, never in parallel", async () => {
  vi.useFakeTimers();
  let settle;
  const pending = new Promise(resolve => { settle = resolve; });
  findFirst.mockResolvedValueOnce(run).mockResolvedValueOnce({ ...run, id:"other" }).mockResolvedValue(null);
  step.mockReturnValueOnce(pending).mockResolvedValueOnce(true);
  const stop = startAnimationQueue();
  try {
    await vi.advanceTimersByTimeAsync(12000);
    expect(findFirst).toHaveBeenCalledTimes(1);
    const { where, orderBy } = findFirst.mock.calls[0][0];
    expect(where).toMatchObject({status:"running", tokenUsage:{path:["background"],equals:true}});
    expect(where).not.toHaveProperty("updatedAt");
    expect(orderBy).toEqual({updatedAt:"asc"});
    expect(step).toHaveBeenCalledWith("u", { runId:"r",sessionId:"s",steps:2,workerRevision:run.updatedAt.getTime() });
    settle(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(step).toHaveBeenCalledTimes(2);
    expect(step.mock.calls[1][1].runId).toBe("other");
    expect(findFirst).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(4000);
    expect(findFirst).toHaveBeenCalledTimes(3);
  } finally { settle(true); await stop(); }
  await vi.advanceTimersByTimeAsync(10000);
  expect(findFirst).toHaveBeenCalledTimes(3);
});

it("backs off on no progress and does not redispatch after shutdown during a step", async () => {
  vi.useFakeTimers();
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  findFirst.mockResolvedValue(run);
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
