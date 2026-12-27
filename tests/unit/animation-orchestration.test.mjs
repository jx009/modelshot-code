// Exercise the orchestration boundary entirely in memory. No DB, network or paid calls.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { animationCatalog, animationSnapshot, auditionVoice, controlAnimation, postAnimationMessage, stepAnimationSession } from "../../src/lib/domain/studio/animation-agent.js";
import { advanceAnimationQueue } from "../../src/lib/domain/studio/animation-queue.js";
import { assertCreationAccess } from "../../src/lib/creation/access.js";
import { publicUsage } from "../../src/lib/domain/studio/animation-project.js";
import { filmSpec } from "../../src/lib/video/film-spec.js";
import { synthesizeSpeech } from "../../src/lib/domain/studio/voice.js";
import { AppError } from "../../src/lib/http.js";

const doubles = vi.hoisted(() => ({ db: {}, provider: vi.fn(), reserve: vi.fn(), config: vi.fn(), speech:vi.fn(),render:vi.fn(),vision:false }));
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
  rendererEnabled: () => doubles.vision, animationEngine: vi.fn(), sharedDocument: vi.fn(), renderProject:doubles.render,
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
  animationPricing: { inputTokensPer1M: 100, cachedInputTokensPer1M: 50, outputTokensPer1M: 200, cnyPerUsd: 7.5, multiplier: 0.1 } };
const response = { choices: [{ finish_reason: "stop", message: { content: "Held answer" } }], usage: {
  prompt_tokens: 1000, prompt_tokens_details: { cached_tokens: 100 }, completion_tokens: 200,
} };
let run;
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});

beforeEach(async () => {
  doubles.vision=false;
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

it.each([{ cnyPerUsd: 7.25 }, { multiplier: 1 }])("requires fresh consent for new USD conversion terms %j", async change => {
  config.mockResolvedValueOnce({ animationChannel: { ...channel, animationPricing: { ...channel.animationPricing, ...change } } });
  await stepAnimationSession("owner", cursor);
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data.errorCode).toBe("ANIMATION_TERMS_CHANGED");
  expect(provider).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});

it.each([[undefined,12],[0.1,2],[0,0]])("bills the quoted USD token rates with multiplier %s and separates cached input", async (multiplier, credits) => {
  const animationPricing = {inputTokensPer1M:8,cachedInputTokensPer1M:4,outputTokensPer1M:40};
  if (multiplier !== undefined) animationPricing.multiplier = multiplier;
  const director = {...channel,animationPricing};
  db.modelProvider.findMany = async () => [{name:director.name,config:JSON.stringify(director)}];
  const [offer] = await animationCatalog("owner");
  expect(offer.pricing).not.toHaveProperty("multiplier");
  expect(offer.pricing).not.toHaveProperty("cnyPerUsd");
  run.tokenUsage.terms = offer.terms;
  config.mockResolvedValueOnce({animationChannel:director});
  provider.mockResolvedValueOnce({...response,usage:{prompt_tokens:20000,prompt_tokens_details:{cached_tokens:10000},completion_tokens:1000}});
  if (credits) reserve.mockResolvedValueOnce([{lotId:"lot",amount:credits}]);
  await stepAnimationSession("owner",cursor);
  expect(db.animationCharge.create.mock.calls[0][0].data).toMatchObject({
    inputTokens:10000,cachedInputTokens:10000,outputTokens:1000,creditsCharged:credits,
  });
  expect(db.animationSession.update.mock.calls[0][0].data.messages.at(-1).stepCredits).toBe(credits);
  if (credits) expect(db.creditTransaction.create.mock.calls[0][0].data.amount).toBe(-credits);
  else {
    expect(reserve).not.toHaveBeenCalled();
    expect(db.creditTransaction.create).not.toHaveBeenCalled();
  }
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
  expect(held.tokenUsage.pendingSettlement.channel.animationPricing).toMatchObject({cnyPerUsd:7.5,multiplier:0.1});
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

it("preserves a legacy pending charge quoted before USD conversion", async () => {
  reserve.mockRejectedValueOnce(new AppError("INSUFFICIENT_CREDITS", 402));
  await stepAnimationSession("owner", cursor);
  const held = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  const receipt = held.tokenUsage.pendingSettlement;
  // The old 1000 / 500 / 2000 credit rates quoted two credits for 900 / 100 / 200 tokens.
  receipt.channel.animationPricing = {inputTokensPer1M:1000,cachedInputTokensPer1M:500,outputTokensPer1M:2000};
  run = { ...run, ...held };
  await controlAnimation("owner", { ...cursor, revision: run.updatedAt.getTime() }, "settle");
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.creditTransaction.create.mock.calls[0][0].data.amount).toBe(-2);
  expect(db.animationCharge.create.mock.calls[0][0].data.creditsCharged).toBe(2);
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

// Persist the conditional writes in memory between independent worker polls.
function backgroundRun() {
  Object.assign(run,{userId:"owner",session});
  run.tokenUsage.background=true;
  // A failed debit rolls back the lease release in the same transaction.
  db.$transaction=async callback=>{
    const before=run;
    try { return await callback(db); }
    catch (error) { run=before; throw error; }
  };
  db.animationRun.updateMany.mockImplementation(async({where,data})=>{
    if (typeof where.status==="string" && where.status!==run.status ||
        where.lockedUntil!==undefined && where.lockedUntil!==run.lockedUntil ||
        where.updatedAt && where.updatedAt!==run.updatedAt) return {count:0};
    run={...run,...data,updatedAt:new Date()};
    return {count:1};
  });
}

function drawing(index) {
  return {index,html:`<svg viewBox="0 0 100 100"><g id="actor${index}" transform="translate(5 0)"><circle cx="30" cy="40" r="20"/></g></svg>`,
    css:"",tracks:[{target:`#actor${index}`,start:0,duration:1,from:{x:0},to:{x:24}}]};
}
function answerWith(...calls) {
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"tool_calls",message:{
    tool_calls:calls.map(([name,args],i)=>({id:"tool"+i,type:"function",function:{name,arguments:JSON.stringify(args)}}))
  }}]});
}
async function visualWorker(limit=2000,animationReviewFrames=0) {
  backgroundRun();
  const director={...channel,animationMaxOutputTokens:limit,animationReviewFrames};
  db.modelProvider.findMany=async()=>[{name:director.name,config:JSON.stringify(director)}];
  const [{terms}]=await animationCatalog("owner");
  config.mockResolvedValue({animationChannel:director});
  Object.assign(run.tokenUsage,{terms,duration:4,operation:"fillShots",onlyScene:[2,3]});
  const files=new Map([["timeline.json",JSON.stringify({scenes:[1,2,3].map(index=>({
    title:"Shot "+index,description:"Move a circle",duration:index===1?2:1,voiceId:"saved"+index
  }))})],["scenes/1.json",JSON.stringify(drawing(1))]]);
  db.animationFile.findMany=async()=>[...files].map(([path,content])=>({path,content}));
  db.animationFile.createMany=vi.fn(async({data})=>{for(const item of data) files.set(item.path,item.content);});
  db.animationRun.update.mockImplementation(async({data})=>{run={...run,...data,updatedAt:new Date()};});
  return files;
}

it("reads a prior shot once, then writes from context without another lookup or a new version",async()=>{
  const files=await visualWorker();
  answerWith(["read_scene",{index:1}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({background:true,stalled:0,visualRecovery:{context:true,index:2,turns:1}});
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({context:true,next:"focus",source:"worker"});
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  const request=provider.mock.calls[1][0];
  expect(request.tools.map(t=>t.function.name)).toEqual(["write_scene"]);
  expect(JSON.stringify(request.messages)).toContain("previousGroups");
  expect(files.has("scenes/2.json")).toBe(true);
  expect(run.tokenUsage).toMatchObject({visualRecovery:null,revised:[2],stalled:0});
  expect(speech).not.toHaveBeenCalled();
});

it("saves an accepted prefix, fixes a rejected track in place and settles each response once",async()=>{
  const files=await visualWorker(16000);
  const before=files.get("scenes/1.json"),plan=files.get("timeline.json");
  const invalid=drawing(3);
  invalid.tracks[0].duration=20;
  answerWith(["write_scene",drawing(2)],["write_scene",invalid],["complete",{}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{revised:[2],visualRecovery:{index:3,draft:invalid}}});
  expect(files.has("scenes/3.json")).toBe(false);
  expect(publicUsage(run.tokenUsage)).not.toHaveProperty("visualRecovery");
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data).toMatchObject({saved:true,shots:[2],
    agentTrace:{strategy:"batch",targets:[2,3],issue:"timing",next:"repair",calls:[{name:"write_scene"},{name:"write_scene",issue:"timing"},{name:"complete",skipped:true}]}});
  answerWith(["repair_scene",{index:3,tracks:drawing(3).tracks}]);
  await advanceAnimationQueue();
  expect(provider.mock.calls[1][0].tools.map(t=>t.function.name)).toContain("repair_scene");
  expect(run).toMatchObject({status:"completed",eventSequence:2,tokenUsage:{revised:[2,3],visualRecovery:null}});
  expect(JSON.parse(files.get("scenes/3.json"))).toMatchObject({html:invalid.html,tracks:drawing(3).tracks});
  expect(files.get("scenes/1.json")).toBe(before);
  expect(files.get("timeline.json")).toBe(plan);
  expect(db.animationCharge.create.mock.calls.map(([arg])=>arg.data.idempotencyKey)).toEqual(["run:0","run:1"]);
  expect(speech).not.toHaveBeenCalled();
});

it("finishes two adjacent missing shots in one paid call",async()=>{
  const files=await visualWorker(16000);
  answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(files.has("scenes/3.json")).toBe(true);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.shots).toEqual([2,3]);
});

it("delivers an initial spec.json film from a single confirmed batch without paying for a finish-only step",async()=>{
  const files=await visualWorker(32000);
  const spec=filmSpec(JSON.parse(files.get("timeline.json")));
  files.clear();
  files.set("spec.json",JSON.stringify(spec));
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  answerWith(...[1,2,3].map(i=>["write_scene",drawing(i)]));
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data).toMatchObject({shots:[1,2,3],agentTrace:{strategy:"batch"}});
  expect(files.get("spec.json")).toBe(JSON.stringify(spec));
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
});

it("retains an approved shared stage and carries its pose into the next chapter",async()=>{
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  plan.arrangement={mood:"calm",bpm:84,motif:1,climax:2};
  files.clear();
  files.set("spec.json",JSON.stringify(filmSpec(plan)));
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  const chapter=index=>({index,moves:[{target:"#actor1",start:0,duration:1,to:{x:24*index}}]});
  answerWith(["write_film",{html:drawing(1).html,css:"",chapters:[chapter(1)]}]);
  await advanceAnimationQueue();
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace.strategy).toBe("shared");
  answerWith(["write_film",{chapters:[chapter(2),chapter(3)]}],["complete",{message:"done"}]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(JSON.parse(files.get("scenes/2.json")).tracks[0].from.x).toBe(24);
  expect(JSON.parse(files.get("scenes/3.json")).tracks[0].from.x).toBe(48);
});
it("saves a valid shared-stage prefix and resumes at the exact next pose without a finish-only call",async()=>{
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  plan.arrangement={mood:"calm",bpm:84,motif:1,climax:2};
  files.clear();
  files.set("spec.json",JSON.stringify(filmSpec(plan)));
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  const chapter=index=>({index,moves:[{target:"#actor1",start:0,duration:1,to:{x:24*index}}]});
  answerWith(["write_film",{html:drawing(1).html,css:"",chapters:[chapter(1),{index:2,moves:[]},chapter(3)]}],["complete",{}]);
  await advanceAnimationQueue();
  const first=files.get("scenes/1.json");
  expect(JSON.parse(first).tracks[0].to.x).toBe(24);
  expect(files.has("scenes/2.json")).toBe(false);
  expect(files.has("scenes/3.json")).toBe(false);
  expect(run.status).toBe("running");
  answerWith(["write_film",{chapters:[chapter(2),chapter(3)]}]);
  await advanceAnimationQueue();
  expect(JSON.parse(files.get("scenes/2.json")).tracks[0].from.x).toBe(24);
  expect(files.get("scenes/1.json")).toBe(first);
  expect(run.status).toBe("completed");
  expect(provider).toHaveBeenCalledTimes(2);
});

it("stops at three unproductive responses without letting the model replace the approved task",async()=>{
  const files=await visualWorker();
  provider.mockResolvedValueOnce(response);
  await advanceAnimationQueue();
  expect(run.status).toBe("running");
  answerWith(["report_error",{error:"Can't fit everything"}]);
  await advanceAnimationQueue();
  answerWith(["ask_user_question",{question:"Please fix timing"}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",errorCode:"ANIMATION_NO_PROGRESS",tokenUsage:{credits:0,background:false}});
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(3);
  await controlAnimation("owner",{...cursor,steps:3,revision:run.updatedAt.getTime(),background:true},"resume");
  answerWith(["write_scene",{html:drawing(2).html,tracks:[{...drawing(2).tracks[0],duration:2}]}]);
  await advanceAnimationQueue();
  expect(JSON.parse(files.get("scenes/2.json")).tracks[0].duration).toBe(1);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("honors a manual pause while a returned drawing is waiting to be committed",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  reserve.mockRejectedValueOnce(Object.assign(new Error(),{code:"P1001"}));
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("running");
  expect(run.tokenUsage.pendingSettlement.cost).toBe(2);
  await controlAnimation("owner",cursor,"pause");
  await vi.advanceTimersByTimeAsync(5000);
  await advanceAnimationQueue();
  expect(run.status).toBe("paused");
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  expect(files.has("scenes/2.json")).toBe(false);
  await controlAnimation("owner",{...cursor,revision:run.updatedAt.getTime()},"settle");
  expect(run.status).toBe("paused");
  expect(provider).toHaveBeenCalledTimes(1);
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});
it("keeps the final frame review queued through a busy renderer and a cut-off review response",async()=>{
  vi.useFakeTimers();
  doubles.vision=true;
  const files=await visualWorker(16000,2);
  answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.reviewPending).toBe(true);
  const saved=files.get("scenes/3.json");
  doubles.render.mockRejectedValueOnce(new AppError("ANIMATION_RENDER_UNAVAILABLE",503))
    .mockResolvedValue(["/9j/","/9j/"]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{reviewPending:true,retryAt:Date.now()+5000}});
  expect(provider).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{content:"incomplete"}}]});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{reviewPending:true,reviewed:0}});
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  answerWith(["complete",{message:"checked"}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"completed",tokenUsage:{reviewPending:false,reviewed:2}});
  expect(files.get("scenes/3.json")).toBe(saved);
  expect(doubles.render).toHaveBeenCalledTimes(3);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("never spends the pause budget on a rejected draft and honors it on a saved shot",async()=>{
  await visualWorker();
  run.tokenUsage.pauseAt=2;
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{visualRecovery:{index:2},credits:0}});
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["repair_scene",{index:2,tracks:drawing(2).tracks}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",tokenUsage:{visualRecovery:null,credits:2}});
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(2);
});

it("recovers rejected artwork in place without pausing or charging for failed checks",async()=>{
  const files=await visualWorker();
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  answerWith(["repair_scene",{index:2,tracks:[{...drawing(2).tracks[0],target:"#missing"}]}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,visualRecovery:{index:2,turns:2}}});
  expect(files.has("scenes/2.json")).toBe(false);
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["repair_scene",{index:2,tracks:drawing(2).tracks}]);
  await advanceAnimationQueue();
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(3);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("stops repeated reads at three calls and waits for a manual resume on the same shot",async()=>{
  vi.useFakeTimers();
  await visualWorker();
  for (let i=0;i<3;i++) {
    answerWith(["read_scene",{index:1}]);
    await advanceAnimationQueue();
  }
  expect(run).toMatchObject({status:"paused",errorCode:"ANIMATION_NO_PROGRESS",eventSequence:3,
    tokenUsage:{background:false,stepAttempts:3,visualRecovery:{index:2,turns:3}}});
  await vi.advanceTimersByTimeAsync(86400000);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(3);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  await controlAnimation("owner",{...cursor,steps:3,revision:run.updatedAt.getTime(),background:true},"resume");
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",eventSequence:4,tokenUsage:{background:true,revised:[2],visualRecovery:null,stepAttempts:0}});
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({source:"worker",strategy:"focus",targets:[2]});
});

it("discards a truncated batch and shrinks the next attempt to one shot",async()=>{
  const files=await visualWorker(16000);
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{tool_calls:[
    {id:"one",function:{name:"write_scene",arguments:JSON.stringify(drawing(2))}},
    {id:"two",function:{name:"write_scene",arguments:'{"index":3'}},
  ]}}]});
  await advanceAnimationQueue();
  expect(files.has("scenes/2.json")).toBe(false);
  expect(run.tokenUsage.truncated).toBe(true);
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({strategy:"focus",targets:[2]});
  expect(run.tokenUsage.revised).toEqual([2]);
});

it("does not finish a selected subset as a deliverable or touch a deferred shot",async()=>{
  const files=await visualWorker(16000);
  Object.assign(run.tokenUsage,{onlyScene:[2],deferredVisuals:[3]});
  answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(files.has("scenes/2.json")).toBe(true);
  expect(files.has("scenes/3.json")).toBe(false);
  expect(run).toMatchObject({status:"paused",tokenUsage:{awaitingShots:true,background:false}});
});

it("does not allow a batch to replace an earlier or unselected drawing",async()=>{
  const files=await visualWorker(16000);
  const original=files.get("scenes/1.json");
  answerWith(["write_scene",{...drawing(1),css:".a{}"}],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(files.get("scenes/1.json")).toBe(original);
  expect(files.has("scenes/3.json")).toBe(false);
  expect(db.animationFile.createMany).not.toHaveBeenCalled();
});

it("retries a dropped call on the worker with no browser and bills the recovered step once",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  provider.mockRejectedValueOnce(Object.assign(new Error(),{status:503}));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",lockedUntil:null,errorCode:null,
    tokenUsage:{background:true,retryAttempts:1,retryAt:Date.now()+5000}});
  expect(publicUsage(run.tokenUsage).retryAt).toBe(run.tokenUsage.retryAt);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(4999);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await advanceAnimationQueue()).toBe(true);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create.mock.calls[0][0].data.idempotencyKey).toBe("run:0");
  const saved=db.animationRun.update.mock.calls[0][0].data;
  expect(saved).toMatchObject({status:"waiting_input",eventSequence:1,tokenUsage:{background:true}});
  expect(saved.tokenUsage).not.toHaveProperty("retryAt");
  expect(saved.tokenUsage).not.toHaveProperty("retryAttempts");
});

it("caps a throttled provider at three total requests across polls until explicit resume",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  provider.mockRejectedValue(Object.assign(new Error(),{status:429}));
  for (const [index,delay] of [5000,15000].entries()) {
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({retryAttempts:index+1,retryAt:Date.now()+delay});
    expect(run.status).toBe("running");
    await vi.advanceTimersByTimeAsync(delay);
  }
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",lockedUntil:null,errorCode:"ANIMATION_RETRIES_EXHAUSTED",tokenUsage:{background:false,stepAttempts:3}});
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  await vi.advanceTimersByTimeAsync(86400000);
  await advanceAnimationQueue();
  await stepAnimationSession("owner",cursor);
  expect(provider).toHaveBeenCalledTimes(3);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  await controlAnimation("owner",{...cursor,revision:run.updatedAt.getTime(),background:true},"resume");
  provider.mockResolvedValueOnce(response);
  await advanceAnimationQueue();
  const saved=db.animationRun.update.mock.calls[0][0].data;
  expect(saved.tokenUsage).not.toHaveProperty("retryAttempts");
  expect(saved.tokenUsage).not.toHaveProperty("retryAt");
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("shares one call budget across dropped connections, validation and truncation",async()=>{
  vi.useFakeTimers();
  await visualWorker();
  provider.mockRejectedValueOnce(new Error("disconnect"));
  await advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(5000);
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({stepAttempts:2,stalled:1});
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{content:"partial"}}]});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",errorCode:"ANIMATION_NO_PROGRESS",tokenUsage:{stepAttempts:3}});
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(3);
  expect(db.creditTransaction.create).not.toHaveBeenCalled();
});

it("recovers an expired worker lease without redispatching until the next due poll",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  run.lockedUntil=new Date(1);
  await advanceAnimationQueue();
  expect(run).toMatchObject({lockedUntil:null,status:"running",tokenUsage:{retryAttempts:1}});
  expect(db.videoOperation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where:{runId:"run",step:0,status:"running",createdAt:{lte:new Date(1)}},
  }));
  expect(provider).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await advanceAnimationQueue()).toBe(true);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
});

it("counts a lost worker's possible third submission conservatively and never resends it",async()=>{
  backgroundRun();
  run.tokenUsage.stepAttempts=2;
  run.lockedUntil=new Date(1);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",errorCode:"ANIMATION_RETRIES_EXHAUSTED",tokenUsage:{stepAttempts:3}});
  await advanceAnimationQueue();
  expect(provider).not.toHaveBeenCalled();
  expect(db.videoOperation.create).not.toHaveBeenCalled();
});

it("never schedules retries over a manual pause during a disconnect",async()=>{
  backgroundRun();
  provider.mockImplementationOnce(async()=>{
    await controlAnimation("owner",cursor,"pause");
    throw new TypeError("connection reset");
  });
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",lockedUntil:null});
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  expect(reserve).not.toHaveBeenCalled();
});

it("does not retry rejected credentials or publish partial output",async()=>{
  backgroundRun();
  provider.mockRejectedValueOnce(Object.assign(new Error(),{status:401}));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",errorCode:"ANIMATION_MODEL_REJECTED"});
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  expect(db.animationSession.update).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});

it("permits an old paused project to opt into the worker without a fresh heartbeat",async()=>{
  vi.stubEnv("ANIMATION_BACKGROUND_DISABLED","false");
  backgroundRun();
  run.status="paused";
  run.errorCode="ANIMATION_MODEL_FAILED";
  run.tokenUsage.background=false;
  run.tokenUsage.retryAttempts=3;
  db.serviceHeartbeat.findUnique.mockResolvedValue(null);
  await controlAnimation("owner",{...cursor,revision:run.updatedAt.getTime(),background:true},"resume");
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true}});
  expect(run.tokenUsage).not.toHaveProperty("retryAttempts");
  expect(provider).not.toHaveBeenCalled();
  expect(await advanceAnimationQueue()).toBe(true);
  expect(provider).toHaveBeenCalledTimes(1);
});

it("respects an explicitly disabled background service",async()=>{
  vi.stubEnv("ANIMATION_BACKGROUND_DISABLED","true");
  run.status="paused";
  await expect(controlAnimation("owner",{...cursor,revision:run.updatedAt.getTime(),background:true},"resume"))
    .rejects.toMatchObject({code:"ANIMATION_BACKGROUND_OFFLINE"});
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it("throws away partial tool calls on stream disconnect and keeps the failed request reference",async()=>{
  backgroundRun();
  config.mockResolvedValueOnce({animationChannel:{...channel,animationStreaming:true}});
  async function* brokenStream() {
    yield {choices:[{index:0,delta:{tool_calls:[{id:"tool",index:0,function:{name:"write_scene",arguments:'{"index":'}}]}}]};
    throw new TypeError("reset");
  }
  provider.mockReturnValueOnce({withResponse:async()=>({data:brokenStream(),response:{headers:new Headers({"x-oneapi-request-id":"gw-1"})}})});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",eventSequence:0,tokenUsage:{retryAttempts:1}});
  expect(db.animationSession.update).not.toHaveBeenCalled();
  expect(db.videoOperation.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({gatewayRequestId:"gw-1"})}));
  expect(db.animationCharge.create).not.toHaveBeenCalled();
});

it("retries a transient preflight and then saves the same returned receipt without a second model call",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  const unavailable=Object.assign(new Error(),{code:"P1001"});
  config.mockRejectedValueOnce(unavailable);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{retryAttempts:1}});
  expect(provider).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  reserve.mockRejectedValueOnce(unavailable);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,lockedUntil:null,eventSequence:0,
    tokenUsage:{stepAttempts:0,retryAt:Date.now()+15000,pendingSettlement:{cost:2}}});
  expect(db.videoOperation.create.mock.calls[0][0].data.agentTrace.retry).toBe(0);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  for (const delay of [15000,30000]) {
    await vi.advanceTimersByTimeAsync(delay);
    reserve.mockRejectedValueOnce(unavailable);
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({stepAttempts:0,pendingSettlement:{cost:2}});
    expect(provider).toHaveBeenCalledOnce();
  }
  await vi.advanceTimersByTimeAsync(60000);
  await advanceAnimationQueue();
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(db.animationRun.update.mock.calls[0][0].data.tokenUsage).not.toHaveProperty("pendingSettlement");
  expect(db.animationSession.update.mock.calls[0][0].data.messages.at(-1).text).toBe("Held answer");
});

it.each([401,429,503])("classifies HTTP %i at the speech transport boundary",async status=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status}));
  const provider={...channel,voiceOptions:{voices:[{id:"speaker",label:"Test"}]}};
  await expect(synthesizeSpeech(provider,{text:"测试",voice:"speaker"},{fetcher}))
    .rejects.toMatchObject({code:"VOICE_PROVIDER_REJECTED",status,retryable:status!==401});
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("recognizes disconnects after receiving speech headers",async()=>{
  const stream=new ReadableStream({start(controller){controller.error(new TypeError("connection reset"));}});
  const fetcher=vi.fn().mockResolvedValue(new Response(stream));
  const provider={...channel,voiceOptions:{voices:[{id:"speaker",label:"Test"}]}};
  await expect(synthesizeSpeech(provider,{text:"测试",voice:"speaker"},{fetcher}))
    .rejects.toMatchObject({code:"SPEECH_NETWORK_ERROR",retryable:true});
});

it.each(["SPEECH_NETWORK_ERROR","VOICE_RESULT_INVALID","ANIMATION_VOICE_MISSING"])("recovers %s once for the same missing clip",async code=>{
  vi.useFakeTimers();
  openingVoice();
  backgroundRun();
  speech.mockRejectedValueOnce(new AppError(code,503,true));
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({voicePending:true,retryAttempts:1});
  expect(db.asset.create).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await advanceAnimationQueue()).toBe(true);
  expect(speech).toHaveBeenCalledTimes(2);
  expect(db.asset.create).toHaveBeenCalledTimes(1);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(provider).not.toHaveBeenCalled();
});

it("does not retry a permanent rejection inside a successful speech response",async()=>{
  openingVoice();
  backgroundRun();
  speech.mockRejectedValueOnce(new AppError("VOICE_PROVIDER_REJECTED",502));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"paused",errorCode:"VOICE_PROVIDER_REJECTED"});
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  expect(db.animationCharge.create).not.toHaveBeenCalled();
});

it("renews the exact lease throughout a long active stream and settles under its latest token",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  config.mockResolvedValueOnce({animationChannel:{...channel,animationStreaming:true}});
  provider.mockImplementationOnce(async function* (_,options) {
    for (let i=0;i<4;i++) {
      await new Promise(resolve=>setTimeout(resolve,100000));
      if (options.signal.aborted) throw options.signal.reason;
      yield {choices:[{index:0,delta:{content:"word "}}]};
    }
    yield {choices:[{index:0,finish_reason:"stop"}],usage:response.usage};
  });
  const pending=advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(400001);
  expect(await pending).toBe(true);
  expect(provider).toHaveBeenCalledTimes(1);
  const leases=db.animationRun.updateMany.mock.calls.map(([q])=>q).filter(q=>q.data.lockedUntil);
  expect(leases).toHaveLength(7);
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].where.lockedUntil).toBe(leases.at(-1).data.lockedUntil);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("releases a silent provider for retry without blocking other work",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  provider.mockImplementationOnce((_,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener("abort",()=>reject(signal.reason),{once:true});
  }));
  const pending=advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(299999);
  expect(run.lockedUntil).toBeInstanceOf(Date);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(run).toMatchObject({status:"running",lockedUntil:null,tokenUsage:{retryAttempts:1}});
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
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
