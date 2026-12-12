// Shared, credential-free channel metadata for the administrator and workbench.
import { VIDEO_KINDS, VIDEO_PROTOCOLS, VIDEO_DURATIONS } from "../video/model-protocols.js";
import { gptBestApi, validVideoParameters } from "../video/gptbest-catalog.js";
import { RESOLUTIONS } from "../video/pricing.js";

export const STUDIO_KINDS = ["openai", "gemini", "dashscope", "volcengine", "minimax", "volc-visual", "fal", "zzshu", "gptbest", "iagent"];
export const CHANNEL_CAPABILITIES = ["image", "video", "segment", "split", "language", "animation", "ocr", "upscale", "voice"];
// 语音合成（TTS）：OpenAI 兼容 /v1/audio/speech。路径由代码决定，模型与音色由管理员配置。
export const VOICE_KINDS = ["openai", "gptbest"];
export const CHANNEL_PRESETS = [
  { label: "火山方舟 · 视频生成", kind: "volcengine", studioCapability: "video", scope: "public", model: "", baseURL: "https://ark.cn-beijing.volces.com/api/v3", creditCost: 30 },
  { label: "第三方 · OpenAI Videos 兼容", kind: "openai", studioCapability: "video", scope: "public", model: "", baseURL: "", videoInputMode: "both", videoDurations: [4, 8, 12], creditCost: 30 },
  { label: "吱吱鼠 · Seedance 视频生成", kind: "zzshu", studioCapability: "video", scope: "public", model: "官转SD2.5-30图版-480P", baseURL: "https://sub.zzshu.cc/v1", videoInputMode: "both", videoDurations: [5], videoReferenceMode: "reference_images", creditCost: 30 },
  { label: "GPT-Best · 视频生成", kind: "gptbest", studioCapability: "video", scope: "public", model: "", baseURL: "", videoApi: "unified-seedance", videoInputMode: "both", videoDurations: [5, 10], creditCost: 30 },
  { label: "百炼万相 · 文生视频", kind: "dashscope", studioCapability: "video", scope: "public", model: "wan2.6-t2v", baseURL: "https://dashscope.aliyuncs.com/api/v1", videoInputMode: "text", videoDurations: [5, 10, 15], creditCost: 30 },
  { label: "百炼万相 · 图生视频", kind: "dashscope", studioCapability: "video", scope: "public", model: "wan2.6-i2v", baseURL: "https://dashscope.aliyuncs.com/api/v1", videoInputMode: "image", videoDurations: [5, 10, 15], creditCost: 30 },
  { label: "阿里百炼 · Qwen 图像编辑", kind: "dashscope", studioCapability: "image", imageMode: "edit", model: "qwen-image-edit-max", baseURL: "https://dashscope.aliyuncs.com" },
  { label: "阿里百炼 · Qwen 生成与编辑", kind: "dashscope", studioCapability: "image", imageMode: "both", model: "qwen-image-2.0-pro", baseURL: "https://dashscope.aliyuncs.com" },
  { label: "火山方舟 · Seedream", kind: "volcengine", studioCapability: "image", imageMode: "both", model: "", baseURL: "https://ark.cn-beijing.volces.com/api/v3" },
  { label: "MiniMax · Image-01 文生图", kind: "minimax", studioCapability: "image", scope: "public", imageMode: "generate", model: "image-01", baseURL: "https://api.minimax.cn/v1" },
  { label: "Gemini 协议 · 生成与编辑", kind: "gemini", studioCapability: "image", imageMode: "both", model: "", baseURL: "https://y.junlistudio.com" },
  { label: "火山智能视觉 · EntitySegment 物体分割", kind: "volc-visual", studioCapability: "segment", scope: "tool", model: "entity_seg", baseURL: "https://visual.volcengineapi.com" },
  { label: "fal · SAM 3 物体分割", kind: "fal", studioCapability: "segment", model: "fal-ai/sam-3/image", baseURL: "https://fal.run" },
  { label: "fal · Qwen 图层拆分", kind: "fal", studioCapability: "split", model: "fal-ai/qwen-image-layered", baseURL: "https://fal.run" },
  { label: "OpenAI 兼容 · 生成与编辑", kind: "openai", studioCapability: "image", imageMode: "both", model: "", baseURL: "" },
  { label: "火山方舟 · OCR 文字识别", kind: "volcengine", studioCapability: "ocr", scope: "tool", model: "", baseURL: "https://ark.cn-beijing.volces.com/api/v3", creditCost: 1 },
  { label: "火山智能视觉 · 图片超分 2×", kind: "volc-visual", studioCapability: "upscale", scope: "tool", model: "lens_vida_nnsr", baseURL: "https://visual.volcengineapi.com", creditCost: 4 },
  { label: "OpenAI 兼容 · OCR 文字识别", kind: "openai", studioCapability: "ocr", scope: "tool", model: "", baseURL: "https://api.openai.com/v1", creditCost: 1 },
  { label: "OpenAI 兼容 · 语音合成（旁白配音）", kind: "openai", studioCapability: "voice", scope: "tool", model: "", baseURL: "", voiceOptions: { voices: [{ id: "alloy", label: "默认音色" }] }, creditCost: 2 },
  { label: "GPT-Best · 语音合成（旁白配音）", kind: "gptbest", studioCapability: "voice", scope: "tool", model: "", baseURL: "", voiceOptions: { voices: [{ id: "alloy", label: "默认音色" }] }, creditCost: 2 },
  { label: "OpenAI 兼容 · 动画模型（SVG / HTML）", kind: "openai", studioCapability: "animation", scope: "public", model: "", baseURL: "", animationMaxOutputTokens: 16000, animationSupportsVision: true, animationSupportsPromptCache: false, animationSupportsWebSearch: false },
];

function inferFalCapability(config = {}) {
  // Older installations created fal channels before the capability selector
  // was added. Keep those records usable by deriving the capability from the
  // official model id until an administrator saves them again.
  const model = String(config.model || "").toLowerCase();
  if (model.includes("sam-3") || model.includes("sam3")) return "segment";
  if (model.includes("qwen-image-layered") || model.includes("image-layered")) return "split";
  return null;
}

export function channelCapability(row, config = JSON.parse(row.config || "{}")) {
  const kind = row.kind || row.name;
  if (kind === "volc-visual") return config.studioCapability || "segment";
  if (config.studioCapability === "animation") return "animation";
  return config.studioCapability || (kind === "fal" ? inferFalCapability(config) : STUDIO_KINDS.includes(kind) ? "image" : null);
}

// EntitySegment's label map supports both selecting one object and exporting
// every entity. Reuse the same channel and credentials for both operations.
export function supportsChannelCapability(row, capability, config = JSON.parse(row.config || "{}")) {
  return channelCapability(row, config) === capability || (row.kind || row.name) === "volc-visual" && channelCapability(row, config) === "segment" && capability === "split";
}

export function supportsImageTask(config, task) {
  if ((config.imageKind || config.kind) === "minimax") return task === "generate";
  const mode = config.imageMode || "both";
  return mode === "both" || mode === task;
}

export function channelScope(row, config = JSON.parse(row.config || "{}")) {
  if ((row.kind || row.name) === "volc-visual" || ["ocr", "upscale", "voice"].includes(channelCapability(row, config))) return "tool";
  if (channelCapability(row, config) === "language") return "language";
  return config.scope || (channelCapability(row, config) === "video" || channelCapability(row, config) === "image" && supportsImageTask(config, "generate") ? "public" : "tool");
}

export function toolRouting(tool, row) {
  return {
    mode: tool.dependency === "image" ? "inherit" : tool.dependency === "local" ? "code" : tool.dependency === "vision" ? "language" : tool.dependency === "split" ? "dedicated" : "service",
    channelName: tool.dependency === "split" ? row?.channelName || null : null,
    segmentMode: row?.channelName && tool.preview === "segment" ? "dedicated" : "default",
    segmentChannelName: tool.preview === "segment" ? row?.channelName || null : null,
    ...row?.routing,
    ...(["ocr", "upscale"].includes(tool.dependency) ? { mode: "dedicated", channelName: row?.routing?.channelName || row?.channelName || null } : {}),
    ...(row?.routing?.segmentMode === "local" ? { segmentMode: "default", segmentChannelName: null } : {}),
  };
}

export function validChannel(kind, config) {
  if (!STUDIO_KINDS.includes(kind)) return !config.studioCapability;
  const capability = channelCapability({ kind }, config);
  if (!CHANNEL_CAPABILITIES.includes(capability)) return false;
  // Gemini 通道只承载生图协议，不能复用为语言 / 视频 / 工具能力。
  if (kind === "gemini") return capability === "image" && ["both", "generate", "edit"].includes(config.imageMode || "both") && (!config.scope || ["public", "tool"].includes(config.scope)) && (config.scope !== "public" || supportsImageTask(config, "generate"));
  if (capability === "voice") return VOICE_KINDS.includes(kind) && config.scope === "tool" && Boolean(config.model?.trim()) && validVoiceOptions(config.voiceOptions);
  if (["zzshu", "gptbest"].includes(kind) && capability !== "video") return false;
  if (kind === "minimax") return capability === "image" && config.scope === "public" && config.imageMode === "generate" && config.model === "image-01";
  if (kind === "volc-visual") return config.scope === "tool" && (capability === "segment" && config.model === "entity_seg" || capability === "upscale" && config.model === "lens_vida_nnsr");
  if (kind === "fal") return ["segment", "split"].includes(capability) && /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_/-]+$/.test(config.model || "") && !config.model.includes("..");
  if (capability === "language") return config.scope === "language";
  if (capability === "video") return VIDEO_KINDS.includes(kind) && (!config.scope || config.scope === "public") && Boolean(config.model?.trim() || Object.keys(config.videoResolutionModels || {}).length)
    && (kind !== "gptbest" || Boolean(gptBestApi(config.videoApi)) && (!config.videoParameters || validVideoParameters(config.videoParameters)))
    && (kind !== "openai" || Boolean(config.baseURL?.trim()))
    && (!config.videoInputMode || ["text", "image", "both"].includes(config.videoInputMode))
    && (!config.videoParamMode || ["text", "body"].includes(config.videoParamMode))
    && (!config.videoResolutionModels || Object.keys(config.videoResolutionModels).length > 0 && Object.entries(config.videoResolutionModels).every(([tier, model]) => RESOLUTIONS.includes(tier) && typeof model === "string" && model.trim().length > 0))
    && (!config.videoReferenceMode || kind === "zzshu" && ["first_frame", "reference_images"].includes(config.videoReferenceMode))
    && (!config.videoDurations || Array.isArray(config.videoDurations) && config.videoDurations.length > 0 && config.videoDurations.length <= VIDEO_DURATIONS.length
      && new Set(config.videoDurations).size === config.videoDurations.length && config.videoDurations.every(value => (kind === "openai" ? VIDEO_PROTOCOLS.openai.durations : VIDEO_DURATIONS).includes(value)));
  if (capability === "ocr") return ["openai", "volcengine"].includes(kind) && config.scope === "tool" && Boolean(config.model?.trim());
  if (capability === "animation") return kind === "openai" && config.scope === "public" && Boolean(config.model?.trim()) && Boolean(config.baseURL?.trim())
    && Number.isInteger(config.animationMinBalance) && config.animationMinBalance >= 0 && config.animationMinBalance <= 10000
    && config.animationPricing && typeof config.animationPricing.inputTokensPer1M === "number" && typeof config.animationPricing.cachedInputTokensPer1M === "number" && typeof config.animationPricing.outputTokensPer1M === "number"
    && typeof config.animationMaxOutputTokens === "number" && config.animationMaxOutputTokens >= 1000;
  return capability === "image" && ["both", "generate", "edit"].includes(config.imageMode || "both") && (!config.scope || ["public", "tool"].includes(config.scope)) && (config.scope !== "public" || supportsImageTask(config, "generate"));
}

const VOICE_ID = /^[a-zA-Z0-9_.:-]{1,64}$/;
export function validVoiceOptions(options) {
  const voices = options?.voices;
  return Array.isArray(voices) && voices.length >= 1 && voices.length <= 30
    && voices.every(voice => VOICE_ID.test(voice?.id || "") && typeof voice.label === "string" && voice.label.trim().length > 0 && voice.label.length <= 40)
    && new Set(voices.map(voice => voice.id)).size === voices.length;
}

export function voiceChannelReady(channel) {
  return Boolean(VOICE_KINDS.includes(channel?.kind) && channel.apiKey && channel.model && channel.baseURL && validVoiceOptions(channel.voiceOptions));
}

export function segmentChannelReady(channel) {
  return channel?.kind === "volc-visual" ? Boolean(channel.model === "entity_seg" && channel.accessKeyId && channel.secretAccessKey) : Boolean(channel?.kind === "fal" && channel.apiKey);
}

export function ocrChannelReady(channel) {
  return Boolean(["openai", "volcengine"].includes(channel?.kind) && channel.apiKey && channel.model);
}

export function upscaleChannelReady(channel) {
  return Boolean(channel?.kind === "volc-visual" && channel.model === "lens_vida_nnsr" && channel.accessKeyId && channel.secretAccessKey);
}

export function splitChannelReady(channel) {
  return channel?.kind === "volc-visual" ? segmentChannelReady(channel) : Boolean(channel?.kind === "fal" && channel.apiKey);
}

// ROOT configures trusted upstreams, including self-hosted HTTP gateways.
// This validates configuration syntax; never use it for user-supplied media URLs.
export function allowedProviderBaseURL(value) {
  if (!value) return true;
  try {
    const normalized = value.trim();
    if (!/^https?:\/\//i.test(normalized) || /[\s\\]/.test(normalized)) return false;
    const url = new URL(normalized);
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
