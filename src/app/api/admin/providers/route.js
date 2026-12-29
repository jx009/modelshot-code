import {isDoubaoChannel,selectedSpeech} from "../../../../lib/studio/doubao-speech.js";
import { ANIMATION_API_FORMATS, ANIMATION_PRICING_DEFAULTS, ANIMATION_REASONING_EFFORTS, validAnimationPricing } from "../../../../lib/studio/animation-channels.js";
import { MAX_ANIMATION_STYLES } from "../../../../lib/video/animation-styles.js";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { AppError, readJson, errorResponse } from "../../../../lib/http.js";
import { auditedOperation } from "../../../../lib/domain/identity/admin-operation.js";
import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { requireAdmin } from "../../../../lib/admin-auth";
import { encryptSecret, decryptSecret, maskSecret } from "../../../../lib/crypto";
import { vision, studioConfig, generateImage } from "../../../../lib/domain/studio/providers";
import { testAnimationChannel } from "../../../../lib/domain/studio/animation-agent.js";
import { segmentCloudImage, splitCloudImage } from "../../../../lib/domain/studio/cloud";
import { entityLabels } from "../../../../lib/domain/studio/volc-visual";
import { allowedProviderBaseURL, channelCapability, channelScope, validChannel } from "../../../../lib/studio/model-channels";
import sharp from "sharp";
import { recognizeText } from "../../../../lib/domain/studio/ocr.js";
import { upscaleVolcImage } from "../../../../lib/domain/studio/upscale.js";
import {readSpeechProof} from "../../../../lib/domain/studio/speech-preview.js";
import { currentProofs, defaultSpeakers, proofUrl, speechPublished, validSpeechDefaults } from "../../../../lib/domain/studio/speech-proof.js";
import { VIDEO_DURATIONS, videoModelOptions } from "../../../../lib/video/model-protocols.js";
import { GPTBEST_VIDEO_APIS, validVideoParameters } from "../../../../lib/video/gptbest-catalog.js";
import { videoVariantsSchema, videoFieldChoicesSchema } from "../../../../lib/video/variants.js";
import { videoPricingSchema, perSecondCredits, pricedResolutions, RESOLUTIONS } from "../../../../lib/video/pricing.js";

const kindSchema = z.enum(["openai", "gemini", "dashscope", "volcengine", "minimax", "volc-visual", "fal", "zzshu", "gptbest", "iagent"]);
const reuseConnection = { reuseConnectionFrom: z.string().trim().min(1).max(128).optional() };
function assertVideoSettings(kind, config) {
  if (kind !== "gptbest" || config.studioCapability !== "video") return;
  const options = videoModelOptions(kind, config);
  if ((config.videoVariants || []).some(row => row.durations.some(value => !options.durations.includes(value)) || row.ratios.some(value => !options.ratios.includes(value)))) throw new AppError("VIDEO_VARIANT_UNSUPPORTED", 422);
  const keys = (options.fields || []).filter(field => !["sourceTaskId", "video_id"].includes(field.key)).map(field => field.key);
  if (Object.keys(config.videoFieldChoices || {}).some(key => !keys.includes(key))) throw new AppError("VIDEO_FIELDS_INVALID", 422);
}
const visualSecrets = { pexelsKey: z.string().trim().max(512).optional(), accessKeyId: z.string().max(4096).optional(), secretAccessKey: z.string().max(4096).optional() };
// 复用已有模型的 Base URL 与密钥：只传通道 id，密钥密文在服务端内部复制，不回传明文。
async function copyConnection(tx, sourceId, config) {
  if (!sourceId) return;
  const source = await tx.modelProvider.findUnique({ where: { id: sourceId }, select: { config: true } });
  if (!source) throw new AppError("PROVIDER_NOT_FOUND", 404);
  const origin = JSON.parse(source.config || "{}");
  if (origin.apiKeyEnc) { config.apiKeyEnc = origin.apiKeyEnc; config.reusedFrom = sourceId; }
  if (origin.baseURL) { config.baseURL = origin.baseURL; config.reusedFrom = sourceId; }
  if (origin.accessKeyIdEnc && origin.secretAccessKeyEnc) { config.accessKeyIdEnc = origin.accessKeyIdEnc; config.secretAccessKeyEnc = origin.secretAccessKeyEnc; config.reusedFrom = sourceId; }
}
const channelFields = { scope: z.enum(["public", "tool", "language"]).optional(), studioCapability: z.enum(["image", "video", "segment", "split", "language", "animation", "ocr", "upscale", "voice"]).optional(),
  voiceOptions: z.object({
    protocol:z.enum(["compatible","google","volc","volc3"]).optional(),appId:z.string().regex(/^[a-zA-Z0-9_-]{0,80}$/).optional(),
    version:z.string().trim().max(48).optional(),language:z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/).optional(),
    rollout:z.number().int().min(0).max(100).optional(),concurrency:z.number().int().min(1).max(32).optional(),
    dailyCharacters:z.number().int().min(0).max(100000000).optional(),dailyRequests:z.number().int().min(0).max(1000000).optional(),
    identity:z.string().trim().max(96).optional(),dataScope:z.string().trim().max(100).optional(),backup:z.string().trim().max(128).optional(),
    meter:z.object({unit:z.enum(["seconds","characters"]),rate:z.number().int().min(1).max(100000)}).strict().optional(),
    supplierUSD:z.number().nonnegative().max(10000).optional(),supplierUnit:z.enum(["clip","thousandCharacters","minute"]).optional(),
    tier:z.enum(["standard","premium"]).optional(),speed:z.boolean().optional(),textLimit:z.number().int().min(1).max(400).optional(),
    region:z.string().trim().max(60).optional(),scenarios:z.string().trim().max(100).optional(),
    defaultVoice:z.string().max(64).optional(),englishVoice:z.string().max(64).optional(),timeout:z.number().int().min(5).max(120).optional(),
    voices: z.array(z.object({ hidden:z.boolean().optional(),traits:z.string().trim().max(80).optional(),id: z.string().regex(/^[a-zA-Z0-9_.:-]{1,64}$/), label: z.string().trim().min(1).max(40) }).strict()).min(1).max(128) }).strict().optional(), imageMode: z.enum(["both", "generate", "edit"]).optional(), studioDefault: z.boolean().optional(),
  videoVariants: videoVariantsSchema.optional(), videoFieldChoices: videoFieldChoicesSchema.optional(), videoPricing: videoPricingSchema,
  videoApi: z.enum(GPTBEST_VIDEO_APIS.map(api => api.id)).optional(), videoParameters: z.record(z.string(), z.json()).refine(validVideoParameters).optional(),
  videoInputMode: z.enum(["text", "image", "both"]).optional(), videoReferenceMode: z.enum(["first_frame", "reference_images"]).optional(), videoDurations: z.array(z.union(VIDEO_DURATIONS.map(value => z.literal(value)))).min(1).max(VIDEO_DURATIONS.length).refine(values => new Set(values).size === values.length).optional(),
  // 参数下发方式：文字命令（方舟原生）或请求体字段（部分兼容网关只认 body）。
  videoParamMode: z.enum(["text", "body"]).optional(),
  // 一个分辨率对应一个模型 ID 的平台：按清晰度分别登记模型名，用户侧仍只看到并选择一个模型。
  // 不能写成 z.record(z.enum(...))：那样要求四档全部出现。这里只校验出现的键，空值在保存前剔除。
  videoResolutionModels: z.object(Object.fromEntries(RESOLUTIONS.map(tier => [tier, z.string().trim().min(1).max(128).optional()])))
    .strict().refine(value => Object.values(value).some(Boolean), "VIDEO_RESOLUTION_MODELS_REQUIRED").optional(),
  // 动画模型（SVG / HTML）的 token 计价与配置。
  animationPricing: z.object({
    inputTokensPer1M: z.number(), cachedInputTokensPer1M: z.number(), outputTokensPer1M: z.number(),
    cnyPerUsd: z.number().default(ANIMATION_PRICING_DEFAULTS.cnyPerUsd),
    multiplier: z.number().default(ANIMATION_PRICING_DEFAULTS.multiplier),
  }).strict().refine(validAnimationPricing).optional(),
  animationMaxOutputTokens: z.number().int().min(1000).max(100000).optional(),
  animationLimitOutput: z.boolean().optional(),
  animationStreaming: z.boolean().optional(),
  animationApiFormat: z.enum(ANIMATION_API_FORMATS).optional(),
  animationReasoningEffort: z.enum(["", ...ANIMATION_REASONING_EFFORTS]).optional(),
  animationPexels: z.boolean().optional(),
  animationStyles: z.array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,64}$/), zh: z.string().trim().min(1).max(30), en: z.string().trim().min(1).max(40),
    title: z.string().trim().min(1).max(16), brief: z.string().trim().min(1).max(500), paper: z.string().regex(/^#[a-f0-9]{6}$/i),
    ink: z.string().regex(/^#[a-f0-9]{6}$/i), accent: z.string().regex(/^#[a-f0-9]{6}$/i) }).strict()).max(MAX_ANIMATION_STYLES).refine(items => new Set(items.map(item => item.id)).size === items.length).optional(),
  animationReviewFrames: z.number().int().min(0).max(12).optional(),
  animationSupportsVision: z.boolean().optional(),
  animationSupportsPromptCache: z.boolean().optional(),
  animationSupportsWebSearch: z.boolean().optional(),
  animationMinBalance: z.number().int().min(0).max(10000).optional() };

/**
 * 模型提供商管理
 * GET    /api/admin/providers          → 列表（key 脱敏返回）
 * PATCH  /api/admin/providers          → 更新 { id, isActive?, isDefault?, priority?, displayName?, apiKey?, baseURL?, model? }
 *                                         apiKey 非空=加密覆盖；留空=不变更（前端明示）
 * POST   /api/admin/providers/test     → 测试连接（发一张最小测试图验证配置）
 */

/** config 解析为安全响应（key 永远脱敏） */
function safeConfig(configStr, row) {
  let cfg = {};
  try { cfg = configStr ? JSON.parse(configStr) : {}; } catch { cfg = {}; }
  const apiKey = cfg.apiKeyEnc ? decryptSecret(cfg.apiKeyEnc) : null;
  return {
    keyMasked: apiKey ? maskSecret(apiKey) : "",
    hasKey: Boolean(apiKey),
    hasAccessKey: Boolean(cfg.accessKeyIdEnc),
    hasSecretKey: Boolean(cfg.secretAccessKeyEnc),
    baseURL: cfg.baseURL || "",
    reusedFrom: cfg.reusedFrom || "",
    model: cfg.model || "",
    chatModel: cfg.chatModel || "",
    scope: channelScope(row, cfg), studioCapability: channelCapability(row, cfg), imageMode: cfg.imageMode || "both", studioDefault: Boolean(cfg.studioDefault),
    ...(channelCapability(row, cfg) === "video" ? { videoInputMode: videoModelOptions(row.kind, cfg)?.inputMode, videoDurations: videoModelOptions(row.kind, cfg)?.durations,
      videoParamMode: videoModelOptions(row.kind, cfg)?.paramMode || "text",
      ...(cfg.videoResolutionModels ? { videoResolutionModels: cfg.videoResolutionModels } : {}),
      ...(row.kind === "gptbest" ? { videoApi: videoModelOptions(row.kind, cfg).api, videoParameters: cfg.videoParameters || {}, videoVariants: cfg.videoVariants || [], videoFieldChoices: cfg.videoFieldChoices || {} } : {}),
      ...(row.kind === "zzshu" ? { videoReferenceMode: videoModelOptions(row.kind, cfg).referenceMode } : {}),
      // 按秒计费：回传已配置的每秒价，管理端据此显示每档清晰度的实际单价。
      ...(cfg.videoPricing ? { videoPricing: cfg.videoPricing, perSecond: Object.fromEntries(RESOLUTIONS.map(resolution => [resolution, perSecondCredits(cfg.videoPricing, resolution)])) } : {}) } : {}),
    ...(channelCapability(row, cfg) === "voice" ? { voiceOptions: cfg.voiceOptions || { voices: [] },
      speechRollback:cfg.speechRollback?{at:cfg.speechRollback.at,creditCost:cfg.speechRollback.creditCost}:null,
      speechProofs:currentProofs(row.kind,cfg).map(({id,voice,sampleText,approved,duration,bytes,characters,elapsedMs,at,sampleRate,channels,timing,activeSeconds,sha256,costUsd,requestId})=>({id,voice,sampleText,approved,duration,bytes,characters,elapsedMs,at,sampleRate,channels,timing,activeSeconds,hashed:!!sha256,costUsd,requestId:/^[a-zA-Z0-9_.:-]{1,160}$/.test(requestId || "")?requestId:null,src:proofUrl(row.name,{id},true)})) } : {}),
    ...(channelCapability(row, cfg) === "animation" ? {
      animationPricing: { ...ANIMATION_PRICING_DEFAULTS, ...cfg.animationPricing },
      animationMaxOutputTokens: cfg.animationMaxOutputTokens || 16000,
      animationLimitOutput: Boolean(cfg.animationLimitOutput),
      animationStyles: cfg.animationStyles,
      animationStreaming: Boolean(cfg.animationStreaming),
      animationApiFormat: cfg.animationApiFormat || "chat",
      animationReasoningEffort: cfg.animationReasoningEffort || "",
      animationPexels: Boolean(cfg.animationPexels),
      animationReviewFrames: cfg.animationReviewFrames ?? 0,
      animationSupportsVision: cfg.animationSupportsVision !== false,
      animationSupportsPromptCache: cfg.animationSupportsPromptCache || false,
      animationSupportsWebSearch: cfg.animationSupportsWebSearch || false,
      animationMinBalance: cfg.animationMinBalance,
    } : {}),
  };
}

function normalizeBaseURL(value) {
  if (!value) return value;
  try {
    const url = new URL(value);
    // Accept a pasted full endpoint such as /images/generations, then store
    // the prefix expected by the OpenAI SDK (which appends /images/edits).
    url.pathname = url.pathname.replace(/\/images\/(?:generations|edits)\/?$/, "");
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.replace(/\/$/, "");
  }
}

export async function GET(req) {
  const started = performance.now(), timings = [];
  let stage = "auth", stageStarted = started;
  const completeStage = () => {
    const now = performance.now();
    timings.push({ name: stage, duration: now - stageStarted });
    stageStarted = now;
  };
  const finish = response => {
    const total = performance.now() - started;
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Server-Timing", [...timings, { name: "total", duration: total }].map(item => `${item.name};dur=${item.duration.toFixed(1)}`).join(", "));
    if (total >= 1000) console.warn("[ADMIN_PROVIDERS_SLOW]", { status: response.status, stages: timings, totalMs: total });
    return response;
  };
  try {
    const auth = await requireAdmin(req);
    completeStage();
    if (auth.response) return finish(auth.response);
    stage = "query";
    const providers = await prisma.modelProvider.findMany({ orderBy: { priority: "asc" } });
    const names=providers.filter(p=>channelCapability(p)==="voice").map(p=>p.name);
    const counts=names.length ? await prisma.speechCapacity.findMany({where:{provider:{in:names},day:new Date().toISOString().slice(0,10)}}) : [];
    const usage=new Map(counts.map(item=>[item.provider,item]));
    completeStage();
    stage = "serialize";
    const response = NextResponse.json(providers.map(provider => ({
      id: provider.id,
      name: provider.name,
      kind: provider.kind || provider.name,
      displayName: provider.displayName,
      isActive: provider.isActive,
      isDefault: provider.isDefault,
      isPlanner: provider.isPlanner,
      priority: provider.priority,
      creditCost: provider.creditCost,
      costPerImage: provider.costPerImage,
      speechUsage:usage.get(provider.name),updatedAt: provider.updatedAt, config: safeConfig(provider.config, provider),
    })));
    completeStage();
    return finish(response);
  } catch (error) {
    completeStage();
    return finish(errorResponse(error));
  }
}

// Network I/O must finish before taking the provider configuration lock. Check
// the effective connection again under the lock, including copied credentials.
function animationProbeKey(kind, cfg) {
  if (cfg.studioCapability !== "animation") return null;
  if (!cfg.apiKeyEnc || !allowedProviderBaseURL(cfg.baseURL) || !validChannel(kind, cfg)) throw new AppError("ANIMATION_NOT_CONFIGURED", 422);
  const channel = { ...cfg, kind, apiKey: decryptSecret(cfg.apiKeyEnc) };
  return { channel, digest: createHash("sha256").update(JSON.stringify([kind, cfg.model, cfg.baseURL, channel.apiKey, Boolean(cfg.animationStreaming), cfg.animationApiFormat || "chat", cfg.animationReasoningEffort || ""])).digest("hex") };
}
// A switch must not displace a working channel with an unreadable default.
// Only read the one or two approved samples; no supplier call or DB lock here.
async function checkSpeechSelection(row,cfg,input) {
  if (!row || row.updatedAt.toISOString()!==input.speechRevision) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
  if (!isDoubaoChannel(cfg) || !cfg.apiKeyEnc || !speechPublished(row.kind,cfg)) throw new AppError("VOICE_PROBE_REQUIRED",422);
  const proofs=currentProofs(row.kind,cfg);
  for (const id of defaultSpeakers(cfg.voiceOptions)) {
    const proof=proofs.find(p=>p.voice===id && p.approved);
    try { await readSpeechProof(proof,undefined,3000); }
    catch { throw new AppError("SPEECH_SAMPLE_UNAVAILABLE",503); }
  }
}
async function preflightProvider(input, adminId, key) {
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED");
  if (input.reason.trim().length < 3) throw new AppError("REASON_REQUIRED");
  if (input.isActive === false || (input.studioCapability && input.studioCapability !== "animation" && !input.speechRevision)) return null;
  // Completed replays and conflicts are resolved by auditedOperation without another paid probe.
  if (await prisma.adminAuditLog.findUnique({ where: { businessKey: `operation:${adminId}:${key}` }, select: { businessKey: true } })) return null;
  const old = input.id ? await prisma.modelProvider.findUnique({ where: { id: input.id } }) : null;
  const cfg = JSON.parse(old?.config || "{}");
  if (cfg.studioCapability==="voice") {
    if (input.studioDefault) await checkSpeechSelection(old,cfg,input);
    else if (selectedSpeech(cfg) && input.voiceOptions && JSON.stringify(defaultSpeakers(input.voiceOptions))!==JSON.stringify(defaultSpeakers(cfg.voiceOptions))) {
      await checkSpeechSelection(old,{...cfg,voiceOptions:input.voiceOptions},input);
    }
    return null;
  }
  if ((input.studioCapability ?? cfg.studioCapability) !== "animation" || !(input.isActive ?? old?.isActive ?? true)) return null;
  if (input.reuseConnectionFrom && input.reuseConnectionFrom !== input.id) await copyConnection(prisma, input.reuseConnectionFrom, cfg);
  if (input.apiKey?.trim()) cfg.apiKeyEnc = encryptSecret(input.apiKey.trim());
  if (input.baseURL !== undefined && (input.id || input.baseURL)) cfg.baseURL = normalizeBaseURL(input.baseURL);
  if (input.model !== undefined) cfg.model = input.model;
  for (const field of Object.keys(channelFields)) if (input[field] !== undefined) cfg[field] = input[field];
  const probe = animationProbeKey(input.kind || old?.kind, cfg);
  await testAnimationChannel(probe.channel);
  return probe.digest;
}
function assertProbed(kind, cfg, digest) {
  if (cfg.studioCapability === "animation" && animationProbeKey(kind, cfg).digest !== digest) throw new AppError("PROVIDER_CONFIGURATION_CHANGED", 409);
}

export async function PATCH(req) {
  try {
    const auth = await requireAdmin(req, "root");
    if (auth.response) return auth.response;
    const input = await readJson(req, z.object({ ...reuseConnection, ...channelFields, ...visualSecrets,speechRevision:z.string().datetime().optional(),rollbackSpeech:z.string().datetime().optional(),id: z.string().min(1).max(128), kind: kindSchema.optional(), isActive: z.boolean().optional(), isDefault: z.boolean().optional(), isPlanner: z.boolean().optional(), priority: z.number().int().min(0).max(1000).optional(), displayName: z.string().min(1).max(100).optional(), creditCost: z.number().int().min(0).max(100000).optional(), costPerImage: z.number().min(0).max(1000).optional(), apiKey: z.string().max(4096).optional(), baseURL: z.string().trim().max(500).optional(), model: z.string().max(128).optional(), chatModel: z.string().max(128).optional(), reason: z.string().min(3).max(500) }).strict(), 96 * 1024);
    if (!allowedProviderBaseURL(input.baseURL)) throw new AppError("PROVIDER_BASE_URL_INVALID");
    const probe = await preflightProvider(input, auth.user.id, req.headers.get("idempotency-key"));
    const result = await auditedOperation(auth.user.id, req.headers.get("idempotency-key"), "UPDATE_PROVIDER", input, async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config', 0))::text`;
      const existing = await tx.modelProvider.findUnique({ where: { id: input.id } });
      if (!existing) throw new AppError("PROVIDER_NOT_FOUND", 404);
      const cfg = JSON.parse(existing.config || "{}");
      const isCurrentVoice=existing.isActive && selectedSpeech(cfg);
      if (input.studioCapability && (input.studioCapability==="voice")!==(cfg.studioCapability==="voice")) throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED",422);
      if (cfg.studioCapability==="voice" && input.studioDefault) {
        if (!input.speechRevision || input.isActive!==true || Object.keys(input).some(k=>!["id","reason","studioDefault","speechRevision","isActive"].includes(k))) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
        if ((await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw new AppError("VOICE_NOT_CONFIGURED",422);
      }
      if (isCurrentVoice && (input.rollbackSpeech || input.voiceOptions && !input.speechRevision)) throw new AppError("VOICE_SWITCH_FIRST",409);
      if (input.speechRevision && (cfg.studioCapability!=="voice" || existing.updatedAt.toISOString()!==input.speechRevision)) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
      if (input.rollbackSpeech) {
        const prior=cfg.speechRollback;
        if (Object.keys(input).some(k=>!["rollbackSpeech","id","reason"].includes(k)) || cfg.studioCapability!=="voice" || !prior || existing.updatedAt.toISOString()!==input.rollbackSpeech) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
        // Never restore secrets, a different endpoint, or a prior authorization
        // to publish. Recheck fingerprints against the current connection.
        cfg.voiceOptions=prior.options;
        cfg.speechProofs=currentProofs(existing.kind,{...cfg,speechProofs:prior.proofs});
        delete cfg.speechRollback;
        cfg.studioDefault=false;
        const changed=await tx.modelProvider.updateMany({where:{id:existing.id,updatedAt:existing.updatedAt},data:{isActive:false,creditCost:prior.creditCost,config:JSON.stringify(cfg)}});
        if (!changed.count) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
        return {audit:{provider:existing.name,restored:prior.at,active:false}};
      }
      if (cfg.studioCapability==="voice" && cfg.voiceOptions && (input.voiceOptions && JSON.stringify(input.voiceOptions)!==JSON.stringify(cfg.voiceOptions) || input.creditCost!=null && existing.creditCost!==input.creditCost)) {
        // Rollback never restores the old endpoint or key, so do not offer a
        // different generation's speaker list against the new connection.
        if (input.voiceOptions && input.voiceOptions.protocol!==cfg.voiceOptions.protocol) delete cfg.speechRollback;
        else cfg.speechRollback={at:existing.updatedAt.toISOString(),options:cfg.voiceOptions,creditCost:existing.creditCost,proofs:currentProofs(existing.kind,cfg)};
      }
      // A legacy channel with incomplete pricing must still be possible to turn off.
      if (["animation","voice"].includes(cfg.studioCapability) && input.isActive === false && Object.keys(input).every(key => ["id", "reason", "isActive"].includes(key))) {
        if (cfg.studioCapability==="voice") cfg.studioDefault=false;
        await tx.modelProvider.update({ where: { id: input.id }, data: { isActive:false,config:JSON.stringify(cfg) } });
        return { audit: { provider: existing.name, keyChanged: false, fields: ["id", "isActive"] } };
      }
      if (input.reuseConnectionFrom && input.reuseConnectionFrom !== existing.id) await copyConnection(tx, input.reuseConnectionFrom, cfg);
      if (input.apiKey?.trim()) cfg.apiKeyEnc = encryptSecret(input.apiKey.trim());
      if (input.accessKeyId?.trim()) cfg.accessKeyIdEnc = encryptSecret(input.accessKeyId.trim());
      if (input.secretAccessKey?.trim()) cfg.secretAccessKeyEnc = encryptSecret(input.secretAccessKey.trim());
      if (input.baseURL !== undefined) cfg.baseURL = normalizeBaseURL(input.baseURL);
      if (input.model !== undefined) cfg.model = input.model;
      if (input.chatModel !== undefined) cfg.chatModel = input.chatModel;
      const kind = input.kind || existing.kind || existing.name;
      for (const field of Object.keys(channelFields)) if (input[field] !== undefined) cfg[field] = input[field];
      if (kind !== "zzshu" || cfg.studioCapability !== "video") delete cfg.videoReferenceMode;
      if (kind !== "gptbest" || cfg.studioCapability !== "video") { delete cfg.videoApi; delete cfg.videoParameters; delete cfg.videoVariants; delete cfg.videoFieldChoices; }
      if (cfg.studioCapability !== "voice") { delete cfg.voiceOptions; delete cfg.speechProofs;delete cfg.speechRollback; }
      else {
        if (input.voiceOptions && input.voiceOptions.protocol!==(JSON.parse(existing.config).voiceOptions?.protocol) && !input.apiKey?.trim()) throw new AppError("VOICE_NOT_CONFIGURED",422);
        if (input.studioDefault && (!isDoubaoChannel(cfg) || !input.speechRevision || cfg.voiceOptions.rollout===0)) throw new AppError("VOICE_NOT_CONFIGURED",422);
        cfg.speechProofs=currentProofs(kind,cfg);
        if (!validSpeechDefaults(cfg.voiceOptions)) throw new AppError("VOICE_UNSUPPORTED",422);
        const published=speechPublished(kind,cfg);
        if (isCurrentVoice && input.isActive!==false && (!published || !selectedSpeech(cfg) || cfg.voiceOptions.rollout===0)) throw new AppError("VOICE_SWITCH_FIRST",409);
        if (input.isActive===true && !published) throw new AppError("VOICE_PROBE_REQUIRED",422);
        if (!published) input.isActive=false;
        if (input.studioDefault && !(input.isActive ?? existing.isActive)) throw new AppError("VOICE_PROBE_REQUIRED",422);
        if (input.isActive===false) cfg.studioDefault=false;
      }
      if (cfg.studioCapability !== "video") { delete cfg.videoPricing; delete cfg.videoParamMode; delete cfg.videoResolutionModels; }
      if (input.pexelsKey) cfg.pexelsKeyEnc = encryptSecret(input.pexelsKey);
      if (cfg.animationPexels && !cfg.pexelsKeyEnc) throw new AppError("PEXELS_KEY_REQUIRED", 422);
      if (cfg.studioCapability !== "animation") { delete cfg.pexelsKeyEnc; delete cfg.animationPexels; delete cfg.animationStreaming; delete cfg.animationApiFormat; delete cfg.animationReasoningEffort; delete cfg.animationAudioVoice; delete cfg.animationVoices; delete cfg.animationStyles; delete cfg.animationMaxSteps; delete cfg.animationReviewFrames; delete cfg.animationPricing; delete cfg.animationMaxOutputTokens; delete cfg.animationLimitOutput; delete cfg.animationSupportsVision; delete cfg.animationSupportsPromptCache; delete cfg.animationSupportsWebSearch; delete cfg.animationMinBalance; }
      // 价格表清空（没有任何可用档位）表示改回单次固定价，直接移除而不是拒绝保存。
      if (cfg.videoPricing && !pricedResolutions(cfg.videoPricing).length) delete cfg.videoPricing;
      if (!validChannel(kind, cfg)) throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED", 422);
      if (input.isActive ?? existing.isActive) assertProbed(kind, cfg, probe);
      assertVideoSettings(kind, cfg);
      if (kind === "volc-visual" && (!cfg.accessKeyIdEnc || !cfg.secretAccessKeyEnc)) throw new AppError(cfg.studioCapability === "upscale" ? "UPSCALE_NOT_CONFIGURED" : "SEGMENTATION_NOT_CONFIGURED", 422);
      if (cfg.studioCapability === "ocr" && !cfg.apiKeyEnc) throw new AppError("OCR_NOT_CONFIGURED", 422);
      if (cfg.studioCapability === "voice" && (!cfg.apiKeyEnc || !cfg.baseURL)) throw new AppError("VOICE_NOT_CONFIGURED", 422);
      if (channelScope({ kind }, cfg) !== "public" && channelCapability({ kind }, cfg) === "image") cfg.studioDefault = false;
      if (cfg.studioDefault) {
        const rows = await tx.modelProvider.findMany();
        for (const row of rows) if (row.id !== existing.id && channelCapability(row) === channelCapability({ kind }, cfg)) {
          const other = JSON.parse(row.config || "{}");
          if (other.studioDefault) await tx.modelProvider.update({ where: { id: row.id }, data: { config: JSON.stringify({ ...other, studioDefault: false }) } });
        }
      }
      if (input.isDefault) {
        if (["video", "animation"].includes(channelCapability({ kind }, cfg))) throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED", 422);
        if (!["openai", "gemini"].includes(kind)) throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED", 422);
        await tx.modelProvider.updateMany({ data: { isDefault: false } });
      }
      if (input.isPlanner) {
        if (channelCapability({ kind }, cfg) !== "language") throw new AppError("PLANNER_PROVIDER_UNSUPPORTED");
        if (!cfg.model?.trim()) throw new AppError("VISION_NOT_CONFIGURED", 422);
        await tx.modelProvider.updateMany({ data: { isPlanner: false } });
      }
      await tx.modelProvider.update({ where: { id: input.id }, data: { kind: input.kind, isActive: input.isActive, isDefault: input.scope && input.scope !== "public" ? false : input.isDefault, isPlanner: channelCapability({ kind }, cfg) === "language" ? input.isPlanner : false, priority: input.priority, displayName: input.displayName, creditCost: input.creditCost, costPerImage: input.costPerImage, config: JSON.stringify(cfg) } });
      return { audit: { provider: existing.name, keyChanged: Boolean(input.apiKey || input.accessKeyId || input.secretAccessKey), fields: Object.keys(input).filter(key => !["apiKey", "pexelsKey", "accessKeyId", "secretAccessKey", "reason"].includes(key)) } };
    }, prisma, "root");
    return Response.json(result);
  } catch (error) { return errorResponse(error); }
}

export async function PUT(req) {
  try {
    const auth = await requireAdmin(req, "root");
    if (auth.response) return auth.response;
    const input = await readJson(req, z.object({ ...reuseConnection, ...channelFields, ...visualSecrets,kind: kindSchema, displayName: z.string().trim().min(1).max(100), model: z.string().trim().min(1).max(128), chatModel: z.string().trim().max(128).default(""), apiKey: z.string().max(4096).default(""), baseURL: z.string().trim().max(500).default(""), creditCost: z.number().int().min(0).max(100000).default(18), costPerImage: z.number().min(0).max(1000).default(0), reason: z.string().min(3).max(500) }).strict(), 96 * 1024);
    if (!allowedProviderBaseURL(input.baseURL)) throw new AppError("PROVIDER_BASE_URL_INVALID");
    const probe = await preflightProvider(input, auth.user.id, req.headers.get("idempotency-key"));
    const result = await auditedOperation(auth.user.id, req.headers.get("idempotency-key"), "CREATE_PROVIDER", input, async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config', 0))::text`;
      const priority = (await tx.modelProvider.aggregate({ _max: { priority: true } }))._max.priority || 0;
      const config = { model: input.model, ...(input.chatModel ? { chatModel: input.chatModel } : {}), ...(input.baseURL ? { baseURL: normalizeBaseURL(input.baseURL) } : {}), ...(input.apiKey.trim() ? { apiKeyEnc: encryptSecret(input.apiKey.trim()) } : {}) };
      for (const field of ["studioCapability", "imageMode", "scope", "videoInputMode", "videoDurations", "videoReferenceMode", "videoApi", "videoParameters", "videoVariants", "videoFieldChoices", "voiceOptions", "videoPricing", "videoParamMode", "videoResolutionModels", "animationStyles", "animationStreaming", "animationApiFormat", "animationReasoningEffort", "animationPexels", "animationReviewFrames", "animationPricing", "animationMaxOutputTokens", "animationLimitOutput", "animationSupportsVision", "animationSupportsPromptCache", "animationSupportsWebSearch", "animationMinBalance"]) if (input[field] !== undefined) config[field] = input[field];
      if (input.pexelsKey && config.studioCapability === "animation") config.pexelsKeyEnc = encryptSecret(input.pexelsKey);
      if (config.animationPexels && !config.pexelsKeyEnc) throw new AppError("PEXELS_KEY_REQUIRED", 422);
      if (config.videoPricing && !pricedResolutions(config.videoPricing).length) delete config.videoPricing;
      await copyConnection(tx, input.reuseConnectionFrom, config);
      // 复制的连接只是默认值：表单里另填了地址或密钥时，以新填的为准。
      if (input.reuseConnectionFrom && input.baseURL) config.baseURL = normalizeBaseURL(input.baseURL);
      if (input.reuseConnectionFrom && input.apiKey.trim()) config.apiKeyEnc = encryptSecret(input.apiKey.trim());
      if (input.accessKeyId?.trim()) config.accessKeyIdEnc = encryptSecret(input.accessKeyId.trim());
      if (input.secretAccessKey?.trim()) config.secretAccessKeyEnc = encryptSecret(input.secretAccessKey.trim());
      if (input.kind === "volc-visual" && (!config.accessKeyIdEnc || !config.secretAccessKeyEnc)) throw new AppError(config.studioCapability === "upscale" ? "UPSCALE_NOT_CONFIGURED" : "SEGMENTATION_NOT_CONFIGURED", 422);
      if (config.studioCapability === "ocr" && !config.apiKeyEnc) throw new AppError("OCR_NOT_CONFIGURED", 422);
      if (config.studioCapability === "voice" && (!config.apiKeyEnc || !isDoubaoChannel(config))) throw new AppError("VOICE_NOT_CONFIGURED", 422);
      if (config.studioCapability==="voice" && !validSpeechDefaults(config.voiceOptions)) throw new AppError("VOICE_UNSUPPORTED",422);
      if (!validChannel(input.kind, config) || input.studioDefault) throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED", 422);
      assertProbed(input.kind, config, probe);
      assertVideoSettings(input.kind, config);
      if (input.scope === "language") await tx.modelProvider.updateMany({ data: { isPlanner: false } });
      const row = await tx.modelProvider.create({ data: { ...(config.studioCapability==="voice"?{isActive:false}:{}), isPlanner: input.scope === "language", name: `${input.kind}-${randomUUID().slice(0, 12)}`, kind: input.kind, displayName: input.displayName, priority: priority + 1, creditCost: input.creditCost, costPerImage: input.costPerImage, config: JSON.stringify(config) } });
      return { response: { id: row.id }, audit: { provider: row.name, kind: row.kind, displayName: row.displayName, keyConfigured: Boolean(input.apiKey || input.accessKeyId && input.secretAccessKey) } };
    }, prisma, "root");
    return Response.json(result, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

/** 测试连接：用指定通道发一张最小成本的 dry-run + 真实 1x1 图（验证 key/baseURL/model 全链路） */
export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.response) return auth.response;

  try {
    const { id, mode = "image" } = await req.json();
    const provider = await prisma.modelProvider.findUnique({ where: { id } });
    if (!provider) return new NextResponse("Provider not found", { status: 404 });

    if (channelCapability(provider) === "video") throw new AppError("VIDEO_TEST_USE_WORKSPACE", 422);
    const started = Date.now();
    if (channelCapability(provider) === "animation") {
      // 动画模型测试：发一次带工具的最小请求，确认地址、密钥、模型可用且会返回工具调用。
      const config = await studioConfig(prisma, provider.name, "animation", null, { pinned: true });
      await testAnimationChannel(config.animationChannel);
      return NextResponse.json({ ok: true, provider: provider.name, mode: "animation", durationMs: Date.now() - started });
    }

    if (channelCapability(provider) === "voice") throw new AppError("VOICE_PROBE_REQUIRED",422);
    if (mode === "planner" || channelCapability(provider) === "language") {
      const config = await studioConfig(prisma, provider.name, "language", null, { pinned: true });
      await vision(config, { instruction: "Return only the word OK.", messages: [{ role: "user", text: "Connection test" }], maxTokens: 8, signal: AbortSignal.timeout(30000) });
      return NextResponse.json({ ok: true, provider: provider.name, mode, durationMs: Date.now() - started });
    }
    if (["openai", "gemini", "dashscope", "volcengine", "minimax", "volc-visual", "fal"].includes(provider.kind)) {
      const capability = channelCapability(provider);
      const config = await studioConfig(prisma, provider.name, capability, null, { pinned: true });
      const image = await sharp({ create: { width: 512, height: 512, channels: 4, background: "white" } })
        .composite([{ input: await sharp({ create: { width: 128, height: 128, channels: 4, background: "red" } }).png().toBuffer(), left: 192, top: 192 }]).png().toBuffer();
      const signal = AbortSignal.timeout(180000);
      if (capability === "ocr") {
        const sample = await sharp(Buffer.from('<svg width="512" height="256"><rect width="512" height="256" fill="white"/><text x="40" y="150" font-size="72" fill="black">TEST 123</text></svg>')).png().toBuffer();
        const result = await recognizeText(config.ocrChannel, sample, signal);
        if (!result.text.includes("123")) throw new AppError("OCR_TEST_FAILED", 422);
      }
      else if (capability === "upscale") await upscaleVolcImage(config.upscaleChannel, image, { scale: 2 }, signal);
      else if (provider.kind === "volc-visual") await entityLabels(config.segmentChannel, image, signal);
      else if (capability === "segment") await segmentCloudImage(config.segmentChannel, image, { box: { left: 190, top: 190, width: 132, height: 132 } }, signal);
      else if (capability === "split") await splitCloudImage(config.splitChannel, image, { numLayers: 2 }, { signal });
      else await generateImage(config, { ...(config.imageMode !== "generate" ? { image } : {}), prompt: "A red square on a white background.", size: "1024x1024", signal });
      return NextResponse.json({ ok: true, provider: provider.name, durationMs: Date.now() - started });
    }
    throw new AppError("PROVIDER_CAPABILITY_UNSUPPORTED", 422);
  } catch (error) { return errorResponse(error); }
}
