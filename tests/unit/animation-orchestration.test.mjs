// Exercise the orchestration boundary entirely in memory. No DB, network or paid calls.
import { beforeEach, expect, it, vi } from "vitest";
import { animationCatalog, animationSnapshot, auditionVoice, controlAnimation, postAnimationMessage, stepAnimationSession } from "../../src/lib/domain/studio/animation-agent.js";
import { advanceAnimationQueue } from "../../src/lib/domain/studio/animation-queue.js";
import { assertCreationAccess } from "../../src/lib/creation/access.js";
import { publicUsage } from "../../src/lib/domain/studio/animation-project.js";
import { AppError } from "../../src/lib/http.js";

const doubles = vi.hoisted(() => ({ db: {}, provider: vi.fn(), reserve: vi.fn(), config: vi.fn(), speech:vi.fn() }));
vi.mock("../../src/lib/domain/studio/animation-sound.js",()=>({
  speak:doubles.speech,validateSound:vi.fn(),preflightSpeech:vi.fn(),animationVoiceLibrary:vi.fn()
}));
vi.mock("../../src/lib/domain/studio/speech-review.js",()=>({reviewSpeech:vi.fn()}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: doubles.db }));
vi.mock("../../src/lib/domain/studio/providers.js", () => ({
  studioConfig: doubles.config, imageClient: () => ({ chat: { completions: { create: doubles.provider } } }),
}));
vi.mock("../../src/lib/domain/billing/ledger.js", () => ({
  lockUser: async () => ({ id: "owner" }), usageSummary: async () => ({ credits: 100 }), reserveCreditLots: doubles.reserve,
}));
vi.mock("../../src/lib/domain/studio/animation-render.js", () => ({
  rendererEnabled: () => false, animationEngine: vi.fn(), sharedDocument: vi.fn(), renderProject: vi.fn(),
}));
vi.mock("../../src/lib/domain/studio/animation-stock.js", () => ({ searchPhotos: vi.fn() }));
vi.mock("../../src/lib/domain/assets/preview.js", () => ({ imagePreview: vi.fn() }));
vi.mock("../../src/lib/infra/storage/s3.js", () => ({ objectStorage: () => ({ put:vi.fn() }) }));
vi.mock("../../src/lib/domain/studio/media-inspect.js", () => ({ inspectMediaBytes: async () => ({ type:"audio",contentType:"audio/mpeg",duration:1 }) }));
vi.mock("../../src/lib/creation/access.js", () => ({ assertCreationAccess: vi.fn(), getCreationEnv: vi.fn() }));
vi.mock("../../src/lib/domain/studio/music-library.js", () => ({ activeTrack: vi.fn() }));

const { db, provider, reserve, config, speech } = doubles;
const voice={mode:"library",provider:"studio",id:"verified",speed:1.05,cost:2};
const cursor = { sessionId: "project", runId: "run", steps: 0 };
const session = { id: "project", currentVersion: 1, kind: "html", promptRatio: "16:9", promptDuration: 4, messages: [{ role: "user", text: "Intro" }] };
const channel = { name: "motion", model: "example", kind: "openai", studioCapability: "animation", scope: "public", apiKeyEnc: "fixture", apiKey: "fixture",
  baseURL: "https://example.invalid", animationMaxOutputTokens: 2000, animationMinBalance: 1,
  animationPricing: { inputTokensPer1M: 1000, cachedInputTokensPer1M: 500, outputTokensPer1M: 2000 } };
const response = { choices: [{ finish_reason: "stop", message: { content: "Held answer" } }], usage: {
  prompt_tokens: 1000, prompt_tokens_details: { cached_tokens: 100 }, completion_tokens: 200,
} };
let run;

beforeEach(async () => {
  Object.assign(db, {
    $transaction: callback => callback(db),
    serviceHeartbeat: { findUnique: vi.fn().mockResolvedValue({ updatedAt: new Date() }) },
    modelProvider: { findMany: async () => [{ name: channel.name, config: JSON.stringify(channel) }] },
    videoOperation: {create:vi.fn().mockResolvedValue({id:"op"}),update:vi.fn(),updateMany:vi.fn().mockResolvedValue({count:1})},
    animationSession: { findFirst: async () => session, update: vi.fn() },
    animationRun: {
      findFirst: async () => run, findUnique: async () => ({ status: run.status }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn(),
    },
    animationFile: { findMany: async () => [{ path: "timeline.json", content: '{"scenes":[]}' }] },
    animationCharge: { findUnique: async () => null, create: vi.fn() },
    creditLot: { update: vi.fn() }, creditTransaction: { create: vi.fn() }, user: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  });
  const [{ terms }] = await animationCatalog("owner");
  run = { id: "run", sessionId: "project", version: 1, status: "running", eventSequence: 0, updatedAt: new Date(), lockedUntil: null,
    transcript: [{ role: "user", content: "Intro" }], tokenUsage: { terms, channel: channel.name, credits: 0 } };
  config.mockResolvedValue({ animationChannel: channel });
  provider.mockResolvedValue(response);
  speech.mockImplementation(async (scene,selected,timeout,allowance,userId,submit)=>{
    await submit(selected.provider,"tts");
    return {bytes:Buffer.from("ID3"),duration:1.234,fixedCost:2,speechProvider:selected.provider,
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}};
  });
  reserve.mockResolvedValue([{ lotId: "lot", amount: 2 }]);
});

it("does not request a model when another worker acquired the lease", async () => {
  db.animationRun.updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(stepAnimationSession("owner", cursor)).rejects.toMatchObject({ code: "ANIMATION_RUN_BUSY" });
  expect(provider).not.toHaveBeenCalled();
});

it("pauses a stale in-flight step instead of submitting it again", async () => {
  run.lockedUntil = new Date(1);
  await stepAnimationSession("owner", cursor);
  expect(db.animationRun.updateMany.mock.calls[0][0].data).toMatchObject({ status: "paused", errorCode: "ANIMATION_INTERRUPTED" });
  expect(provider).not.toHaveBeenCalled();
});

it("requires fresh consent before calling a repriced channel", async () => {
  config.mockResolvedValueOnce({ animationChannel: { ...channel, animationMinBalance: 2 } });
  await stepAnimationSession("owner", cursor);
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data.errorCode).toBe("ANIMATION_TERMS_CHANGED");
  expect(provider).not.toHaveBeenCalled();
});

it("does not publish a result if the worker loses the lease during the request", async () => {
  db.animationRun.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
  await stepAnimationSession("owner", cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(reserve).not.toHaveBeenCalled();
  expect(db.animationSession.update).not.toHaveBeenCalled();
});

it("keeps a pending result private and releases it at the saved price without calling the model again", async () => {
  reserve.mockRejectedValueOnce(Object.assign(new Error("Insufficient"), { code: "INSUFFICIENT_CREDITS" }));
  await stepAnimationSession("owner", cursor);
  const held = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(held).toMatchObject({ status: "paused", errorCode: "INSUFFICIENT_CREDITS" });
  expect(publicUsage(held.tokenUsage)).toMatchObject({ pendingCost: 2, credits: 0 });
  expect(JSON.stringify(publicUsage(held.tokenUsage))).not.toContain("Held answer");
  expect(db.animationSession.update).not.toHaveBeenCalled();
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  run = { ...run, ...held };
  await controlAnimation("owner", { ...cursor, revision: run.updatedAt.getTime() }, "settle");
  expect(config).toHaveBeenCalledTimes(1);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create.mock.calls[0][0].data).toMatchObject({ idempotencyKey: "run:0", inputTokens: 900, cachedInputTokens: 100, outputTokens: 200, creditsCharged: 2 });
  expect(db.creditTransaction.create.mock.calls[0][0].data.amount).toBe(-2);
  expect(db.animationRun.update.mock.calls[0][0].data).toMatchObject({ status: "waiting_input", eventSequence: 1, tokenUsage: { credits: 2 } });
  expect(db.animationSession.update.mock.calls[0][0].data.messages.at(-1).text).toBe("Held answer");
});

it("pauses on missing usage without publishing or charging the response", async () => {
  provider.mockResolvedValueOnce({ choices: response.choices });
  await stepAnimationSession("owner", cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data).toMatchObject({
    status: "paused", errorCode: "ANIMATION_USAGE_MISSING", lockedUntil: null,
  });
  expect(reserve).not.toHaveBeenCalled();
  expect(db.animationSession.update).not.toHaveBeenCalled();
  expect(db.animationCharge.create).not.toHaveBeenCalled();
});

it("carries manual pause time across a resume and records it on just the next message", async () => {
  const now = Date.now();
  run = { ...run, createdAt:new Date(now - 65000), pausedAt:new Date(now - 60000), status:"paused" };
  await controlAnimation("owner", { ...cursor, revision: run.updatedAt.getTime() }, "resume");
  const resumed = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(resumed.tokenUsage.stepPausedMs).toBeGreaterThanOrEqual(60000);
  run = { ...run, ...resumed };
  await stepAnimationSession("owner", cursor);
  expect(db.animationSession.update.mock.calls[0][0].data.messages.at(-1)).toMatchObject({
    startedAt: run.createdAt.getTime(), pausedMs: resumed.tokenUsage.stepPausedMs,
  });
  expect(db.animationRun.update.mock.calls[0][0].data.tokenUsage).not.toHaveProperty("stepPausedMs");
});

it("settles an opted-in story draft once and pauses before drawing or buying speech",async()=>{
  db.animationFile.createMany=vi.fn();
  run.tokenUsage={...run.tokenUsage,storyPass:true,pauseAt:2};
  const args={question:"Where is the shadow?",thread:"A tree",takeaway:"The shadow moves as the sun changes position.",
    beats:[{role:"mechanism",point:"The shadow moves",proof:"Hold the tree still as the shadow shortens."}]};
  const call={id:"outline",type:"function",function:{name:"write_story",arguments:JSON.stringify(args)}};
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"tool_calls",message:{tool_calls:[call]}}]});
  await stepAnimationSession("owner",cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(provider.mock.calls[0][0].tools.map(t=>t.function.name)).toContain("write_story");
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(speech).not.toHaveBeenCalled();
  const saved=db.animationFile.createMany.mock.calls[0][0].data;
  expect(saved).toHaveLength(1);
  expect(JSON.parse(saved[0].content)).toMatchObject({status:"draft",story:args,scenes:[]});
  expect(db.animationRun.update.mock.calls[0][0].data).toMatchObject({status:"paused",tokenUsage:{credits:2,written:false}});
});

it.each([true,false])("reopens the outline on rewrite only for draft=%s",async draft=>{
  const plan={draft,story:{question:"Why?",thread:"Object",takeaway:"Answer",beats:[]},scenes:[]};
  run.status="waiting_input";
  run.tokenUsage.storyPass=true;
  run.transcript.push({role:"assistant",tool_calls:[{id:"board",function:{name:"confirm_script",arguments:"{}"}}]});
  db.animationSession.findFirst=async()=>({...session,messages:[...session.messages,{kind:"script",plan}]});
  db.animationFile.findMany=async()=>[{path:"spec.json",content:JSON.stringify(plan)}];
  db.animationFile.createMany=vi.fn();
  await postAnimationMessage("owner",{...cursor,text:"Change the example",approve:false});
  expect(db.animationFile.createMany).toHaveBeenCalledTimes(draft?1:0);
  if (draft) {
    const saved=JSON.parse(db.animationFile.createMany.mock.calls[0][0].data[0].content);
    expect(saved.status).toBe("draft");
    expect(saved.story).toBeUndefined();
  }
  expect(provider).not.toHaveBeenCalled();
  expect(speech).not.toHaveBeenCalled();
});

it("keeps the direct planning path for projects without a story pass",async()=>{
  await stepAnimationSession("owner",cursor);
  const names=provider.mock.calls[0][0].tools.map(t=>t.function.name);
  expect(names).toContain("confirm_script");
  expect(names).not.toContain("write_story");
  expect(provider).toHaveBeenCalledTimes(1);
});

it("settles an in-flight tool response once and respects a concurrent pause", async () => {
  db.animationFile.findMany = async () => [{ path: "timeline.json", content: JSON.stringify({
    scenes: [{ title: "Intro", description: "Chart", duration: 4 }],
  }) }];
  provider.mockImplementationOnce(async () => {
    run.status = "paused";
    const call = { id: "icon-1", type: "function", function: { name: "search_icon", arguments: '{"query":"chart"}' } };
    return { ...response, choices: [{ finish_reason: "tool_calls", message: { tool_calls: [call] } }] };
  });
  await stepAnimationSession("owner", cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.animationRun.update.mock.calls[0][0].data).toMatchObject({
    status: "paused", eventSequence: 1, tokenUsage: { credits: 2 },
    transcript: expect.arrayContaining([expect.objectContaining({ role: "tool", tool_call_id: "icon-1", content: expect.stringContaining('"ok":true') })]),
  });
});

it("retires only the observed stale lease if the background worker can no longer access the project", async () => {
  const lockedUntil = new Date(1);
  db.animationRun.findFirst = async () => ({ ...run, userId: "owner", lockedUntil, session });
  assertCreationAccess.mockImplementationOnce(() => { throw Object.assign(new Error(), { code: "ACCESS_DENIED" }); });
  await advanceAnimationQueue();
  expect(db.animationRun.updateMany).toHaveBeenCalledTimes(1);
  expect(db.animationRun.updateMany).toHaveBeenCalledWith({
    where: { id: run.id, eventSequence: 0, status: "running", lockedUntil, updatedAt: run.updatedAt },
    data: { status: "paused", lockedUntil: null, pausedAt: expect.any(Date), errorCode: "ANIMATION_INTERRUPTED" },
  });
  expect(provider).not.toHaveBeenCalled();
});

function openingVoice(selected=voice) {
  run.tokenUsage = { ...run.tokenUsage, duration:4, nativeVoice:true, voiceLead:true, voicePending:true,
    ...(selected?{sound:{voice:selected,music:"off",effects:false}}:{}) };
  db.animationFile.findMany = async () => [{ path:"timeline.json",content:JSON.stringify({ voiceover:true,voiceName:selected?.id,scenes:[{ title:"Intro", description:"Chart", duration:4, narration:"山河往事。" }] }) }];
  db.animationFile.createMany = vi.fn();
  db.assetReference = { createMany:vi.fn() };
  db.asset = { create:vi.fn() };
}

it("does not send speech to an unverified director when the legacy run had no speaker",async()=>{
  openingVoice(null);
  await stepAnimationSession("owner",cursor);
  expect(provider).not.toHaveBeenCalled();
  expect(speech).not.toHaveBeenCalled();
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data).toMatchObject({status:"paused",errorCode:"ANIMATION_LIBRARY_CHANGED"});
});

it("saves a measured library take in spec.json without finishing before visuals", async () => {
  openingVoice();
  await stepAnimationSession("owner",cursor);
  expect(provider).not.toHaveBeenCalled();
  expect(speech).toHaveBeenCalledTimes(1);
  expect(speech.mock.calls[0][1]).toEqual(voice);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  const file=db.animationFile.createMany.mock.calls[0][0].data[0];
  expect(file.path).toBe("spec.json");
  const saved = JSON.parse(file.content);
  expect(saved.version).toBe("html-video-spec-v1");
  expect(saved.scenes[0].production.voiceDuration).toBe(1.234);
  expect(saved.scenes[0].production.voiceId).toBe(db.asset.create.mock.calls[0][0].data.id);
  expect(db.animationRun.update.mock.calls[0][0].data).toMatchObject({ status:"running",tokenUsage:{voiceLead:false, voicePending:false} });
});

it("pauses on missing audio, then resumes visuals on explicit skip without billing for a retry", async () => {
  openingVoice();
  speech.mockRejectedValueOnce(new AppError("ANIMATION_VOICE_MISSING",502));
  await stepAnimationSession("owner",cursor);
  const held = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(held).toMatchObject({ status:"paused",errorCode:"ANIMATION_VOICE_MISSING" });
  run = { ...run,...held };
  await controlAnimation("owner",{ ...cursor,revision:run.updatedAt.getTime(),skipVoice:true },"resume");
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data).toMatchObject({ status:"running",tokenUsage:{ voiceLead:false,voicePending:false,nativeVoice:false } });
  const saved=JSON.parse(db.animationFile.createMany.mock.calls.at(-1)[0].data[0].content);
  expect(saved.audioPlan).toMatchObject({voiceover:false,voice:""});
  expect(speech).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
});

it("coalesces a paid sample, replays its receipt and rejects a mismatched receipt", async () => {
  vi.stubEnv("STUDIO_TOOLS_URL","https://example.invalid");
  vi.stubEnv("STUDIO_TOOLS_KEY","fixture");
  try {
    let asset = null,sampleRow=null;
    db.speechAudition={findUnique:async()=>sampleRow,findFirst:async()=>sampleRow,
      createMany:async({data})=>{sampleRow=data[0];return {count:1};},
      updateMany:async({data})=>{Object.assign(sampleRow,data);return {count:1};},update:async({data})=>Object.assign(sampleRow,data)};
    db.asset = { findUnique:async () => asset, create:async ({data}) => { asset = { ...data,status:"active" }; } };
    db.creditTransaction.findUnique = async () => ({ amount:-2 });
    const sound = { voice, tone:"auto", music:"off", effects:false, captions:"off" };
    const request = { model:channel.name,terms:run.tokenUsage.terms,zh:true,sound };
    const sample = data => auditionVoice("owner",data,"one-sample-key-for-replay");
    const [a,b] = await Promise.all([sample(request),sample(request)]);
    expect(a).toEqual(b);
    expect(await sample(request)).toEqual(a);
    await expect(sample({ ...request,sound:{ ...sound,voice:{...voice,id:"other"} } })).rejects.toMatchObject({ code:"IDEMPOTENCY_CONFLICT" });
    expect(speech).toHaveBeenCalledTimes(1);
    expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllEnvs(); }
});

it("gives a healthy worker exclusive dispatch and settles a paid step once", async () => {
  run.tokenUsage.background = true;
  await stepAnimationSession("owner", cursor);
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  const committed = await stepAnimationSession("owner", { ...cursor, workerRevision: run.updatedAt.getTime() });
  expect(committed).toBe(true);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.animationRun.update.mock.calls[0][0].data.status).toBe("waiting_input");
});

it("allows foreground fallback only after losing the worker heartbeat", async () => {
  run.tokenUsage.background = true;
  db.serviceHeartbeat.findUnique.mockResolvedValue({ updatedAt: new Date(1) });
  await stepAnimationSession("owner", cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationRun.updateMany.mock.calls[0][0].where).toMatchObject({
    id:run.id, eventSequence:0, updatedAt:run.updatedAt, status:"running", lockedUntil:null,
  });
});

it("watches only the owner's current revision and reports a worker outage even without a new step", async () => {
  run.tokenUsage.background = true;
  const watch = { runId:run.id, revision:run.updatedAt.getTime() };
  db.animationRun.findFirst = vi.fn().mockResolvedValue({ ...run, session });
  db.animationSession.findFirst = vi.fn().mockResolvedValue({ ...session, updatedAt:new Date() });
  db.animationRun.findMany = vi.fn().mockResolvedValue([]);
  db.animationFile.findFirst = vi.fn().mockResolvedValue(null);
  expect(await animationSnapshot("owner",session.id,watch)).toEqual({ unchanged:true });
  expect(db.animationRun.findFirst.mock.calls[0][0].where).toMatchObject({
    userId:"owner", sessionId:session.id, id:run.id, status:"running",
  });
  expect(db.animationSession.findFirst).not.toHaveBeenCalled();
  expect(db.animationRun.findMany).not.toHaveBeenCalled();
  db.serviceHeartbeat.findUnique.mockResolvedValue(null);
  expect(await animationSnapshot("owner",session.id,watch)).toMatchObject({
    run:{ id:run.id, workerReady:false, usage:{background:true} },
  });
  expect(provider).not.toHaveBeenCalled();
});

it('does not dispatch a stale background claim after the user withdrew permission',async()=>{
  const workerRevision=run.updatedAt.getTime();
  run.tokenUsage.background=false;
  await stepAnimationSession('owner',{...cursor,workerRevision});
  expect(provider).not.toHaveBeenCalled();
  run.tokenUsage.background=true;
  await stepAnimationSession('owner',{...cursor,workerRevision:workerRevision-1});
  expect(provider).not.toHaveBeenCalled();
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
});

it('retiring an expired paused step does not immediately resubmit or silently start the next call',async()=>{
  run.status='paused';run.lockedUntil=new Date(1);
  await controlAnimation('owner',{...cursor,revision:run.updatedAt.getTime()},'resume');
  expect(db.animationRun.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{lockedUntil:null,errorCode:'ANIMATION_INTERRUPTED'}}));
  expect(provider).not.toHaveBeenCalled();
});

it('does not submit a chargeable director request after the final dispatch guard loses its lease',async()=>{
  db.videoOperation.updateMany.mockResolvedValueOnce({count:0});
  await stepAnimationSession('owner',cursor);
  expect(provider).not.toHaveBeenCalled();
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  expect(db.videoOperation.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:'op',submittedAt:null,run:expect.objectContaining({status:'running'})})}));
  expect(db.videoOperation.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'not_submitted'})}));
});

it('leaves a library retake in comparison before applying the take',async()=>{
  openingVoice();
  Object.assign(run.tokenUsage,{voiceLead:false,voiceBudget:50000,operation:'revoice',fromVersion:1});
  await stepAnimationSession('owner',cursor);
  expect(speech).toHaveBeenCalledTimes(1);
  expect(db.animationRun.update.mock.calls[0][0].data).toMatchObject({status:'candidate',tokenUsage:{voicePending:false}});
  expect(db.videoOperation.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({shots:[1],respondedAt:expect.any(Date)})}));
});
