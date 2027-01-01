// Exercise the orchestration boundary entirely in memory. No DB, network or paid calls.
import { describe, afterEach, beforeEach, expect, it, vi } from "vitest";
import {advanceDrawings,illustrationChannels} from "../../src/lib/domain/studio/illustration-jobs.js";
import {studioRequestId} from "../../src/lib/domain/studio/jobs.js";
import {readPlan} from "../../src/lib/domain/studio/animation-project.js";
import {starterFile} from "../../src/lib/domain/studio/animation-templates.js";
import { editIllustration, animationCatalog, animationSnapshot, auditionVoice, controlAnimation, postAnimationMessage, recoverForOwner, stepAnimationSession, testAnimationChannel } from "../../src/lib/domain/studio/animation-agent.js";
import { advanceAnimationQueue } from "../../src/lib/domain/studio/animation-queue.js";
import { assertCreationAccess } from "../../src/lib/creation/access.js";
import { publicUsage,reviewSamples } from "../../src/lib/domain/studio/animation-project.js";
import { DIRECTOR_IDLE_MS,LOST_LIMIT,STALL_THRESHOLD } from "../../src/lib/domain/studio/animation-recovery.js";
import { filmSpec } from "../../src/lib/video/film-spec.js";
import {styleRequest} from "../../src/lib/domain/studio/style-direction.js";
import { synthesizeSpeech } from "../../src/lib/domain/studio/voice.js";
import { AppError } from "../../src/lib/http.js";
import { POST as postStep } from "../../src/app/api/animation/agent/route.js";
import { rateLimit } from "../../src/lib/domain/identity/rate-limit.js";

vi.mock("../../src/lib/require-user.js",()=>({requireUser:async()=>({id:"owner"})}));
vi.mock("../../src/lib/domain/identity/rate-limit.js",()=>({rateLimit:vi.fn()}));
const doubles = vi.hoisted(() => ({ db: {}, provider: vi.fn(), reserve: vi.fn(), config: vi.fn(), speech:vi.fn(),render:vi.fn(),handoff:vi.fn(async()=>null),vision:false }));
vi.mock("../../src/lib/domain/studio/animation-sound.js",()=>({
  speak:doubles.speech,validateSound:vi.fn(),preflightSpeech:vi.fn(),animationVoiceLibrary:vi.fn()
}));
vi.mock("../../src/lib/domain/studio/speech-review.js",()=>({reviewSpeech:vi.fn()}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: doubles.db }));
vi.mock("../../src/lib/domain/studio/providers.js", () => ({
  capabilities:async()=>({tools:[{id:"generate",cost:3,available:true},{id:"edit",cost:4,available:true}]}),
  studioConfig: doubles.config, imageClient: () => ({ chat: { completions: { create: doubles.provider } },
    post:(path,{body},options)=>doubles.provider(body,options,path) }),
}));
vi.mock("../../src/lib/domain/billing/ledger.js", () => ({
  lockUser: async () => ({ id: "owner" }), usageSummary: async () => ({ credits: 100 }), reserveCreditLots: doubles.reserve,
}));
vi.mock("../../src/lib/domain/studio/animation-render.js", () => ({
  rendererEnabled: () => doubles.vision, animationEngine: vi.fn(), sharedDocument: vi.fn(), renderProject:doubles.render, renderHandoffFrame:doubles.handoff,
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
    $queryRaw:vi.fn(async()=>[]), systemConfig:{findMany:vi.fn(async()=>[])},
    serviceHeartbeat: { findUnique: vi.fn().mockResolvedValue({ updatedAt: new Date() }) },
    modelProvider: { findMany: async () => [{ name: channel.name, config: JSON.stringify(channel) }] },
    videoOperation: {create:vi.fn().mockResolvedValue({id:"op"}),update:vi.fn(),updateMany:vi.fn().mockResolvedValue({count:1})},
    animationSession: { findFirst: async () => session, update: vi.fn() },
    animationRun: {
      findMany:async query=>[await db.animationRun.findFirst(query)].filter(Boolean),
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

it("schedules a stale in-flight step again by itself instead of resubmitting it at once or stopping", async () => {
  run.lockedUntil = new Date(1);
  await stepAnimationSession("owner", cursor);
  const data = db.animationRun.updateMany.mock.calls[0][0].data;
  expect(data).toMatchObject({ errorCode: null, lockedUntil: null, tokenUsage: { autoResume: { count: 1, code: "ANIMATION_INTERRUPTED" } } });
  expect(data.status).not.toBe("paused");
  expect(data.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  expect(provider).not.toHaveBeenCalled();
});

it("requires fresh consent before calling a repriced channel", async () => {
  config.mockResolvedValueOnce({ animationChannel: { ...channel, animationMinBalance: 2 } });
  await stepAnimationSession("owner", cursor);
  expect(db.animationRun.updateMany.mock.calls.at(-1)[0].data.errorCode).toBe("ANIMATION_TERMS_CHANGED");
  expect(provider).not.toHaveBeenCalled();
});

describe("a film in production is not affected by a later change of the channel settings",()=>{
  const accepted=()=>{run.tokenUsage={...run.tokenUsage,quote:{...channel.animationPricing},setup:{vision:true,webSearch:true}};};
  // The film was approved on a channel that could research on the web.
  const approvedWithResearch=async()=>{
    db.modelProvider.findMany=async()=>[{name:channel.name,config:JSON.stringify({...channel,animationSupportsWebSearch:true})}];
    run.tokenUsage.terms=(await animationCatalog("owner"))[0].terms;
  };
  it("is finished at the rates its author accepted",async()=>{
    accepted();
    config.mockResolvedValueOnce({animationChannel:{...channel,animationPricing:{...channel.animationPricing,multiplier:1}}});
    await stepAnimationSession("owner",cursor);
    expect(provider).toHaveBeenCalledOnce();
    const data=db.animationRun.update.mock.calls.at(-1)[0].data;
    expect(data.errorCode ?? null).toBeNull();
    // The accepted quote and setup are kept, not replaced by the new settings.
    expect(data.tokenUsage.quote).toMatchObject({multiplier:0.1});
    expect(data.tokenUsage.setup).toEqual({vision:true,webSearch:true});
  });
  it("keeps researching on the web after an administrator turned web research off",async()=>{
    await approvedWithResearch();
    accepted();
    run.tokenUsage.researchPending=true;
    config.mockResolvedValueOnce({animationChannel:{...channel,animationSupportsWebSearch:false}});
    await stepAnimationSession("owner",cursor);
    expect(provider).toHaveBeenCalledOnce();
    expect(JSON.stringify(provider.mock.calls[0])).toContain("fact researcher");
    const states=db.animationRun.updateMany.mock.calls.map(call=>call[0].data.errorCode).filter(Boolean);
    expect(states).not.toContain("ANIMATION_MODEL_INCOMPATIBLE");
  });
  it("lets a film from before the setup was recorded keep the research it already relies on",async()=>{
    await approvedWithResearch();
    run.tokenUsage={...run.tokenUsage,quote:{...channel.animationPricing},researchPending:true};
    config.mockResolvedValueOnce({animationChannel:{...channel,animationSupportsWebSearch:false}});
    await stepAnimationSession("owner",cursor);
    expect(provider).toHaveBeenCalledOnce();
    expect(JSON.stringify(provider.mock.calls[0])).toContain("fact researcher");
  });
  it("records the setup while the settings are unchanged",async()=>{
    config.mockResolvedValueOnce({animationChannel:{...channel,animationSupportsWebSearch:true}});
    db.modelProvider.findMany=async()=>[{name:channel.name,config:JSON.stringify({...channel,animationSupportsWebSearch:true})}];
    run.tokenUsage.terms=(await animationCatalog("owner"))[0].terms;
    await stepAnimationSession("owner",cursor);
    expect(db.animationRun.update.mock.calls.at(-1)[0].data.tokenUsage.setup).toEqual({vision:true,webSearch:true});
  });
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

it("retries a reply without usage by itself, without publishing or charging the response", async () => {
  provider.mockResolvedValueOnce({ choices: response.choices });
  await stepAnimationSession("owner", cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  const data = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(data).toMatchObject({ errorCode: null, lockedUntil: null, tokenUsage: { autoResume: { count: 1, code: "ANIMATION_USAGE_MISSING" } } });
  expect(data.status).not.toBe("paused");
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

it("moves an unmarked legacy storyboard into the visual lane without double-counting its only slot",async()=>{
  backgroundRun();
  db.systemConfig.findMany.mockResolvedValue([{key:"animation_concurrency:user:owner",value:"1"}]);
  db.$queryRaw.mockImplementation(async parts=>parts.join("").includes("leaseLane") && run.lockedUntil
    ? [{id:run.id,userId:"owner",lane:run.tokenUsage.leaseLane}] : []);
  db.animationFile.findMany=async()=>[{path:"timeline.json",content:JSON.stringify({
    scenes:[{title:"Intro",description:"A tree",duration:4}],
  })}];
  await advanceAnimationQueue();
  const [claim,transfer]=db.animationRun.updateMany.mock.calls;
  expect(claim[0].data.tokenUsage.leaseLane).toBe("script");
  expect(transfer[0].where.lockedUntil).toEqual(claim[0].data.lockedUntil);
  expect(transfer[0].data.tokenUsage.leaseLane).toBe("visual");
  expect(provider).toHaveBeenCalledOnce();
  expect(db.animationCharge.create).toHaveBeenCalledOnce();
});

it("waits for the actual lane of a legacy run, then resumes the same step exactly once",async()=>{
  backgroundRun();
  db.systemConfig.findMany.mockResolvedValue([{key:"animation_concurrency",value:JSON.stringify({
    total:3,visual:1,script:3,voice:3,perUser:3,
  })}]);
  db.$queryRaw.mockResolvedValue([{id:"other",userId:"other",lane:"visual"}]);
  db.animationFile.findMany=async()=>[{path:"timeline.json",content:JSON.stringify({
    scenes:[{title:"Intro",description:"A tree",duration:4}],
  })}];
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",eventSequence:0,lockedUntil:null,tokenUsage:{nextLane:"visual"}});
  const claims=db.animationRun.updateMany.mock.calls.length;
  await advanceAnimationQueue();
  expect(db.animationRun.updateMany).toHaveBeenCalledTimes(claims);
  expect(db.videoOperation.create).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValue([]);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledOnce();
  expect(db.animationCharge.create).toHaveBeenCalledOnce();
  expect(db.animationRun.update.mock.calls[0][0].data.tokenUsage).not.toHaveProperty("nextLane");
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

it("makes the shot longer when its recording is longer, without speeding the voice up or asking", async () => {
  openingVoice();
  speech.mockImplementationOnce(async (scene,selected,timeout,allowance,userId,submit)=>{
    await submit(selected.provider,"tts");
    return {bytes:Buffer.from("ID3"),duration:6.2,fixedCost:2,speechProvider:selected.provider,
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}};
  });
  await stepAnimationSession("owner",cursor);
  const saved = JSON.parse(db.animationFile.createMany.mock.calls[0][0].data[0].content);
  // A 6.2 second take in a 4 second shot: the shot grows to 7 seconds.
  expect(saved.scenes[0].durationSec ?? saved.scenes[0].duration).toBe(7);
  expect(saved.scenes[0].production).toMatchObject({voiceDuration:6.2});
  expect(saved.scenes[0].production.voiceTempo ?? 1).toBe(1);
  const data = db.animationRun.update.mock.calls[0][0].data;
  expect(data).toMatchObject({ status:"running",tokenUsage:{voicePending:false,duration:7} });
  expect(data.tokenUsage.timing).toBeFalsy();
  expect(data.errorCode ?? null).toBeNull();
});

it("records missing audio again by itself, and still lets the author skip the voice without billing for a retry", async () => {
  openingVoice();
  speech.mockRejectedValueOnce(new AppError("ANIMATION_VOICE_MISSING",502));
  await stepAnimationSession("owner",cursor);
  const held = db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(held).toMatchObject({ errorCode:null,tokenUsage:{autoResume:{count:1,code:"ANIMATION_VOICE_MISSING"}} });
  expect(held.status).not.toBe("paused");
  // The author can still pause and choose to go on without a voice.
  run = { ...run,...held,status:"paused",pausedAt:new Date(),errorCode:"ANIMATION_VOICE_MISSING" };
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
async function visualWorker(limit=2000,animationReviewFrames=0,settings={}) {
  backgroundRun();
  const director={...channel,animationMaxOutputTokens:limit,animationReviewFrames,...settings};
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

describe("standalone SVG recovery",()=>{
  const start=starterFile("svg","16:9",4);
  const good=start.replace("</svg>",'<circle cx="5" cy="3" r="2"><animate attributeName="cx" from="5" to="40" dur="4s"/></circle></svg>');
  const invalid=good.replace('dur="4s"','dur="0s"');
  const fix={edits:[{before:'dur="0s"',after:'dur="4s"'}]};
  async function svgWorker(frames=0) {
    const files=await visualWorker(2000,frames);
    files.clear();
    files.set("animation.svg",start);
    run.session={...session,kind:"svg",messages:[...session.messages]};
    db.animationSession.findFirst=async()=>run.session;
    db.animationSession.update.mockImplementation(async({data})=>Object.assign(run.session,data));
    delete run.tokenUsage.operation;
    delete run.tokenUsage.onlyScene;
    return files;
  }
  const lastStep=()=>db.videoOperation.update.mock.calls.at(-1)[0].data;
  const act=action=>controlAnimation("owner",{...cursor,steps:run.eventSequence,revision:+run.updatedAt,background:true},action);

  it("counts one initial read as context, then patches the real rejected source and settles only useful work",async()=>{
    const files=await svgWorker();
    const secret="private-unpublished-graphic";
    const large=invalid.replace("<circle",'<desc>'+secret+"x".repeat(48000)+"</desc><circle");
    run.tokenUsage.autoSound=true;
    answerWith(["read_svg",{}]);
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({stepAttempts:0,stalled:0,svgRead:true});
    answerWith(["write_svg",{content:large,score:[{sound:"tick",start:0,duration:.2}]}],["complete",{}]);
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,stepAttempts:1,svgRecovery:{draft:{content:large}}}});
    expect(lastStep()).toMatchObject({status:"failed",saved:false,credits:0,agentTrace:{retry:0,noCharge:true,
      issue:"svg_duration",next:"svg_patch",calls:[{name:"write_svg",issue:"svg_duration"},{name:"complete",skipped:true}]}});
    expect(files.get("animation.svg")).toBe(start);
    expect(files.has("score.json")).toBe(false);
    expect(JSON.stringify([publicUsage(run.tokenUsage),run.transcript,run.session.messages,lastStep()])).not.toContain(secret);
    answerWith(["repair_svg",fix]);
    await advanceAnimationQueue();
    const request=provider.mock.calls[2][0];
    expect(request.tools.map(t=>t.function.name).sort()).toEqual(["complete","repair_svg","write_svg"]);
    const excerpt=JSON.parse(request.messages.at(-1).content);
    expect(excerpt.partial).toBe(true);
    expect(excerpt.fragment).toContain('dur="0s"');
    expect(excerpt.fragment.length).toBeLessThanOrEqual(16000);
    expect(JSON.stringify(request)).not.toContain(secret);
    expect(run).toMatchObject({status:"completed",tokenUsage:{svgRecovery:null,stepAttempts:0,outputTokens:600}});
    expect(lastStep()).toMatchObject({saved:true,agentTrace:{strategy:"svg_patch",retry:1,calls:[{name:"repair_svg"}]}});
    expect(files.get("animation.svg")).toBe(large.replace('dur="0s"','dur="4s"'));
    expect(JSON.parse(files.get("score.json"))).toMatchObject([{sound:"tick",duration:.2}]);
    expect(JSON.stringify(run.transcript)).not.toContain("dur=");
    expect(db.animationCharge.create.mock.calls.map(([{data}])=>data.creditsCharged)).toEqual([2,0,2]);
    expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
    expect(speech).not.toHaveBeenCalled();
  });

  it("normalizes generated Markdown, XML comments and a missing namespace without a second call",async()=>{
    const files=await svgWorker();
    const wrapped="```svg\n"+good.replace(' xmlns="http://www.w3.org/2000/svg"',"").replace("<circle","<!-- detail --><circle").trim()+"\n```";
    answerWith(["write_svg",{content:wrapped}],["complete",{}]);
    await advanceAnimationQueue();
    expect(files.get("animation.svg")).toBe(good.trim());
    expect(run.status).toBe("completed");
    expect(lastStep().agentTrace).not.toHaveProperty("issue");
    expect(provider).toHaveBeenCalledOnce();
  });

  it("uses a separate bounded budget, rejects read/check loops, then resumes explicitly with the draft",async()=>{
    const files=await svgWorker();
    for (const [i,call] of [["write_svg",{content:invalid}],["read_svg",{}],["contract_check",{}],["complete",{}]].entries()) {
      answerWith(call);
      await advanceAnimationQueue();
      expect(run.status).toBe(i===3?"paused":"running");
      expect(run.tokenUsage.svgRecovery.failures).toBe(i+1);
      expect(lastStep()).toMatchObject({saved:false,credits:0,agentTrace:{retry:i,noCharge:true}});
    }
    expect(run).toMatchObject({errorCode:"ANIMATION_SVG_REVIEW",tokenUsage:{background:false}});
    expect(run.tokenUsage.autoResume).toBeUndefined();
    expect(db.videoOperation.create.mock.calls.map(([{data}])=>data.agentTrace.strategy)).toEqual(["svg_draw","svg_patch","svg_redraw","svg_simple"]);
    expect(provider.mock.calls.slice(1).map(([request])=>request.tools.map(t=>t.function.name).sort()))
      .toEqual([["complete","repair_svg","write_svg"],["complete","write_svg"],["complete","write_svg"]]);
    expect(JSON.stringify(provider.mock.calls[2][0])).not.toContain('dur=');
    expect(files.get("animation.svg")).toBe(start);
    await advanceAnimationQueue();
    expect(provider).toHaveBeenCalledTimes(4);
    expect(reserve).not.toHaveBeenCalled();
    await act("resume");
    answerWith(["repair_svg",fix]);
    await advanceAnimationQueue();
    expect(files.get("animation.svg")).toBe(good);
    expect(run.status).toBe("completed");
    expect(db.creditTransaction.create).toHaveBeenCalledOnce();
  });

  it("recognizes the starter as missing animation, not a shot-order failure, and repairs without a saved draft",async()=>{
    const files=await svgWorker();
    answerWith(["contract_check",{}]);
    await advanceAnimationQueue();
    expect(lastStep().agentTrace).toMatchObject({issue:"svg_motion",next:"svg_retry"});
    answerWith(["write_svg",{content:good}]);
    await advanceAnimationQueue();
    expect(run.status).toBe("completed");
    expect(files.get("animation.svg")).toBe(good);
  });

  it("keeps the last accepted version on an invalid edit and rejects unsafe patch results",async()=>{
    const files=await svgWorker();
    files.set("animation.svg",good);
    files.set("score.json","[]");
    answerWith(["edit_file",{before:'dur="4s"',after:'dur="0s"'}]);
    await advanceAnimationQueue();
    answerWith(["repair_svg",{edits:[{before:'dur="0s"',after:'dur="2s" onload="invalid"'}]}],["complete",{}]);
    await advanceAnimationQueue();
    expect(run.status).toBe("running");
    expect(lastStep().agentTrace).toMatchObject({issue:"svg_attribute",next:"svg_redraw",noCharge:true});
    expect(files.get("animation.svg")).toBe(good);
    expect(files.get("score.json")).toBe("[]");
    expect(db.animationFile.createMany).not.toHaveBeenCalled();
    await act("pause");
    await advanceAnimationQueue();
    expect(provider).toHaveBeenCalledTimes(2);
    await act("cancel");
    expect(run.status).toBe("cancelled");
    expect(run.tokenUsage.svgRecovery).toBeNull();
    expect(reserve).not.toHaveBeenCalled();
  });

  it("discards incomplete commands, skips a repeated lookup and revalidates the simpler drawing",async()=>{
    const files=await svgWorker();
    provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{
      tool_calls:[{id:"bad",function:{name:"write_svg",arguments:JSON.stringify({content:good})}}]}}]});
    await advanceAnimationQueue();
    expect(lastStep()).toMatchObject({saved:false,credits:0,agentTrace:{issue:"truncated",next:"svg_retry"}});
    expect(run.tokenUsage.svgRecovery.draft).toBeUndefined();
    answerWith(["read_svg",{}]);
    await advanceAnimationQueue();
    expect(lastStep()).toMatchObject({saved:false,credits:0,agentTrace:{issue:"svg_missing",next:"svg_redraw"}});
    answerWith(["write_svg",{content:good}]);
    await advanceAnimationQueue();
    expect(files.get("animation.svg")).toBe(good);
    expect(run.status).toBe("completed");
    expect(db.creditTransaction.create).toHaveBeenCalledOnce();
  });

  it("retains the repair budget across a 429 and only renders approved content for review",async()=>{
    doubles.vision=true;
    const files=await svgWorker(1);
    doubles.render.mockResolvedValueOnce(["sample"]);
    answerWith(["write_svg",{content:invalid}]);
    await advanceAnimationQueue();
    provider.mockRejectedValueOnce(Object.assign(new Error("limited"),{status:429}));
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({lostAttempts:1,svgRecovery:{failures:1,draft:{content:invalid}}});
    expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
    expect(doubles.render).not.toHaveBeenCalled();
    delete run.tokenUsage.retryAt;
    answerWith(["repair_svg",fix]);
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"running",tokenUsage:{reviewPending:true,svgRecovery:null,lostAttempts:0}});
    expect(files.get("animation.svg")).toBe(good);
    answerWith(["complete",{}]);
    await advanceAnimationQueue();
    expect(doubles.render).toHaveBeenCalledOnce();
    expect(run.status).toBe("completed");
  });

  it("uses a direct write when an older two-strike SVG stop is resumed",async()=>{
    await svgWorker();
    Object.assign(run,{status:"paused",pausedAt:new Date(),errorCode:"ANIMATION_ART_REVIEW"});
    Object.assign(run.tokenUsage,{background:false,stalled:2,rejections:1});
    await act("resume");
    answerWith(["write_svg",{content:good}]);
    await advanceAnimationQueue();
    expect(provider.mock.calls[0][0].tools.map(t=>t.function.name).sort()).toEqual(["complete","write_svg"]);
    expect(run.status).toBe("completed");
  });

  it("rolls back a retime in a rejected batch and redraws from the saved artwork without changing its score",async()=>{
    const files=await svgWorker();
    const saved=good.replace("<circle","<title>Saved identity</title><circle");
    files.set("animation.svg",saved);
    const score=JSON.stringify([{sound:"tick",duration:.25,start:3}]);
    files.set("score.json",score);
    run.tokenUsage.autoSound=true;
    answerWith(["set_duration",{duration:1}],["write_svg",{content:invalid,score:[]}]);
    await advanceAnimationQueue();
    expect(lastStep()).toMatchObject({saved:false,credits:0,agentTrace:{issue:"svg_duration",next:"svg_patch"}});
    expect(run.session.promptDuration).toBe(4);
    expect(files.get("score.json")).toBe(score);
    answerWith(["repair_svg",{edits:[{before:"not-in-draft",after:""}]}]);
    await advanceAnimationQueue();
    expect(lastStep().agentTrace).toMatchObject({issue:"patch",next:"svg_redraw"});
    expect(JSON.stringify(provider.mock.calls.at(-1)[0])).not.toContain("Saved identity");
    answerWith(["write_svg",{content:saved.replace('to="40"','to="70"'),score:[{sound:"tick",start:0,duration:.1}]}]);
    await advanceAnimationQueue();
    expect(JSON.stringify(provider.mock.calls.at(-1)[0])).toContain("Saved identity");
    expect(run.status).toBe("completed");
    expect(files.get("score.json")).toBe(score);
    expect(db.creditTransaction.create).toHaveBeenCalledOnce();
  });

  it("rejects unsafe generated markup, never accepts a stale patch and keeps only the latest private draft",async()=>{
    const files=await svgWorker();
    answerWith(["write_svg",{content:good.replace("<circle",'<!--comment--><script>bad()</script><circle')}]);
    await advanceAnimationQueue();
    expect(lastStep().agentTrace).toMatchObject({issue:"svg_element",noCharge:true});
    answerWith(["repair_svg",{edits:[{before:"<script>bad()</script>",after:'<use href="https://example.invalid/file"/>'}]}]);
    await advanceAnimationQueue();
    expect(lastStep().agentTrace).toMatchObject({issue:"svg_resource",noCharge:true});
    expect(run.tokenUsage.svgRecovery.draft.content).not.toContain("<script>");
    answerWith(["repair_svg",{edits:[{before:'<use href="https://example.invalid/file"/>',after:""}]}]);
    await advanceAnimationQueue();
    expect(lastStep().agentTrace).toMatchObject({issue:"svg_missing",next:"svg_simple"});
    expect(files.get("animation.svg")).toBe(start);
    expect(reserve).not.toHaveBeenCalled();
    answerWith(["write_svg",{content:good}]);
    await advanceAnimationQueue();
    expect(run.status).toBe("completed");
    expect(files.get("animation.svg")).toBe(good);
  });

  it("keeps a successful read and a normal write separate from a failed attempt",async()=>{
    const files=await svgWorker();
    answerWith(["read_svg",{}]);
    await advanceAnimationQueue();
    answerWith(["write_svg",{content:good}]);
    await advanceAnimationQueue();
    expect(run.status).toBe("completed");
    expect(lastStep()).toMatchObject({saved:true,agentTrace:{strategy:"svg_draw",retry:0}});
    expect(files.get("animation.svg")).toBe(good);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("still waits for an explicit question, without a repair loop",async()=>{
    await svgWorker();
    answerWith(["ask_user_question",{question:"Which direction?"}]);
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"waiting_input",tokenUsage:{svgRecovery:null}});
    expect(provider).toHaveBeenCalledOnce();
  });

  it("does not keep paying for repeated partial edits without a completion tool",async()=>{
    const files=await svgWorker();
    files.set("animation.svg",good);
    for (let i=0;i<=STALL_THRESHOLD;i++) {
      answerWith(["edit_file",{before:'to="'+(40+i)+'"',after:'to="'+(41+i)+'"'}]);
      await advanceAnimationQueue();
    }
    expect(run.status).toBe("completed");
    expect(files.get("animation.svg")).toContain('to="'+(41+STALL_THRESHOLD)+'"');
  });

  it("holds a valid repair across insufficient credits and settles it without repeating either model request",async()=>{
    const files=await svgWorker();
    answerWith(["write_svg",{content:invalid}]);
    await advanceAnimationQueue();
    reserve.mockRejectedValueOnce(Object.assign(new Error("Insufficient"),{code:"INSUFFICIENT_CREDITS"}));
    answerWith(["repair_svg",fix]);
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"paused",errorCode:"INSUFFICIENT_CREDITS",tokenUsage:{pendingSettlement:{cost:2}}});
    expect(files.get("animation.svg")).toBe(start);
    expect(db.creditTransaction.create).not.toHaveBeenCalled();
    await act("settle");
    expect(run).toMatchObject({status:"completed",tokenUsage:{svgRecovery:null}});
    expect(files.get("animation.svg")).toBe(good);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(db.creditTransaction.create).toHaveBeenCalledOnce();
  });
});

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
  run.transcript.push({role:"user",content:"obsolete script notes"});
  const chapter=index=>({index,moves:[{target:"#actor1",start:0,duration:1,to:{x:24*index}}]});
  answerWith(["write_film",{html:drawing(1).html,css:"",chapters:[chapter(1)]}]);
  await advanceAnimationQueue();
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace.strategy).toBe("shared");
  const prompt=JSON.stringify(provider.mock.calls[0][0].messages);
  for (const title of ["Shot 1","Shot 2","Shot 3"]) expect(prompt).toContain(title);
  expect(prompt).not.toContain("obsolete script notes");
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

it("keeps the approved task through five unproductive responses, then saves a stand-in and carries on",async()=>{
  const files=await visualWorker();
  provider.mockResolvedValueOnce(response);
  await advanceAnimationQueue();
  expect(run.status).toBe("running");
  for (const call of [["report_error",{error:"Can't fit everything"}],["ask_user_question",{question:"Please fix timing"}],["report_error",{error:"Still too much"}]]) {
    answerWith(call);
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:0,background:true}});
  }
  expect(files.has("scenes/2.json")).toBe(false);
  // The last request asks for the plainest drawing, not the same thing again.
  answerWith(["ask_user_question",{question:"Shorten it?"}]);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
  expect(provider.mock.calls.at(-1)[0].messages[0].content).toContain("This is the last attempt");
  // The shot gets a card with its approved words. Nothing is charged for it.
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:0,background:true,visualRecovery:null,stepAttempts:0}});
  const standIn=JSON.parse(files.get("scenes/2.json"));
  expect(standIn).toMatchObject({visualFallback:true,needsVisualReview:true});
  expect(standIn.html).toContain("Shot 2");
  expect(db.animationRun.update.mock.calls.at(-1)[0].data.transcript?.length ?? 0).toBeGreaterThanOrEqual(0);
  answerWith(["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(JSON.parse(files.get("scenes/3.json")).visualFallback).toBeUndefined();
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("squeezes a small overrun on the first attempt and leaves a large one for the focused retry",async()=>{
  const files=await visualWorker();
  answerWith(["write_scene",{...drawing(2),tracks:[{...drawing(2).tracks[0],duration:1.2}]}]);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  expect(JSON.parse(files.get("scenes/2.json")).tracks[0].duration).toBe(1);
  expect(run.tokenUsage.visualRecovery).toBeNull();
  answerWith(["write_scene",{...drawing(3),tracks:[{...drawing(3).tracks[0],duration:2}]}]);
  await advanceAnimationQueue();
  expect(files.has("scenes/3.json")).toBe(false);
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:3,turns:1});
  answerWith(["write_scene",{...drawing(3),tracks:[{...drawing(3).tracks[0],duration:2}]}]);
  await advanceAnimationQueue();
  expect(JSON.parse(files.get("scenes/3.json")).tracks[0].duration).toBe(1);
});

it("redraws from scratch twice once stand-ins would pass a quarter of the film, then keeps the best picture and goes on",async()=>{
  const files=await visualWorker();
  files.set("scenes/1.json",JSON.stringify({...drawing(1),visualFallback:true}));
  const fail=async()=>{
    for (let i=0;i<STALL_THRESHOLD;i++) {
      answerWith(["report_error",{error:"No"}]);
      await advanceAnimationQueue();
    }
  };
  await fail();
  expect(JSON.parse(files.get("scenes/2.json")).visualFallback).toBe(true);
  expect(run.status).toBe("running");
  for (const round of [1,2]) {
    await fail();
    // Too many stand-ins already. The shot gets a fresh set of attempts
    // instead, and the film is never handed back to the author.
    expect(files.has("scenes/3.json")).toBe(false);
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,stepAttempts:0,autoResume:{count:round,code:"ANIMATION_NO_PROGRESS"}}});
    expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
    await advanceAnimationQueue();
    expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD*(round+1));
    run.tokenUsage.retryAt=0;
  }
  await fail();
  // The film is finished with the best picture kept for the last shot.
  expect(JSON.parse(files.get("scenes/3.json")).visualFallback).toBe(true);
  expect(run).toMatchObject({status:"completed",errorCode:null});
});

it("saves a good drawing after an automatic restart and clears the restart count",async()=>{
  const files=await visualWorker();
  files.set("scenes/1.json",JSON.stringify({...drawing(1),visualFallback:true}));
  const fail=async()=>{
    for (let i=0;i<STALL_THRESHOLD;i++) {
      answerWith(["report_error",{error:"No"}]);
      await advanceAnimationQueue();
    }
  };
  await fail();
  await fail();
  expect(run.tokenUsage.autoResume).toMatchObject({count:1});
  run.tokenUsage.retryAt=0;
  answerWith(["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(files.has("scenes/3.json")).toBe(true);
  expect(JSON.parse(files.get("scenes/3.json")).visualFallback).toBeUndefined();
  expect(run.tokenUsage.autoResume).toBeUndefined();
  expect(run.tokenUsage).toMatchObject({stepAttempts:0,visualRecovery:null});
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

async function styledWorker() {
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  const styleTemplate=styleRequest("compare-fold").template;
  // Simulate an existing project created before the preview/film split.
  styleTemplate.renderer={family:"board",version:1};
  files.delete("timeline.json");
  files.set("spec.json",JSON.stringify(filmSpec({...plan,styleTemplate,
    scenes:plan.scenes.map((shot,i)=>({...shot,composition:["timeline","character","process"][i],
      imagePlan:{subject:"物件"+(i+1)},animation:"把物件移向左边"}))})));
  return files;
}
function original(index,radius) {
  const art=drawing(index);
  art.html=art.html.replace("<g ",`<g data-subject="物件${index}" `).replace('r="20"','r="'+radius+'"');
  return art;
}

it("isolates a duplicate, resumes with new action and never offers the old sample on the worker",async()=>{
  const files=await styledWorker();
  const prior=files.get("scenes/1.json"),spec=files.get("spec.json");
  answerWith(["write_scene",original(2,20)],["write_scene",original(3,30)]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:2,turns:1,quality:{candidate:{index:2}}});
  expect(files.has("scenes/3.json")).toBe(false);
  expect(publicUsage(run.tokenUsage)).toMatchObject({repairingShot:2});
  expect(JSON.stringify(publicUsage(run.tokenUsage))).not.toContain("<circle");
  const first=provider.mock.calls[0][0];
  expect(first.tools.find(t=>t.function.name==="write_scene").function.parameters.properties.design).toBeUndefined();
  expect(first.messages[0].content).not.toContain("cast-kit");
  expect(first.messages[0].content).toContain("data-subject");
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["write_scene",original(2,16)]);
  await advanceAnimationQueue();
  expect(provider.mock.calls[1][0].messages[0].content).toContain("Write only shot 2");
  expect(run.tokenUsage.visualRecovery).toBeNull();
  answerWith(["write_scene",original(3,12)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(files.get("scenes/1.json")).toBe(prior);
  expect(files.get("spec.json")).toBe(spec);
  expect(files.get("scenes/2.json")).not.toContain("needsVisualReview");
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("samples a missing subject annotation without forcing another paid drawing",async()=>{
  const files=await styledWorker();
  const valid=original(2,32);
  valid.html=valid.html.replace(' data-subject="物件2"',"");
  answerWith(["write_scene",valid],["write_scene",original(3,25)]);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  expect(run.status).toBe("completed");
  expect(JSON.parse(files.get("scenes/2.json"))).toMatchObject({html:valid.html,needsVisualReview:true});
  expect(reviewSamples(session,files,1)[0].index).toBe(2);
  expect(run.tokenUsage.visualRecovery).toBeNull();
});

it("preserves the batch prefix and repairs a label that claims to be the animated subject",async()=>{
  const files=await styledWorker();
  const misleading=original(3,19);
  misleading.html=misleading.html.replace(' data-subject="物件3"',"")
    .replace("</svg>",'<text data-subject="物件3">物件3</text></svg>');
  answerWith(["write_scene",original(2,14)],["write_scene",misleading]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:3,turns:1,quality:{candidate:{index:3}}});
  expect(files.has("scenes/3.json")).toBe(false);
  const saved=files.get("scenes/2.json");
  expect(saved).toContain('物件2');
  answerWith(["write_scene",original(3,19)]);
  await advanceAnimationQueue();
  expect(provider.mock.calls[1][0].messages[0].content).toContain("Write only shot 3");
  expect(files.get("scenes/2.json")).toBe(saved);
  expect(run.status).toBe("completed");
});

it("accepts a reworded subject mark on the moving illustration and samples it instead of redrawing",async()=>{
  const files=await styledWorker();
  const reworded=original(2,17);
  reworded.html=reworded.html.replace("物件2","旧标注");
  const shortened=original(3,26);
  shortened.html=shortened.html.replace('data-subject="物件3"','data-subject=" 物件 "');
  answerWith(["write_scene",reworded],["write_scene",shortened]);
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  expect(run.status).toBe("completed");
  expect(JSON.parse(files.get("scenes/2.json"))).toMatchObject({html:reworded.html,needsVisualReview:true});
  // A shortened copy of the planned subject is the same subject.
  expect(files.get("scenes/3.json")).not.toContain("needsVisualReview");
  expect(run.tokenUsage.visualRecovery).toBeNull();
});

it("rescues a distinct drawing ahead of later duplicates on the last attempt",async()=>{
  const files=await styledWorker();
  const unstaged=original(2,17);
  unstaged.html=unstaged.html.replace(' data-subject="物件2"',"").replace("</svg>",'<text data-subject="物件2">物件2</text></svg>');
  const answers=[unstaged,...Array(STALL_THRESHOLD-1).fill(original(2,20))];
  for (const art of answers) {
    answerWith(["write_scene",art]);
    await advanceAnimationQueue();
  }
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
  expect(JSON.parse(files.get("scenes/2.json"))).toMatchObject({html:unstaged.html,needsVisualReview:true});
  expect(run.tokenUsage.visualRecovery).toBeNull();
  expect(reserve).not.toHaveBeenCalled();
});

it("changes approach on every retry and shows a rejected copy what it matched",async()=>{
  const files=await styledWorker();
  for (let i=0;i<STALL_THRESHOLD-1;i++) {
    answerWith(["write_scene",original(2,20)]);
    await advanceAnimationQueue();
  }
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:2,turns:STALL_THRESHOLD-1,quality:{duplicateOf:1,repeated:true}});
  answerWith(["write_scene",original(2,9)]);
  await advanceAnimationQueue();
  expect(JSON.parse(files.get("scenes/2.json")).visualFallback).toBeUndefined();
  const requests=provider.mock.calls.map(([request])=>request);
  const system=requests.map(request=>request.messages[0].content);
  const strategies=db.videoOperation.update.mock.calls.map(([{data}])=>data.agentTrace?.strategy).filter(Boolean);
  expect(strategies).toEqual(["batch","focus","fresh","restage","minimal"]);
  // Every request after the first differs from the one before it.
  expect(new Set(system).size).toBe(STALL_THRESHOLD);
  for (const text of system.slice(1)) {
    expect(text).toContain("repeated the shapes and positions of shot 1");
    expect(text).not.toContain("reuse the cast");
  }
  expect(system[1]).not.toContain("Draw afresh");
  expect(system[2]).toContain("Draw afresh");
  expect(system[2]).not.toContain("Change the staging");
  expect(system[3]).toContain("Change the staging");
  expect(system[4]).toContain("This is the last attempt");
  // Look-ups are off on a retry, so the matched shot arrives with the reason.
  const evidence=requests[1].messages.find(m=>typeof m.content==="string" && m.content.startsWith("Validation data only."));
  expect(JSON.parse(evidence.content.slice("Validation data only. ".length))).toMatchObject({
    problem:expect.stringContaining("duplicates scene 1"),copiedShot:{index:1,html:expect.stringContaining("<circle")}});
  expect(requests[1].tools.map(t=>t.function.name)).not.toContain("read_scene");
});

it("offers a drawing that only lacks motion for repair before asking for a redraw",async()=>{
  const files=await styledWorker();
  const still=original(2,15);
  still.tracks=[{...still.tracks[0],from:{opacity:0},to:{opacity:1}}];
  answerWith(["write_scene",still]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:2,turns:1,draft:{index:2},quality:{candidate:{index:2}}});
  answerWith(["repair_scene",{index:2,tracks:original(2,15).tracks}]);
  await advanceAnimationQueue();
  const request=provider.mock.calls[1][0];
  expect(request.tools.map(t=>t.function.name)).toContain("repair_scene");
  expect(request.messages[0].content).toContain("Prefer repair_scene to correct only what the validation issue names");
  expect(JSON.parse(files.get("scenes/2.json"))).toMatchObject({html:still.html,tracks:original(2,15).tracks});
  expect(run.tokenUsage.visualRecovery).toBeNull();
});

it("retains checked pixels on the last unsuccessful attempt without accepting unsafe markup",async()=>{
  const files=await styledWorker();
  answerWith(["write_scene",original(2,20)]);
  await advanceAnimationQueue();
  answerWith(["write_scene",{...original(2,13),html:'<script>unsafe()</script>'}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery.turns).toBe(2);
  // An answer that breaks off for another reason is one more failed attempt.
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"unknown",message:{content:"cut"}}]});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,visualRecovery:{turns:3}}});
  for (let i=3;i<STALL_THRESHOLD-1;i++) {
    answerWith(["write_scene",{...original(2,13),html:'<script>unsafe()</script>'}]);
    await advanceAnimationQueue();
  }
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{content:"incomplete"}}]});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{background:true,visualRecovery:null,stepAttempts:0}});
  const safe=JSON.parse(files.get("scenes/2.json"));
  expect(safe.needsVisualReview).toBe(true);
  expect(safe.html).toBe(original(2,20).html);
  expect(reviewSamples(session,files,1)[0].index).toBe(2);
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["write_scene",original(3,8)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("uses the approved narration before repeating a drawing and samples it ahead of an unmarked shot",async()=>{
  const files=await styledWorker();
  const spec=JSON.parse(files.get("spec.json"));
  spec.scenes[1].scriptText="周末的相册里，少了一次旅行。";
  files.set("spec.json",JSON.stringify(spec));
  files.set("scenes/1.json",JSON.stringify({...drawing(1),needsVisualReview:true}));
  for (let i=0;i<STALL_THRESHOLD;i++) {
    answerWith(["write_scene",original(2,20)]);
    await advanceAnimationQueue();
  }
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
  const saved=JSON.parse(files.get("scenes/2.json"));
  expect(saved).toMatchObject({needsVisualReview:true,visualFallback:true});
  expect(saved.html).toContain("周末的相册里");
  expect(saved.html).not.toContain("<circle");
  expect(reviewSamples(session,files,1)[0].index).toBe(2);
  expect(run.tokenUsage.visualRecovery).toBeNull();
  expect(reserve).not.toHaveBeenCalled();
});

it("does not loop or insert gallery art if every response sends an obsolete design",async()=>{
  const files=await styledWorker();
  const spec=files.get("spec.json");
  for (let i=0;i<STALL_THRESHOLD;i++) {
    answerWith(["write_scene",{index:2,design:{heading:"stale",items:[{label:"sample"}]}}]);
    await advanceAnimationQueue();
  }
  expect(run.tokenUsage).toMatchObject({background:true,visualRecovery:null,stepAttempts:0});
  expect(files.get("spec.json")).toBe(spec);
  const saved=JSON.parse(files.get("scenes/2.json"));
  expect(saved.needsVisualReview).toBe(true);
  expect(saved.html).not.toMatch(/stale|sample|M96 45h16|cast-kit/);
  expect(saved.html).toContain("Shot 2");
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["write_scene",original(3,19)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD+1);
});

it("repairs a rejected draft once, then redraws on a clean canvas without pausing or charging for failed checks",async()=>{
  const files=await visualWorker();
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  answerWith(["repair_scene",{index:2,tracks:[{...drawing(2).tracks[0],target:"#missing"}]}]);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,visualRecovery:{index:2,turns:2}}});
  expect(files.has("scenes/2.json")).toBe(false);
  expect(reserve).not.toHaveBeenCalled();
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  // The second request patched the draft. The third no longer sees it.
  const [,second,third]=provider.mock.calls.map(([request])=>request);
  expect(second.tools.map(t=>t.function.name)).toContain("repair_scene");
  expect(third.tools.map(t=>t.function.name)).not.toContain("repair_scene");
  expect(third.messages[0].content).toContain("Draw afresh");
  expect(JSON.stringify(third.messages)).not.toContain('"draft":{');
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(3);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("ends repeated reads at five calls with a stand-in and moves on to the next shot",async()=>{
  const files=await visualWorker();
  for (let i=0;i<STALL_THRESHOLD;i++) {
    answerWith(["read_scene",{index:1}]);
    await advanceAnimationQueue();
  }
  expect(provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
  expect(run).toMatchObject({status:"running",errorCode:null,eventSequence:STALL_THRESHOLD,
    tokenUsage:{background:true,stepAttempts:0,visualRecovery:null}});
  expect(JSON.parse(files.get("scenes/2.json")).visualFallback).toBe(true);
  // Only the first, useful read was charged.
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  answerWith(["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({source:"worker",targets:[3]});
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

it("gives a throttled provider three quick reconnections, then keeps trying by itself with a fresh budget",async()=>{
  vi.useFakeTimers();
  backgroundRun();
  provider.mockRejectedValue(Object.assign(new Error(),{status:429}));
  for (const [index,delay] of [5000,15000,30000].entries()) {
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({retryAttempts:index+1,retryAt:Date.now()+delay});
    expect(run.status).toBe("running");
    await vi.advanceTimersByTimeAsync(delay);
  }
  await advanceAnimationQueue();
  // Lost requests never count as rejected answers. The round is over, so
  // the next one is scheduled. Nobody has to press Resume.
  expect(run).toMatchObject({status:"running",lockedUntil:null,errorCode:null,
    tokenUsage:{background:true,stepAttempts:0,lostAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  await advanceAnimationQueue();
  await stepAnimationSession("owner",cursor);
  expect(provider).toHaveBeenCalledTimes(LOST_LIMIT+1);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now()+1);
  provider.mockReset();
  provider.mockResolvedValueOnce(response);
  await advanceAnimationQueue();
  const saved=db.animationRun.update.mock.calls[0][0].data;
  expect(saved.tokenUsage).not.toHaveProperty("retryAttempts");
  expect(saved.tokenUsage).not.toHaveProperty("retryAt");
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

async function loseDrawing(delay) {
  provider.mockRejectedValueOnce(new TypeError("connection reset"));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",lockedUntil:null,tokenUsage:{retryAt:Date.now()+delay}});
  await vi.advanceTimersByTimeAsync(delay);
}

const gatewayFailure=(status=524)=>Object.assign(new Error("upstream response"),{status});
function respondWith(name,args,slow=false) {
  provider.mockResolvedValueOnce((async function*(){
    if (slow) await vi.advanceTimersByTimeAsync(130000);
    yield {type:"response.created",response:{status:"in_progress"}};
    if (slow) await vi.advanceTimersByTimeAsync(256000);
    yield {type:"response.completed",response:{status:"completed",usage:{input_tokens:1000,output_tokens:200},
      output:[{type:"function_call",name,call_id:"call-"+name,arguments:JSON.stringify(args)}]}};
  })());
}

async function readBeforeDrawing() {
  vi.useFakeTimers();
  const files=await visualWorker(2000,0,{animationApiFormat:"responses",animationStreaming:true});
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  run.tokenUsage.boardApproved=true;
  run.transcript.push({role:"user",content:"old writing conversation".repeat(400)},
    {role:"assistant",tool_calls:[{id:"old",function:{name:"read_scene",arguments:'{"index":1}'}}]},
    {role:"tool",tool_call_id:"old",content:"old lookup"});
  const plan=JSON.parse(files.get("timeline.json"));
  Object.assign(plan,{style:"Cut paper",title:"Bridge"});
  Object.assign(plan.scenes[0],{description:"distant courtyard",handoff:"lowered gate"});
  Object.assign(plan.scenes[1],{description:"winch and cable",layout:"left foreground",animation:"wind up the cable",
    narration:"吊桥升起",voiceDuration:1,voiceTiming:{marks:[[0,1]]},handoff:"gate at the top",acceptance:["visible counterweight"]});
  plan.scenes[2].description="boats entering";
  files.set("timeline.json",JSON.stringify(plan));
  const prior=drawing(1);
  prior.html=prior.html.replace("</svg>",'<path d="M0 0'+" L10 20 L25 5".repeat(1400)+'"/></svg>');
  files.set("scenes/1.json",JSON.stringify({...prior,css:".source-detail{fill:#123456}".repeat(250)}));
  respondWith("read_scene",{index:1});
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery).toMatchObject({context:true,index:2,turns:1});
  return files;
}
const drawingTraces=()=>db.videoOperation.create.mock.calls.map(([{data}])=>data.agentTrace);
const failureTrace=()=>db.videoOperation.updateMany.mock.calls.findLast(([{data}])=>data.agentTrace?.failure)?.[0].data.agentTrace.failure;

describe("the outgoing frame of an unfinished HTML film",()=>{
  const jpeg=Buffer.from([255,216,255,224,0,4,23,42,255,217]).toString("base64");
  const imageUrl="data:image/jpeg;base64,"+jpeg;
  const frames=(image=jpeg)=>Response.json({frames:[image]});
  let renderer,realRender;
  beforeEach(async()=>{
    doubles.vision=true;
    vi.stubEnv("ANIMATION_RENDER_URL","https://renderer.invalid");
    vi.stubEnv("ANIMATION_RENDER_KEY","fixture-".repeat(4));
    renderer=vi.fn(async()=>frames());
    vi.stubGlobal("fetch",renderer);
    realRender=await vi.importActual("../../src/lib/domain/studio/animation-render.js");
    doubles.handoff.mockImplementation(realRender.renderHandoffFrame);
  });
  afterEach(()=>{
    doubles.handoff.mockReset();
    vi.unstubAllGlobals();
  });

  it("uses one low-detail still in Responses, never in a read result, 524 recovery, transcript or receipt",async()=>{
    const files=await readBeforeDrawing();
    const [request]=provider.mock.calls[0];
    expect(request.input.at(-1).content).toMatchObject([
      {type:"input_text",text:expect.stringContaining("saved shot 1")},
      {type:"input_image",image_url:imageUrl,detail:"low"},
    ]);
    expect(JSON.stringify(request)).not.toMatch(/source-detail|old writing conversation/);
    expect(drawingTraces()[0]).toMatchObject({handoffFrame:true,strategy:"draw"});
    expect(renderer).toHaveBeenCalledOnce();
    const [url,options]=renderer.mock.calls[0];
    expect(url.pathname).toBe("/frames");
    expect(JSON.parse(options.body)).toMatchObject({times:[47/24],width:1280,height:720,audio:[],tracks:[]});
    expect(options.body).toContain("source-detail");
    expect(options.body).not.toMatch(/saved1|吊桥升起|old writing conversation/);
    // A still must never make an unfinished project eligible for review or export.
    await expect(realRender.renderProject("owner",session,files,[.5])).rejects.toMatchObject({code:"ANIMATION_INVALID_FILE"});
    await expect(realRender.renderProject("owner",session,files,null)).rejects.toMatchObject({code:"ANIMATION_INVALID_FILE"});
    provider.mockRejectedValueOnce(gatewayFailure());
    await advanceAnimationQueue();
    await vi.advanceTimersByTimeAsync(5000);
    respondWith("write_scene",drawing(2));
    await advanceAnimationQueue();
    expect(drawingTraces().map(t=>t.strategy)).toEqual(["draw","focus","rebuild"]);
    expect(renderer).toHaveBeenCalledOnce();
    expect(JSON.stringify(provider.mock.calls[1][0])).toContain("source-detail");
    expect(JSON.stringify(provider.mock.calls[2][0])).not.toContain("source-detail");
    expect(JSON.stringify(provider.mock.calls.slice(1))).not.toContain(imageUrl);
    expect(JSON.stringify([run,db.animationRun.update.mock.calls,db.videoOperation.create.mock.calls,db.animationCharge.create.mock.calls])).not.toContain(jpeg);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(2);
  });

  it("uses one frame for a whole batch without including captions, music or other shots",async()=>{
    const files=await visualWorker(16000);
    const plan=JSON.parse(files.get("timeline.json"));
    Object.assign(plan,{captions:"bottom",visualDirection:{colors:{background:"#dbf1ff"}}});
    Object.assign(plan.scenes[0],{duration:2.017,narration:"PRIVATE-CAPTION"});
    plan.scenes[1].duration=.983;
    files.set("timeline.json",JSON.stringify(plan));
    const original=files.get("scenes/1.json");
    answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
    await advanceAnimationQueue();
    expect(run.status).toBe("completed");
    expect(renderer).toHaveBeenCalledOnce();
    const body=JSON.parse(renderer.mock.calls[0][1].body);
    expect(body.times).toEqual([2]);
    expect(body.preview).toContain("#dbf1ff");
    expect(body.preview).not.toMatch(/PRIVATE-CAPTION|actor2|actor3/);
    expect(provider).toHaveBeenCalledOnce();
    const request=provider.mock.calls[0][0];
    expect(request.messages.at(-1).content[1]).toEqual({type:"image_url",image_url:{url:imageUrl,detail:"low"}});
    expect(JSON.stringify(request.messages)).toContain("previousEndTracks");
    expect(files.get("scenes/1.json")).toBe(original);
    expect(db.creditTransaction.create).toHaveBeenCalledOnce();
    expect(doubles.render).not.toHaveBeenCalled();
  });

  it("shows only the immediate predecessor with its inherited backdrop, exactly as in the finished player",async()=>{
    const files=await visualWorker();
    const first=drawing(1);
    first.html=first.html.replace("<g ",`<defs><symbol id="cast-stage" viewBox="0 0 100 100">
      <path fill="#cf932a" d="M0 0H100V100H0Z"/></symbol></defs>
      <use href="#cast-stage"/><text>Earlier title</text><g `);
    files.set("scenes/1.json",JSON.stringify(first));
    files.set("scenes/2.json",JSON.stringify(drawing(2)));
    run.tokenUsage.revised=[2];
    answerWith(["write_scene",drawing(3)]);
    await advanceAnimationQueue();
    expect(run.status).toBe("completed");
    expect(renderer).toHaveBeenCalledOnce();
    const {times,preview}=JSON.parse(renderer.mock.calls[0][1].body);
    expect(times).toEqual([71/24]);
    expect(preview).toContain("#cf932a");
    expect(preview).toContain("actor2");
    expect(preview).not.toMatch(/Earlier title|actor1|actor3/);
    expect(files.get("scenes/2.json")).toBe(JSON.stringify(drawing(2)));
    await realRender.renderProject("owner",session,files,times);
    expect(JSON.parse(renderer.mock.calls[1][1].body).preview).toBe(preview);
  });

  it.each(["busy","timeout","truncated","oversize"])("keeps the text and pose data on a %s renderer response",async problem=>{
    const deadline=vi.spyOn(AbortSignal,"timeout");
    await visualWorker();
    if (problem==="busy") renderer.mockResolvedValueOnce(new Response(null,{status:503}));
    if (problem==="timeout") renderer.mockRejectedValueOnce(new DOMException("Timeout","TimeoutError"));
    if (problem==="truncated") renderer.mockResolvedValueOnce(frames("/9j/AAAA"));
    if (problem==="oversize") renderer.mockResolvedValueOnce(frames("/9j/"+"a".repeat(160000)+"/9k="));
    answerWith(["write_scene",drawing(2)]);
    await advanceAnimationQueue();
    expect(deadline).toHaveBeenCalledWith(3000);
    expect(renderer).toHaveBeenCalledOnce();
    expect(provider).toHaveBeenCalledOnce();
    const body=JSON.stringify(provider.mock.calls[0][0]);
    expect(body).toContain("previousEndTracks");
    expect(body).not.toMatch(/image_url|Last visible frame/);
    expect(run.tokenUsage).toMatchObject({revised:[2],lostAttempts:0,stepAttempts:0});
    expect(drawingTraces()[0]).toMatchObject({handoffFrame:false});
  });

  it.each(["text only","first shot","style change","replay","upload","stand-in","invalid drawing"])("skips rendering for %s",async reason=>{
    const files=await visualWorker(2000,0,{animationSupportsVision:reason!=="text only"});
    const plan=JSON.parse(files.get("timeline.json"));
    if (reason==="first shot") {
      files.delete("scenes/1.json");
      run.tokenUsage.onlyScene=[1,2,3];
    }
    if (reason==="style change") plan.scenes[1].styleTemplate=null;
    if (reason==="replay") plan.scenes[0].replay={images:[]};
    if (reason==="upload") plan.scenes[0].imageId="private";
    if (reason==="stand-in") files.set("scenes/1.json",JSON.stringify({...drawing(1),visualFallback:true}));
    if (reason==="invalid drawing") files.set("scenes/1.json",JSON.stringify({...drawing(1),tracks:[]}));
    files.set("timeline.json",JSON.stringify(plan));
    answerWith(["write_scene",drawing(reason==="first shot"?1:2)]);
    await advanceAnimationQueue();
    expect(renderer).not.toHaveBeenCalled();
    expect(provider).toHaveBeenCalledOnce();
    expect(JSON.stringify(provider.mock.calls[0][0])).not.toContain("image_url");
  });

  it.each([429,400])("drops the optional image on a retry or automatic resume after HTTP %i",async status=>{
    vi.useFakeTimers();
    const files=await visualWorker();
    provider.mockRejectedValueOnce(gatewayFailure(status));
    await advanceAnimationQueue();
    expect(JSON.stringify(provider.mock.calls[0][0])).toContain(imageUrl);
    expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
    await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
    answerWith(["write_scene",drawing(2)]);
    await advanceAnimationQueue();
    expect(renderer).toHaveBeenCalledOnce();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(provider.mock.calls[1][0])).not.toContain(imageUrl);
    expect(files.has("scenes/2.json")).toBe(true);
    expect(db.animationCharge.create).toHaveBeenCalledOnce();
  });

  it.each(["pause","cancel"])("rechecks the lease after %s during the render",async action=>{
    await visualWorker();
    renderer.mockImplementationOnce(async()=>{
      await controlAnimation("owner",{...cursor,revision:run.updatedAt.getTime()},action);
      db.animationRun.findFirst=async()=>null;
      return frames();
    });
    await advanceAnimationQueue();
    expect(run.status).toBe(action==="pause"?"paused":"cancelled");
    expect(provider).not.toHaveBeenCalled();
    expect(db.videoOperation.create).not.toHaveBeenCalled();
    expect(db.animationCharge.create).not.toHaveBeenCalled();
  });
});

it("builds a drawing from the approved shot only, replays just its lookup, then discards that lookup",async()=>{
  const files=await readBeforeDrawing();
  const [request,,path]=provider.mock.calls[0];
  expect(path).toBe("/responses");
  expect(request.stream).toBe(true);
  expect(request.tools.map(t=>t.name)).toContain("read_scene");
  for (const value of ["Cut paper","lowered gate","winch and cable","left foreground","wind up the cable","visible counterweight",
    "吊桥升起","gate at the top","sentenceEnds","previousEndTracks","#123456"]) expect(JSON.stringify(request)).toContain(value);
  expect(JSON.stringify(request)).not.toMatch(/old writing conversation|old lookup|distant courtyard|boats entering|source-detail/);
  respondWith("write_scene",drawing(2));
  await advanceAnimationQueue();
  const focus=provider.mock.calls[1][0];
  expect(focus.input.filter(item=>item.type)).toMatchObject([
    {type:"function_call",name:"read_scene",call_id:"call-read_scene"},
    {type:"function_call_output",call_id:"call-read_scene",output:expect.stringContaining("source-detail")}]);
  expect(JSON.stringify(focus)).not.toMatch(/old writing conversation|old lookup|boats entering/);
  expect(files.has("scenes/2.json")).toBe(true);
  respondWith("write_scene",drawing(3));
  await advanceAnimationQueue();
  const next=JSON.stringify(provider.mock.calls[2][0]);
  expect(next).toContain("gate at the top");
  expect(next).toContain("boats entering");
  expect(next).not.toMatch(/source-detail|old writing conversation|winch and cable/);
  expect(drawingTraces().map(t=>t.strategy)).toEqual(["draw","focus","draw"]);
  expect(run.status).toBe("completed");
});

it("isolates the first HTTP 524 after a read, saves a 386s stream, and resets the next shot without extra charges",async()=>{
  const files=await readBeforeDrawing();
  const before=new Map(files);
  provider.mockRejectedValueOnce(gatewayFailure());
  await advanceAnimationQueue();
  expect(failureTrace()).toMatchObject({status:524,streamed:true,aborted:false,streamOpened:false,receivedEvent:false});
  expect(run.tokenUsage).toMatchObject({stepAttempts:1,lostAttempts:1,retryAttempts:1,retryAt:Date.now()+5000});
  expect(files).toEqual(before);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  respondWith("write_scene",drawing(2),true);
  await advanceAnimationQueue();
  const rebuilt=provider.mock.calls[2][0];
  expect(rebuilt.tools.map(t=>t.name)).toEqual(["write_scene"]);
  expect(JSON.stringify(rebuilt).length).toBeLessThan(JSON.stringify(provider.mock.calls[1][0]).length);
  expect(JSON.stringify(rebuilt)).not.toMatch(/source-detail|old lookup|old writing conversation|function_call_output/);
  for (const value of ["lowered gate","wind up the cable","boats entering","previousEndTracks","sentenceEnds"]) expect(JSON.stringify(rebuilt)).toContain(value);
  expect(files.has("scenes/2.json")).toBe(true);
  for (const [key,value] of before) expect(files.get(key)).toBe(value);
  expect(run.tokenUsage).toMatchObject({stepAttempts:0,lostAttempts:0,visualRecovery:null});
  respondWith("write_scene",drawing(3));
  await advanceAnimationQueue();
  expect(drawingTraces().map(t=>[t.strategy,t.retry])).toEqual([["draw",0],["focus",0],["rebuild",1],["draw",0]]);
  expect(run.status).toBe("completed");
  expect(db.animationCharge.create.mock.calls.map(([{data}])=>data.idempotencyKey)).toEqual(["run:0","run:1","run:2"]);
  expect(speech).not.toHaveBeenCalled();
});

it("keeps five distinct drawing attempts after the early rebuild and resumes without resending the source",async()=>{
  const files=await readBeforeDrawing();
  for (const [i,delay] of [5000,15000,30000,60000].entries()) {
    provider.mockRejectedValueOnce(gatewayFailure());
    await advanceAnimationQueue();
    expect(run.tokenUsage).toMatchObject({stepAttempts:1,lostAttempts:i+1,retryAt:Date.now()+delay});
    await vi.advanceTimersByTimeAsync(delay);
  }
  provider.mockRejectedValueOnce(gatewayFailure());
  await advanceAnimationQueue();
  expect(drawingTraces().slice(1).map(t=>[t.strategy,t.retry])).toEqual([
    ["focus",0],["rebuild",1],["compact",2],["restage",3],["minimal",4]]);
  const attempts=provider.mock.calls.slice(1).map(([request])=>JSON.stringify(request));
  expect(new Set(attempts).size).toBe(5);
  expect(attempts.slice(1).join("")).not.toMatch(/source-detail|old writing conversation/);
  expect(attempts.slice(2).join("")).not.toMatch(/boats entering|distant courtyard/);
  expect(attempts[3]).toContain("another viewpoint");
  expect(attempts[4]).toContain("last attempt");
  expect(files.has("scenes/2.json")).toBe(false);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(run.tokenUsage.autoResume).toMatchObject({count:1,code:"ANIMATION_RETRIES_EXHAUSTED"});
  await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
  respondWith("write_scene",drawing(2));
  await advanceAnimationQueue();
  expect(JSON.stringify(provider.mock.calls.at(-1)[0])).not.toContain("source-detail");
  expect(files.has("scenes/2.json")).toBe(true);
  expect(run.tokenUsage.visualRecovery).toBeNull();
});

it("carries a rejected write into compact after a 524 without restoring the old source or charging for the rejection",async()=>{
  const files=await readBeforeDrawing();
  provider.mockRejectedValueOnce(gatewayFailure());
  await advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(5000);
  respondWith("write_scene",{...drawing(2),css:".rejected{fill:#334455}",tracks:[]});
  await advanceAnimationQueue();
  const problem=run.tokenUsage.visualRecovery.problem;
  expect(problem).toBeTruthy();
  expect(run.tokenUsage).toMatchObject({lostAttempts:1,stepAttempts:2});
  expect(files.has("scenes/2.json")).toBe(false);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  respondWith("write_scene",drawing(2));
  await advanceAnimationQueue();
  const compact=provider.mock.calls.at(-1)[0];
  expect(drawingTraces().at(-1)).toMatchObject({strategy:"compact",retry:2});
  expect(compact.input.some(item=>item.content.includes(problem))).toBe(true);
  expect(JSON.stringify(compact)).not.toMatch(/source-detail|\.rejected\{|old writing conversation/);
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("retires an expired restage lease without losing or duplicating the fifth drawing after a 524",async()=>{
  const files=await readBeforeDrawing();
  for (const delay of [5000,15000,30000]) {
    provider.mockRejectedValueOnce(gatewayFailure());
    await advanceAnimationQueue();
    await vi.advanceTimersByTimeAsync(delay);
  }
  run.lockedUntil=new Date(Date.now()-1);
  run.tokenUsage.leaseLane="visual";
  db.videoOperation.findFirst=vi.fn().mockResolvedValue({agentTrace:{strategy:"restage",targets:[2]}});
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({lostAttempts:4,retryAt:Date.now()+60000});
  expect(provider).toHaveBeenCalledTimes(4);
  await vi.advanceTimersByTimeAsync(60000);
  respondWith("write_scene",drawing(2));
  await advanceAnimationQueue();
  expect(drawingTraces().at(-1)).toMatchObject({strategy:"minimal",targets:[2],retry:4});
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("does not skip to rebuild when a 524 follows an ordinary rejected tool call without a read",async()=>{
  const files=await visualWorker();
  vi.useFakeTimers();
  answerWith(["write_scene",{index:9}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery.context).toBe(false);
  provider.mockRejectedValueOnce(gatewayFailure());
  await advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(5000);
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(drawingTraces().map(t=>t.strategy)).toEqual(["draw","focus","focus"]);
  expect(files.has("scenes/2.json")).toBe(true);
});

it.each(["429","late 524","ping only","126s reset"])("does not shortcut focus on %s",async scenario=>{
  const files=await readBeforeDrawing();
  if (scenario==="late 524" || scenario==="ping only") provider.mockResolvedValueOnce((async function*(){
    yield {type:"ping"};
    await vi.advanceTimersByTimeAsync(3000);
    if (scenario==="late 524") {
      yield {type:"response.created",response:{status:"in_progress"}};
      yield {type:"response.function_call_arguments.delta",delta:'{"index":2'};
    }
    throw gatewayFailure();
  })());
  else if (scenario==="126s reset") provider.mockImplementationOnce(async()=>{
    await vi.advanceTimersByTimeAsync(126000);
    throw new TypeError("connection reset");
  });
  else provider.mockRejectedValueOnce(gatewayFailure(429));
  await advanceAnimationQueue();
  expect(failureTrace()).toMatchObject({streamOpened:["ping only","late 524"].includes(scenario),receivedEvent:scenario==="late 524"});
  if (scenario==="late 524") expect(failureTrace().firstEventMs).toBe(3000);
  else expect(failureTrace()).not.toHaveProperty("firstEventMs");
  expect(run.tokenUsage).toMatchObject({retryAt:Date.now()+5000,lostAttempts:1});
  await vi.advanceTimersByTimeAsync(5000);
  respondWith("write_scene",drawing(2));
  await advanceAnimationQueue();
  expect(provider.mock.calls[2][0]).toEqual(provider.mock.calls[1][0]);
  expect(drawingTraces().at(-1)).toMatchObject({strategy:"focus",retry:1});
  expect(files.has("scenes/2.json")).toBe(true);
});

it.each(["pause","cancel"])("honors %s while a focus request returns HTTP 524",async action=>{
  await readBeforeDrawing();
  provider.mockImplementationOnce(async()=>{
    await controlAnimation("owner",{...cursor,steps:run.eventSequence,revision:run.updatedAt.getTime()},action);
    throw gatewayFailure();
  });
  await advanceAnimationQueue();
  await vi.advanceTimersByTimeAsync(60000);
  await advanceAnimationQueue();
  expect(run.status).toBe(action==="pause"?"paused":"cancelled");
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  expect(provider).toHaveBeenCalledTimes(2);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("rebuilds then narrows a lost last shot after reading a large scene, without another version or recording",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  Object.assign(run.tokenUsage,{nativeVoice:true,boardApproved:true,design:{subject:"pilot in green"}});
  const plan=JSON.parse(files.get("timeline.json"));
  plan.style="Cut paper night sky";
  plan.scenes[0].description="distant shot outside the window";
  Object.assign(plan.scenes[1],{handoff:"face the sunrise",description:"sunrise over the ridge"});
  Object.assign(plan.scenes[2],{narration:"降落。",voiceDuration:.96,voiceTiming:{marks:[[0,1]]}});
  files.set("timeline.json",JSON.stringify(plan));
  files.set("scenes/2.json",JSON.stringify({...drawing(2),css:".raw-previous-html{fill:#123456}".repeat(240)}));
  const before=new Map(files);
  answerWith(["read_scene",{index:2}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage.visualRecovery).toMatchObject({index:3,context:true});
  const history=structuredClone(run.transcript);
  for (const delay of [5000,15000,30000,60000]) await loseDrawing(delay);
  expect(run.transcript).toEqual(history);
  expect(run.eventSequence).toBe(1);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  answerWith(["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  const requests=provider.mock.calls.slice(1).map(([request])=>request);
  expect(requests).toHaveLength(5);
  expect(requests[0]).toEqual(requests[1]);
  expect(requests[1]).toEqual(requests[2]);
  expect(JSON.stringify(requests[2])).toContain("raw-previous-html");
  const [normal,rebuilt,compact]=requests.slice(2).map(r=>JSON.stringify(r.messages));
  expect(rebuilt.length).toBeLessThan(normal.length);
  expect(compact.length).toBeLessThan(rebuilt.length);
  expect(rebuilt).toContain("sunrise over the ridge");
  expect(compact).not.toContain("sunrise over the ridge");
  for (const request of requests.slice(3)) {
    const text=JSON.stringify(request.messages);
    expect(request.messages.every(m=>["system","user"].includes(m.role))).toBe(true);
    expect(text).not.toMatch(/raw-previous-html|distant shot outside|saved3/);
    for (const value of ["降落。","Cut paper night sky","pilot in green","face the sunrise","previousEndTracks","spokenSeconds","0.96","Write only shot 3"]) {
      expect(text).toContain(value);
    }
    expect(request.tools.map(t=>t.function.name).sort()).toEqual(["complete","write_scene"]);
  }
  const traces=db.videoOperation.create.mock.calls.slice(1).map(([{data}])=>data.agentTrace);
  expect(traces.map(t=>t.retry)).toEqual([0,1,2,3,4]);
  expect(traces.slice(-2)).toMatchObject([{strategy:"rebuild",targets:[3]},{strategy:"compact",targets:[3]}]);
  expect(run).toMatchObject({id:"run",version:1,status:"completed",eventSequence:2,tokenUsage:{lostAttempts:0,stepAttempts:0}});
  expect(run.tokenUsage).not.toHaveProperty("retryAt");
  for (const [path,content] of before) expect(files.get(path)).toBe(content);
  expect(files.has("scenes/3.json")).toBe(true);
  expect(speech).not.toHaveBeenCalled();
  expect(db.animationCharge.create.mock.calls.map(([{data}])=>data.idempotencyKey)).toEqual(["run:0","run:1"]);
});

it("uses one isolated shot for a lost batch, then restores normal direction and retry budget",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker(16000);
  for (const delay of [5000,15000,30000]) await loseDrawing(delay);
  answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  const trace=db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace;
  expect(trace).toMatchObject({strategy:"rebuild",targets:[2],retry:3});
  expect(provider.mock.calls[3][0].tools.map(t=>t.function.name)).toEqual(["write_scene"]);
  expect(files.has("scenes/2.json")).toBe(true);
  expect(files.has("scenes/3.json")).toBe(false);
  expect(run.tokenUsage).toMatchObject({lostAttempts:0,revised:[2]});
  answerWith(["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  expect(db.videoOperation.create.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({strategy:"draw",targets:[3],retry:0});
  expect(run.status).toBe("completed");
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("keeps new validation feedback after rebuilding without sending a rejected drawing or reading the previous shot again",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  answerWith(["read_scene",{index:1}]);
  await advanceAnimationQueue();
  for (const delay of [5000,15000,30000]) await loseDrawing(delay);
  answerWith(["write_scene",{...drawing(2),css:".rejected-drawing{fill:#cc2233}",tracks:[]}]);
  await advanceAnimationQueue();
  const problem=run.tokenUsage.visualRecovery.problem;
  expect(problem).toBeTruthy();
  expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace.next).toBe("compact");
  expect(run.tokenUsage.visualRecovery.draft.css).toContain("rejected-drawing");
  expect(files.has("scenes/2.json")).toBe(false);
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  const last=provider.mock.calls.at(-1)[0];
  expect(last.tools.map(t=>t.function.name)).toEqual(["write_scene"]);
  expect(last.messages.some(m=>m.content.includes(problem))).toBe(true);
  expect(JSON.stringify(last.messages)).not.toMatch(/rejected-drawing|read_scene|repair_scene|write_film/);
  expect(db.videoOperation.create.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({strategy:"compact",retry:4});
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it("counts mixed failures once and drops a stale large read when the step restarts by itself",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  files.set("scenes/1.json",JSON.stringify({...drawing(1),css:".large-read{fill:#123456}".repeat(250)}));
  answerWith(["read_scene",{index:1}]);
  await advanceAnimationQueue();
  for (const delay of [5000,15000,30000]) await loseDrawing(delay);
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  provider.mockRejectedValueOnce(new TypeError("connection reset"));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{lostAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(6); // one useful read, five attempts to draw
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(run.transcript)).toContain("large-read");
  await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now()+1);
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(JSON.stringify(provider.mock.calls.at(-1)[0].messages)).not.toContain("large-read");
  expect(files.has("scenes/2.json")).toBe(true);
  expect(run.tokenUsage).toMatchObject({lostAttempts:0,stepAttempts:0,visualRecovery:null});
});

it("switches a stalled shared stage to a single opening shot on the fourth request",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  plan.arrangement={mood:"calm",bpm:84,motif:1,climax:2};
  files.clear();
  files.set("spec.json",JSON.stringify(filmSpec(plan)));
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  for (const delay of [5000,15000,30000]) await loseDrawing(delay);
  answerWith(["write_scene",drawing(1)]);
  await advanceAnimationQueue();
  expect(provider.mock.calls[0][0].tools.map(t=>t.function.name)).toContain("write_film");
  const rebuilt=provider.mock.calls[3][0];
  expect(rebuilt.tools.map(t=>t.function.name)).toEqual(["write_scene"]);
  expect(rebuilt.messages.some(m=>m.role==="user" && m.content.includes("shot 1"))).toBe(true);
  expect(files.has("scenes/1.json")).toBe(true);
  expect(files.has("scenes/2.json")).toBe(false);
  expect(run).toMatchObject({status:"running",tokenUsage:{lostAttempts:0}});
});

it("schedules a new round after five lost drawing requests, without debiting or faking a shot",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker(16000);
  for (const delay of [5000,15000,30000,60000]) await loseDrawing(delay);
  provider.mockRejectedValueOnce(new TypeError("connection reset"));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",eventSequence:0,errorCode:null,
    tokenUsage:{lostAttempts:0,background:true,stepAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  await advanceAnimationQueue();
  await stepAnimationSession("owner",cursor);
  expect(provider).toHaveBeenCalledTimes(5);
  expect(files.has("scenes/2.json")).toBe(false);
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  expect(db.creditTransaction.create).not.toHaveBeenCalled();
});

it("lets a foreground drawing reach its compact fifth request without racing an early poll",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  Object.assign(run.tokenUsage,{background:false,lostAttempts:3,retryAttempts:3,stepAttempts:0});
  provider.mockRejectedValueOnce(new TypeError("connection reset"));
  await stepAnimationSession("owner",cursor);
  expect(run.tokenUsage).toMatchObject({background:false,lostAttempts:4,retryAt:Date.now()+60000});
  await stepAnimationSession("owner",cursor);
  expect(provider).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60000);
  answerWith(["write_scene",drawing(2)]);
  await stepAnimationSession("owner",cursor);
  expect(db.videoOperation.create.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({source:"page",strategy:"compact",targets:[2]});
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("does not give a frame review a fifth submission in one round even though it holds the visual lane",async()=>{
  vi.useFakeTimers();
  doubles.vision=true;
  const files=await visualWorker(16000,2);
  answerWith(["write_scene",drawing(2)],["write_scene",drawing(3)]);
  await advanceAnimationQueue();
  const saved=new Map(files);
  doubles.render.mockResolvedValue(["/9j/","/9j/"]);
  for (const delay of [5000,15000,30000]) await loseDrawing(delay);
  provider.mockRejectedValueOnce(new TypeError("connection reset"));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{reviewPending:true,lostAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  expect(db.videoOperation.create.mock.calls.slice(1).map(([{data}])=>data.stage)).toEqual(Array(4).fill("review"));
  expect(files).toEqual(saved);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
});

it("retiring a crashed fourth drawing allows one compact request and only re-saves a held receipt",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  Object.assign(run.tokenUsage,{lostAttempts:3,retryAttempts:3,stepAttempts:0,leaseLane:"visual"});
  run.lockedUntil=new Date(1);
  db.videoOperation.findFirst=vi.fn().mockResolvedValue({agentTrace:{strategy:"rebuild"}});
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({lostAttempts:4,retryAt:Date.now()+60000});
  expect(provider).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60000);
  answerWith(["write_scene",drawing(2)]);
  reserve.mockRejectedValueOnce(Object.assign(new Error(),{code:"P1001"}));
  await advanceAnimationQueue();
  expect(run.tokenUsage.pendingSettlement.agentTrace).toMatchObject({strategy:"compact",targets:[2]});
  expect(files.has("scenes/2.json")).toBe(false);
  await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
  expect(files.has("scenes/2.json")).toBe(true);
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(run.tokenUsage.lostAttempts).toBe(0);
});

it("counts dropped connections apart from rejected and cut-off drawings",async()=>{
  vi.useFakeTimers();
  const files=await visualWorker();
  provider.mockRejectedValueOnce(new Error("disconnect"));
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({stepAttempts:0,lostAttempts:1});
  await vi.advanceTimersByTimeAsync(5000);
  answerWith(["write_scene",{...drawing(2),tracks:[]}]);
  await advanceAnimationQueue();
  expect(run.tokenUsage).toMatchObject({stepAttempts:1,lostAttempts:1,stalled:1});
  provider.mockResolvedValueOnce({...response,choices:[{finish_reason:"length",message:{content:"partial"}}]});
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{stepAttempts:2,lostAttempts:1}});
  // A second drop mid-way still leaves room for the remaining redraws.
  provider.mockRejectedValueOnce(new Error("disconnect"));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",tokenUsage:{stepAttempts:2,lostAttempts:2}});
  await vi.advanceTimersByTimeAsync(5000);
  expect(db.creditTransaction.create).not.toHaveBeenCalled();
  answerWith(["write_scene",drawing(2)]);
  await advanceAnimationQueue();
  expect(files.has("scenes/2.json")).toBe(true);
  expect(run.tokenUsage).toMatchObject({stepAttempts:0,lostAttempts:0});
  expect(provider).toHaveBeenCalledTimes(5);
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

it("counts a lost worker's possible submission against the reconnection budget and never resends it at once",async()=>{
  backgroundRun();
  Object.assign(run.tokenUsage,{stepAttempts:2,lostAttempts:LOST_LIMIT});
  run.lockedUntil=new Date(1);
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{stepAttempts:0,lostAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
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

it("does not hammer a provider that rejected the credentials, hand the film to the author or publish partial output",async()=>{
  backgroundRun();
  provider.mockRejectedValueOnce(Object.assign(new Error(),{status:401}));
  await advanceAnimationQueue();
  // A rejected key is the platform's to fix. The step waits and is tried
  // again later. It is not retried in a tight loop.
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{autoResume:{count:1,code:"ANIMATION_MODEL_REJECTED"}}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  await advanceAnimationQueue();
  expect(provider).toHaveBeenCalledTimes(1);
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

it("keeps a full speech channel queued without exhausting the last paid attempt or charging",async()=>{
  vi.useFakeTimers();
  openingVoice();
  backgroundRun();
  run.tokenUsage.stepAttempts=2;
  for (let i=0;i<4;i++) {
    speech.mockRejectedValueOnce(new AppError("SPEECH_BUSY",429));
    await advanceAnimationQueue();
    expect(run).toMatchObject({status:"running",lockedUntil:null,eventSequence:0,tokenUsage:{stepAttempts:2,retryAt:Date.now()+5000}});
    expect(run.tokenUsage.retryAttempts).toBeUndefined();
    expect(db.animationCharge.create).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
  }
  expect(await advanceAnimationQueue()).toBe(true);
  expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
  const saved=db.animationRun.update.mock.calls.at(-1)[0].data;
  expect(saved).toMatchObject({eventSequence:1,tokenUsage:{stepAttempts:0,voicePending:false}});
  expect(saved.tokenUsage.retryAt).toBeUndefined();
});

it("gives a foreground tab a delay when another worker owns the last account slot",async()=>{
  const submission=vi.fn();
  db.systemConfig.findMany.mockResolvedValue([{key:"animation_concurrency:user:owner",value:"1"}]);
  db.$queryRaw.mockResolvedValue([{userId:"owner",id:"other",lane:"voice"}]);
  expect(await stepAnimationSession("owner",cursor,submission)).toMatchObject({waitMs:15000});
  expect(submission).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
  expect(db.videoOperation.create).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValue([]);
  await stepAnimationSession("owner",cursor,submission);
  expect(submission).toHaveBeenCalledOnce();
  expect(provider).toHaveBeenCalledOnce();
});

it("returns a browser-only queue delay and consumes the submission allowance only on dispatch",async()=>{
  const post=()=>postStep(new Request("http://localhost/api/animation/agent?action=step",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(cursor),
  }));
  db.animationSession.findFirst=async()=>({...session,updatedAt:new Date()});
  db.animationFile.findFirst=async()=>null;
  db.$queryRaw.mockResolvedValue(["script","visual","voice"].map(lane=>({id:lane,lane,userId:"other"})));
  const waiting=await (await post()).json();
  expect(waiting.run).toMatchObject({progress:{phase:"queued"},usage:{retryAt:waiting.run.serverAt+15000}});
  expect(rateLimit.mock.calls).toEqual([["animation-step-poll","owner",120,60]]);
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValue([]);
  expect((await post()).ok).toBe(true);
  expect(rateLimit.mock.calls.slice(1)).toEqual([["animation-step-poll","owner",120,60],["animation-step","owner",600,3600]]);
  expect(provider).toHaveBeenCalledOnce();
});

it("keeps local submission throttling separate from a real model failure after the wait",async()=>{
  vi.useFakeTimers();
  const rate=Object.assign(new AppError("RATE_LIMITED",429,true),{retryAfter:43});
  const submission=vi.fn().mockRejectedValueOnce(rate);
  await stepAnimationSession("owner",cursor,submission);
  expect(provider).not.toHaveBeenCalled();
  expect(db.animationCharge.create).not.toHaveBeenCalled();
  Object.assign(run,db.animationRun.updateMany.mock.calls.at(-1)[0].data);
  expect(run).toMatchObject({status:"running",lockedUntil:null,eventSequence:0,tokenUsage:{capacityWait:true,retryAt:Date.now()+43000}});
  await stepAnimationSession("owner",cursor,submission);
  expect(submission).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(43000);
  provider.mockRejectedValueOnce(new AppError("ANIMATION_MODEL_FAILED",503,true));
  await stepAnimationSession("owner",cursor,submission);
  expect(provider).toHaveBeenCalledOnce();
  const retry=db.animationRun.updateMany.mock.calls.at(-1)[0].data.tokenUsage;
  expect(retry).toMatchObject({stepAttempts:0,lostAttempts:1,retryAttempts:1});
  expect(retry).not.toHaveProperty("capacityWait");
});

it("does not hand a refused recording to the author: it is recorded again later, and nothing is charged for the refusal",async()=>{
  openingVoice();
  backgroundRun();
  speech.mockRejectedValueOnce(new AppError("VOICE_PROVIDER_REJECTED",502));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null});
  expect(run.tokenUsage).toMatchObject({autoResume:{count:1,code:"VOICE_PROVIDER_REJECTED"}});
  expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
  expect(db.animationCharge.create).not.toHaveBeenCalled();
});

it("records an approved film as approved, then asks for normal speed once the voice service has refused",async()=>{
  openingVoice({...voice,speed:1.1});
  backgroundRun();
  speech.mockRejectedValueOnce(new AppError("VOICE_PROVIDER_REJECTED",422));
  await advanceAnimationQueue();
  // The first request keeps everything the author approved.
  expect(speech.mock.calls[0][6]).toEqual({plainSpeed:false});
  expect(run.tokenUsage).toMatchObject({autoResume:{count:1,code:"VOICE_PROVIDER_REJECTED"}});
  run.tokenUsage.retryAt=0;
  speech.mockImplementationOnce(async (scene,selected,timeout,allowance,userId,submit,production)=>{
    await submit(selected.provider,"tts");
    return {bytes:Buffer.from("ID3"),duration:1.234,fixedCost:2,speechProvider:selected.provider,speed:production.plainSpeed?1:selected.speed,
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}};
  });
  await advanceAnimationQueue();
  expect(speech.mock.calls[1][6]).toEqual({plainSpeed:true});
  const saved=JSON.parse(db.animationFile.createMany.mock.calls[0][0].data[0].content);
  // The take is labelled with the speed it was actually recorded at.
  expect(saved.scenes[0].production.speaker).toMatchObject({speed:1});
});

it.each(["SPEECH_QUOTA","VOICE_NOT_CONFIGURED","VOICE_RESULT_TOO_LARGE"])("waits for the voice service by itself on %s",async code=>{
  openingVoice();
  backgroundRun();
  speech.mockRejectedValueOnce(new AppError(code,503));
  await advanceAnimationQueue();
  expect(run).toMatchObject({status:"running",errorCode:null});
  expect(run.tokenUsage).toMatchObject({autoResume:{count:1,code}});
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
  expect(DIRECTOR_IDLE_MS).toBe(600000);
  await vi.advanceTimersByTimeAsync(DIRECTOR_IDLE_MS-1);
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

it("tests a channel with the chosen reasoning effort and leaves room for it", async () => {
  const ping={choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[{id:"call_1",type:"function",function:{name:"ping",arguments:'{"ok":true}'}}]}}],usage:response.usage};
  doubles.provider.mockResolvedValue(ping);
  await testAnimationChannel(channel);
  expect(doubles.provider.mock.calls.at(-1)[0]).toMatchObject({max_tokens:200});
  expect(doubles.provider.mock.calls.at(-1)[0]).not.toHaveProperty("reasoning_effort");
  expect(doubles.provider.mock.calls.at(-1)[1]).toMatchObject({timeout:15000,maxRetries:0});
  await testAnimationChannel({...channel,animationMaxOutputTokens:16000,animationReasoningEffort:"xhigh"});
  expect(doubles.provider.mock.calls.at(-1)[0]).toMatchObject({max_tokens:4000,reasoning_effort:"xhigh",tool_choice:"auto"});
  expect(doubles.provider.mock.calls.at(-1)[1]).toMatchObject({timeout:45000,maxRetries:0});
  // A small channel limit is still the ceiling.
  await testAnimationChannel({...channel,animationReasoningEffort:"max"});
  expect(doubles.provider.mock.calls.at(-1)[0]).toMatchObject({max_tokens:2000,reasoning_effort:"max"});
});

it("directs a voiced illustration film, recovers the queue result, then edits the camera without a new charge",async()=>{
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  files.clear();
  files.set("spec.json",JSON.stringify(filmSpec(plan)));
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  const illustration={style:"ink",density:"standard"};
  const offer={terms:"offer",size:"16:9@1K",generate:3,edit:4,references:true};
  Object.assign(run.tokenUsage,{illustration,boardApproved:true,artOrder:{...illustration,count:1,references:0,max:3,offer,shots:[],assets:{},spent:0}});
  db.assetReference={createMany:vi.fn()};
  db.tryOn={findMany:vi.fn(async()=>[{status:"succeeded",creditCost:3,requestId:studioRequestId("owner","film-art-run-art1-0"),resultData:{assets:[{id:"img1"}]}}])};
  answerWith(["plan_illustrations",{cast:"",place:"",shots:[{number:1,picture:"Office",move:"in"}]}]);
  await advanceAnimationQueue();
  expect(provider.mock.calls[0][0].tools.map(t=>t.function.name)).toEqual(["plan_illustrations"]);
  expect(run.tokenUsage.artOrder.directed).toBe(true);
  await advanceAnimationQueue();
  const saved=db.animationRun.updateMany.mock.calls.at(-1)[0].data;
  expect(saved).toMatchObject({status:"completed",tokenUsage:{artProgress:{spent:3,total:1,done:1},written:true}});
  expect(saved.tokenUsage.artOrder).toBeUndefined();
  const rendered=readPlan(files);
  expect(rendered.scenes.map(s=>s.imageId)).toEqual(["img1","img1","img1"]);
  expect(rendered.scenes.map(s=>s.voiceId)).toEqual(["saved1","saved2","saved3"]);
  expect(rendered.illustration.style).toBe("ink");
  run={...run,...saved,eventSequence:2,updatedAt:new Date()};
  db.animationRun.create=vi.fn(async()=>({id:"next"}));
  db.animationSession.updateMany=vi.fn(async()=>({count:1}));
  await editIllustration("owner",{...cursor,steps:2,revision:+run.updatedAt,shotId:rendered.scenes[0].shotId,part:0,move:"right",amount:16,x:50,y:50,zh:true});
  expect(readPlan(files).scenes[0].panels[0].illustration.move).toBe("right");
  expect(db.animationRun.create.mock.calls[0][0].data).toMatchObject({version:2,status:"completed",tokenUsage:{credits:0}});
  expect(speech).not.toHaveBeenCalled();
  expect(provider).toHaveBeenCalledOnce();
  expect(db.animationCharge.create).toHaveBeenCalledOnce();
});

it("rejects stale price consent, admits each illustration once under a live lease, and honors the pause threshold",async()=>{
  const plan={draft:true,title:"夜归",scenes:[{shotId:"s1",title:"街道",narration:"夜深了。",description:"夜归",duration:4}]};
  run.status="waiting_input";
  run.tokenUsage.illustration={style:"ink",density:"standard"};
  run.transcript.push({role:"assistant",tool_calls:[{id:"board",function:{name:"confirm_script",arguments:"{}"}}]});
  db.animationSession.findFirst=async()=>({...session,messages:[...session.messages,{kind:"script",plan}]});
  db.animationFile.findMany=async()=>[{path:"spec.json",content:JSON.stringify(plan)}];
  db.animationFile.createMany=vi.fn();
  const {offer}=await illustrationChannels("owner","16:9");
  const submit=max=>postAnimationMessage("owner",{...cursor,text:"批准",revision:+run.updatedAt,approve:true,artApproval:{terms:offer.terms,max,density:"economy"}});
  await expect(submit(1)).rejects.toMatchObject({code:"ILLUSTRATION_PRICE"});
  expect(db.animationFile.createMany).not.toHaveBeenCalled();
  await submit(3);
  const usage=db.animationRun.updateMany.mock.calls.at(-1)[0].data.tokenUsage;
  expect(usage.illustration.density).toBe("economy");
  expect(usage.artOrder).toMatchObject({max:3,count:1,spent:0,offer,density:"economy"});
  expect(provider).not.toHaveBeenCalled();
  const order={...usage.artOrder,bible:{cast:"",place:""},shots:[{number:1,picture:"A rainy street."}]};
  const fence={eventSequence:1,lockedUntil:new Date(Date.now()+5000)};
  const inputs={order,userId:"owner",session,run:{id:"run",tokenUsage:{credits:0}},fence};
  let job;
  db.tryOn={findMany:vi.fn(async()=>[]),findUnique:vi.fn(async()=>job),count:async()=>0,
    create:vi.fn(async({data})=>job={...data,status:"queued",createTime:new Date()})};
  db.creditReservation={create:vi.fn()};
  db.outboxEvent={create:vi.fn()};
  await expect(advanceDrawings(inputs)).rejects.toMatchObject({code:"ANIMATION_REVISION_STALE"});
  expect(db.creditReservation.create).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValue([{id:"run"}]);
  await advanceDrawings(inputs);
  await advanceDrawings(inputs);
  expect(db.tryOn.create).toHaveBeenCalledOnce();
  expect(db.creditReservation.create).toHaveBeenCalledOnce();
  expect(db.outboxEvent.create).toHaveBeenCalledOnce();
  expect(job.snapshot).toMatchObject({animationRunId:"run",tool:"generate",illustration:true,price:3});
  const next={...inputs,run:{id:"another",tokenUsage:{credits:2,pauseAt:2}}};
  await advanceDrawings(next);
  expect(db.outboxEvent.create).toHaveBeenCalledOnce();
});

it("saves finished illustrated shots early, charges a redraw only for its target and keeps previous audio",async()=>{
  const files=await visualWorker(16000);
  const plan=JSON.parse(files.get("timeline.json"));
  files.clear();
  files.set("spec.json",JSON.stringify(filmSpec(plan)));
  db.$queryRaw.mockImplementation(async strings=>strings.join("").includes("DISTINCT ON")?[...files].map(([path,content])=>({path,content})):[]);
  delete run.tokenUsage.onlyScene;
  delete run.tokenUsage.operation;
  const {offer}=await illustrationChannels("owner","16:9");
  const illustration={style:"ink",density:"standard"};
  const shots=[1,2,3].map(number=>({number,picture:"Room "+number,move:"in",x:50,y:40,amount:13,reuse:0}));
  const order={...illustration,bible:{cast:"",place:""},shots,assets:{},offer,spent:0,max:9,directed:true,count:3};
  Object.assign(run.tokenUsage,{illustration,boardApproved:true,artOrder:order,artProgress:{done:0,total:3,spent:0}});
  db.assetReference={createMany:vi.fn()};
  const results=(runId,done)=>shots.map(({number})=>({status:number<=done?"succeeded":"running",creditCost:3,createTime:new Date(),
    requestId:studioRequestId("owner","film-art-"+runId+"-art"+number+"-0"),resultData:number<=done?{assets:[{id:runId+"-img"+number}]}:null}));
  db.tryOn={findMany:vi.fn().mockResolvedValueOnce(results("run",1)).mockResolvedValueOnce(results("run",3)).mockResolvedValueOnce(results("new",1))};
  await advanceAnimationQueue();
  expect(run.tokenUsage.artProgress).toMatchObject({done:1,total:3,spent:3});
  expect(files.has("scenes/1.json")).toBe(true);
  expect(files.has("scenes/2.json")).toBe(false);
  run.eventSequence=1;
  delete run.tokenUsage.retryAt;
  await advanceAnimationQueue();
  expect(run.status).toBe("completed");
  run.eventSequence=2;
  const before=readPlan(files);
  db.animationRun.create=vi.fn(async({data})=>({id:"new",...data}));
  db.animationSession.updateMany=vi.fn(async()=>({count:1}));
  const input={...cursor,steps:2,revision:+run.updatedAt,shotId:before.scenes[1].shotId,part:0,move:"left",x:42,y:40,amount:10,zh:true};
  await expect(editIllustration("owner",{...input,redraw:{terms:offer.terms,price:1,picture:"Daylight"}})).rejects.toMatchObject({code:"ILLUSTRATION_PRICE"});
  await editIllustration("owner",{...input,redraw:{terms:offer.terms,price:3,picture:"Daylight"}});
  const data=db.animationRun.create.mock.calls[0][0].data;
  expect(data.tokenUsage.artOrder).toMatchObject({max:3,redraw:{row:1,part:0},directed:true});
  const current={...session,currentVersion:2};
  db.animationSession.findFirst=async()=>current;
  run={...data,session:current,updatedAt:new Date(),id:"new",eventSequence:0,lockedUntil:null};
  await advanceAnimationQueue();
  const after=readPlan(files);
  expect(run.status).toBe("completed");
  expect(after.scenes.map(s=>s.imageId)).toEqual(["run-img1","new-img1","run-img3"]);
  expect(after.scenes.map(s=>s.voiceId)).toEqual(["saved1","saved2","saved3"]);
  expect(after.scenes[1].panels[0].illustration).toMatchObject({move:"left",picture:"Daylight"});
  expect(provider).not.toHaveBeenCalled();
  expect(speech).not.toHaveBeenCalled();
});

function heldFilm(code) {
  vi.stubEnv("ANIMATION_BACKGROUND_DISABLED","false");
  backgroundRun();
  Object.assign(run,{status:"paused",errorCode:code,pausedAt:new Date()});
  Object.assign(run.tokenUsage,{background:false,stalled:3,retryAttempts:2});
  db.animationRun.findUnique=async()=>({userId:"owner",sessionId:"project",status:run.status});
}

it("lets an operator restart a paused film through the owner's own resume",async()=>{
  heldFilm("ANIMATION_NO_PROGRESS");
  const terms=run.tokenUsage.terms;
  expect(await recoverForOwner("run")).toEqual({userId:"owner",version:1,did:["resume"]});
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{terms,background:true,stalled:0}});
  expect(run.tokenUsage).not.toHaveProperty("retryAttempts");
  expect(provider).not.toHaveBeenCalled();
  expect(await advanceAnimationQueue()).toBe(true);
  expect(provider).toHaveBeenCalledTimes(1);
});

it("accepts the current quote for the owner when the channel was repriced",async()=>{
  heldFilm("ANIMATION_TERMS_CHANGED");
  const before=run.tokenUsage.terms;
  const repriced={...channel,animationMinBalance:2};
  db.modelProvider.findMany=async()=>[{name:channel.name,config:JSON.stringify(repriced)}];
  config.mockResolvedValue({animationChannel:repriced});
  const [{terms}]=await animationCatalog("owner");
  expect(terms).not.toBe(before);
  expect(await recoverForOwner("run")).toMatchObject({did:["director","resume"]});
  expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{terms,background:true,stalled:0}});
  expect(provider).not.toHaveBeenCalled();
});

it("does not restart a film whose owner cannot cover the next step",async()=>{
  heldFilm("INSUFFICIENT_CREDITS");
  const poor={...channel,animationMinBalance:101};
  db.modelProvider.findMany=async()=>[{name:channel.name,config:JSON.stringify(poor)}];
  config.mockResolvedValue({animationChannel:poor});
  run.tokenUsage.terms=(await animationCatalog("owner"))[0].terms;
  await expect(recoverForOwner("run")).rejects.toMatchObject({code:"INSUFFICIENT_CREDITS"});
  expect(run).toMatchObject({status:"paused",errorCode:"INSUFFICIENT_CREDITS",tokenUsage:{background:false,stalled:3}});
});

it("refuses a film that is not its project's current version or uses a retired channel",async()=>{
  heldFilm("ANIMATION_NO_PROGRESS");
  await expect(recoverForOwner("older")).rejects.toMatchObject({code:"ANIMATION_REVISION_STALE"});
  db.modelProvider.findMany=async()=>[];
  await expect(recoverForOwner("run")).rejects.toMatchObject({code:"ANIMATION_NOT_CONFIGURED"});
  db.animationRun.findUnique=async()=>null;
  await expect(recoverForOwner("run")).rejects.toMatchObject({code:"ANIMATION_RUN_NOT_FOUND"});
  expect(run.status).toBe("paused");
});

it("draws every shot still missing when an operator restarts a finished partial fill",async()=>{
  heldFilm(null);
  const files=new Map([["timeline.json",JSON.stringify({scenes:[1,2,3].map(index=>({
    title:"Shot "+index,shotId:"s"+index,description:"Move a circle",duration:1}))})],["scenes/1.json",JSON.stringify(drawing(1))]]);
  db.animationFile.findMany=async()=>[...files].map(([path,content])=>({path,content}));
  db.animationFile.createMany=vi.fn();
  db.animationSession.updateMany=vi.fn(async()=>({count:1}));
  db.animationRun.create=vi.fn(async({data})=>({id:"next",...data}));
  Object.assign(run.tokenUsage,{duration:3,operation:"fillShots",onlyScene:[1],revised:[1],deferredVisuals:[2,3],awaitingShots:true});
  const terms=run.tokenUsage.terms;
  expect(await recoverForOwner("run")).toEqual({userId:"owner",version:1,did:["fillShots"]});
  expect(run.status).toBe("superseded");
  const next=db.animationRun.create.mock.calls[0][0].data;
  expect(next).toMatchObject({userId:"owner",version:2,status:"running",
    tokenUsage:{operation:"fillShots",onlyScene:[2,3],deferredVisuals:[],fromVersion:1,terms,background:true}});
  expect(next.tokenUsage.awaitingShots).toBeFalsy();
  expect(provider).not.toHaveBeenCalled();
});
