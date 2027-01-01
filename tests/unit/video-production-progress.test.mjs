import { beforeEach, expect, it, vi } from "vitest";
import { animationSnapshot } from "../../src/lib/domain/studio/animation-agent.js";
import { currentOperation, projectProgress, savedBoard, studioProgress } from "../../src/lib/domain/studio/animation-progress.js";
import { filmSpec } from "../../src/lib/video/film-spec.js";

const db = vi.hoisted(() => ({}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma:db }));
vi.mock("../../src/lib/domain/studio/animation-render.js", () => ({ rendererEnabled:() => false }));

const scenes = Array.from({ length:8 }, (_, i) => ({
  shotId:`id-${i+1}`, title:`镜头 ${i+1}`, duration:i === 7 ? 16.206 : 10,
  description:"画面", narration:"旁白", voiceId:"private-voice", speaker:{ provider:"private-provider" },
}));
const row = { manifest:JSON.stringify(filmSpec({ scenes })), drawings:scenes.slice(0,6).map((_,i) => `scenes/${i+1}.json`) };
const session = { id:"s", currentVersion:2, kind:"html", promptRatio:"16:9", promptDuration:86.206,
  updatedAt:new Date(), messages:[{ role:"user", text:"历史视频" }] };
const run = { id:"r", eventSequence:14, version:2, status:"running", updatedAt:new Date(),
  lockedUntil:new Date(Date.now()+180000), tokenUsage:{ background:true, nativeVoice:true }, session };
const op = { id:"active", stage:"visual", shot:7, agentTrace:{ targets:[7], source:"private-trace" } };

beforeEach(() => {
  Object.assign(db, {
    $transaction:vi.fn(read => read(db)),
    $queryRaw:vi.fn().mockResolvedValue([row]),
    animationSession:{ findFirst:vi.fn().mockResolvedValue(session) },
    animationRun:{ findFirst:vi.fn().mockResolvedValue(run), findMany:vi.fn().mockResolvedValue([]) },
    animationFile:{ findFirst:vi.fn().mockResolvedValue({ id:"file" }) },
    videoOperation:{ findFirst:vi.fn().mockResolvedValue(op) },
    serviceHeartbeat:{ findUnique:vi.fn().mockResolvedValue({ updatedAt:new Date() }) },
    animationCharge:{ aggregate:vi.fn().mockResolvedValue({ _sum:{} }) },
  });
});

it("opens shot 7 with six saved visuals and eight recordings without loading the preview", async () => {
  const data = await animationSnapshot("owner", "s", null, { progressOnly:true });
  expect(data.project).toBeUndefined();
  expect(data.run.progress).toMatchObject({ phase:"visual", targets:[7], ready:6, total:8, lines:8, spoken:8, duration:86.206 });
  expect(data.run.progress.shots[6]).toMatchObject({ shotId:"id-7", index:7, voiced:true, ready:false });
  expect(JSON.stringify(data.run.progress)).not.toContain("private-");
  expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel:"RepeatableRead" });
  expect(db.videoOperation.findFirst.mock.calls[0][0].where).toMatchObject({ runId:"r", step:14, status:"running", endedAt:null });
});

it("detects dispatch after the lease without a run revision change, then skips history and manifest reads", async () => {
  const watch = { runId:"r", revision:run.updatedAt.getTime(), operation:"" };
  const next = await animationSnapshot("owner", "s", watch);
  expect(next.run.progress.operation).toBe("active");
  expect(await animationSnapshot("owner", "s", { ...watch, operation:"active" })).toEqual({ unchanged:true });
  expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  expect(db.animationSession.findFirst).toHaveBeenCalledTimes(1);
  expect(db.videoOperation.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ select:{ id:true } }));
});

it("reports completion independently of file decoding and drops targets on old leases", async () => {
  db.animationRun.findFirst.mockResolvedValue({ ...run, status:"completed" });
  const next = await animationSnapshot("owner", "s", null, { progressOnly:true });
  expect(next.project).toBeUndefined();
  expect(next.account).toBe("owner");
  expect(next.run.progress).toMatchObject({ phase:"completed", targets:[], operation:"" });
  expect(await currentOperation(db, { ...run, lockedUntil:new Date(1) })).toBeNull();
  expect(db.videoOperation.findFirst).not.toHaveBeenCalled();
});

it("uses only valid, dispatched targets, including batches, retakes and shared-stage calls", () => {
  const board = savedBoard(row, {});
  const progress = operation => studioProgress(run, "html", board, operation);
  expect(progress({ ...op, agentTrace:{ targets:[7,8,8,0,9,"6"] } }).targets).toEqual([7,8]);
  expect(progress({ stage:"voice", shot:5 })).toMatchObject({ phase:"voice", targets:[5] });
  expect(progress({ stage:"review", shot:1 }).targets).toEqual([]);
  expect(progress({ stage:"visual", agentTrace:{ strategy:"shared" } }).targets).toEqual([]);
  expect(progress(null)).toMatchObject({ phase:"preparing", targets:[] });
  expect(studioProgress({ ...run, status:"paused" }, "html", board, null).targets).toEqual([]);
});

it("shows a private SVG correction without exposing the draft or inventing a scene number",()=>{
  const tokenUsage={background:true,svgRecovery:{failures:1,draft:{content:"private"}}};
  const progress=studioProgress({...run,tokenUsage},"svg",null,{id:"svg",stage:"visual"});
  expect(progress).toEqual({phase:"repair",targets:[],operation:"svg"});
  expect(studioProgress({...run,tokenUsage,status:"paused"},"svg",null,null).phase).toBe("paused");
});

it("distinguishes queued jobs, local channel waits and real retries while retaining saved progress",()=>{
  const board=savedBoard(row,{});
  const progress=tokenUsage=>studioProgress({...run,lockedUntil:null,tokenUsage},"html",board,null);
  const retryAt=Date.now()+60000;
  expect(progress({background:true,voicePending:true})).toMatchObject({phase:"queued",ready:6,spoken:8,targets:[]});
  expect(progress({retryAt,capacityWait:true}).phase).toBe("queued");
  expect(progress({retryAt,background:true}).phase).toBe("retry");
  expect(progress({voicePending:true}).phase).toBe("voice");
});

it("excludes stale redraws, accepts legacy timelines and never treats a draft as a zero-progress film", () => {
  const legacy = { ...row, manifest:JSON.stringify({ scenes, speechAsset:"recording" }) };
  const current = savedBoard(legacy, { onlyScene:[2,4], revised:[2], deferredVisuals:[5] });
  expect(current).toMatchObject({ ready:4, total:8, fullTrack:true });
  expect(current.shots.map(s => s.ready)).toEqual([true,true,true,false,false,true,false,false]);
  const single = { onlyScene:3, operation:"shot" };
  expect(savedBoard(row, single).ready).toBe(5);
  expect(savedBoard(row, { ...single, written:true }).ready).toBe(6);
  expect(savedBoard({ ...row, manifest:JSON.stringify(filmSpec({ scenes, draft:true })) }, {})).toBeNull();
  expect(savedBoard({ ...row, manifest:"invalid" }, {})).toBeNull();
});

it("batches owner-scoped list summaries, skips known cursors and excludes contents from the response", async () => {
  db.$queryRaw.mockResolvedValue([{ ...row, id:"s", status:"running", currentVersion:2, cursor:"new", onlyScene:[3] }]);
  const projects = await projectProgress(db, "owner", ["s","other"], ["prior"]);
  expect(projects[0]).toMatchObject({ id:"s", ready:5, total:8, promptDuration:86.206 });
  expect(JSON.stringify(projects)).not.toMatch(/private-|shots|manifest|旁白|drawings/);
  expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  const [parts, ...values] = db.$queryRaw.mock.calls[0];
  expect(parts.join("")).toContain('s."userId"=');
  expect(values).toContain("owner");
  expect(values.some(value => value?.values?.includes?.("prior"))).toBe(true);
  await expect(projectProgress(db,"owner",Array(9).fill("s"),[])).rejects.toMatchObject({ code:"INVALID_INPUT" });
});
