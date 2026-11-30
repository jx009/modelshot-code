import { BaseAdapter } from "./base.js";
import { IMAGE_REQUEST_TIMEOUT_MS, imageFetch } from "../image-request.js";
import { GEMINI_ASPECT_RATIOS, imageSizeChoice } from "../../studio/image-size.js";

const DEFAULT_MODEL = "gemini-2.0-flash-preview-image-generation";
const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

// Gemini 的 error.status 映射到执行层重试策略能识别的 HTTP 状态：
// 429 可重试、4xx 立即失败、5xx 延后重试。
const ERROR_STATUS = {
  INVALID_ARGUMENT: 422, FAILED_PRECONDITION: 422, OUT_OF_RANGE: 422,
  PERMISSION_DENIED: 403, UNAUTHENTICATED: 401, NOT_FOUND: 404,
  RESOURCE_EXHAUSTED: 429, INTERNAL: 502, UNAVAILABLE: 503, DEADLINE_EXCEEDED: 504,
};
const BLOCKED_REASONS = ["SAFETY", "RECITATION", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"];

// 管理端可能填写根地址、带 /v1beta 的前缀，或整条生成地址。
export function geminiBaseURL(value) {
  const normalized = String(value || "").trim().replace(/\/+$/, "");
  if (!normalized) return DEFAULT_BASE_URL;
  return `${normalized.replace(/\/v1(?:beta)?(?:\/.*)?$/i, "")}/v1beta`;
}

export function geminiImageMime(bytes) {
  if (bytes?.[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes?.[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes?.[0] === 0x47 && bytes[1] === 0x49) return "image/gif";
  if (bytes?.[0] === 0x52 && bytes[1] === 0x49 && bytes?.[8] === 0x57) return "image/webp";
  return "image/png";
}

// auto 画幅按参考图比例就近取协议声明过的档位；没有参考图时按正方形。
export function geminiAspectRatio(choice, source) {
  if (choice?.ratio && choice.ratio !== "auto") return choice.ratio;
  const width = Number(source?.width), height = Number(source?.height);
  if (!(width > 0 && height > 0)) return "1:1";
  const target = Math.log(width / height);
  return GEMINI_ASPECT_RATIOS.reduce((best, ratio) => {
    const [w, h] = ratio.split(":").map(Number);
    const distance = Math.abs(target - Math.log(w / h));
    return distance < best.distance ? { ratio, distance } : best;
  }, { ratio: "1:1", distance: Infinity }).ratio;
}

function providerError(response, payload) {
  const detail = payload?.error;
  const code = typeof detail?.status === "string" ? detail.status : undefined;
  const status = ERROR_STATUS[code] || (response.status >= 500 ? 502 : response.status || 502);
  const error = new Error(detail?.message || payload?.message || response.statusText || "Gemini rejected the request");
  error.status = status;
  error.code = code;
  error.error = detail;
  return error;
}

export async function geminiGenerate({ baseURL, apiKey, model, prompt, images = [], aspectRatio = "1:1", imageSize = "1K", responseModalities = ["TEXT", "IMAGE"], signal, fetcher = imageFetch }) {
  if (!apiKey) throw Object.assign(new Error("GEMINI_API_KEY_REQUIRED"), { status: 503 });
  if (!model) throw Object.assign(new Error("GEMINI_MODEL_REQUIRED"), { status: 422 });
  const body = {
    contents: [{ role: "user", parts: [
      ...images.map(bytes => ({ inlineData: { mimeType: geminiImageMime(bytes), data: bytes.toString("base64") } })),
      { text: prompt },
    ] }],
    generationConfig: { responseModalities, imageConfig: { aspectRatio, imageSize } },
  };
  const response = await fetcher(`${geminiBaseURL(baseURL)}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", redirect: "error",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(IMAGE_REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(IMAGE_REQUEST_TIMEOUT_MS),
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { message: text.slice(0, 500) }; }
  if (!response.ok || payload?.error) throw providerError(response, payload);
  const candidate = payload.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const image = parts.find(part => part.inlineData?.data || part.fileData?.fileUri);
  if (!image) {
    const reason = payload.promptFeedback?.blockReason || candidate?.finishReason;
    const error = new Error(reason ? `Gemini returned no image (${reason})` : "Gemini returned no image");
    error.status = BLOCKED_REASONS.includes(reason) ? 422 : 502;
    error.code = reason || "EMPTY_PROVIDER_RESULT";
    throw error;
  }
  // 文档规定 inlineData；兼容网关也可能回 data URI 或图片地址，统一在这里归一。
  const inline = image.inlineData?.data || null;
  const value = inline || image.fileData.fileUri;
  const dataUri = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(value);
  const remote = /^https?:\/\//i.test(value);
  if (!inline && !dataUri && !remote) throw Object.assign(new Error("Gemini returned an unsupported image reference"), { status: 502, code: "INVALID_PROVIDER_TASK" });
  return {
    imageBase64: dataUri ? dataUri[1] : remote ? null : value,
    imageUrl: remote ? value : null,
    mimeType: image.inlineData?.mimeType || "image/png",
    text: parts.filter(part => typeof part.text === "string").map(part => part.text).join("\n"),
    finishReason: candidate?.finishReason || null,
    promptFeedback: payload.promptFeedback || null,
    raw: { model: payload.modelVersion || model },
  };
}

export class GeminiAdapter extends BaseAdapter {
  constructor(config = {}) {
    super("gemini", config);
    this.apiKey = config.apiKey || process.env.GOOGLE_GEMINI_API_KEY;
    this.baseURL = config.baseURL;
    this.model = config.model || DEFAULT_MODEL;
  }

  async generateTryOn({ garmentImage, modelRef, sceneRef, referenceImages = [], prompt, size = "1024x1024", signal }) {
    if (!garmentImage) throw new Error("garmentImage is required");
    if (!prompt) throw new Error("prompt is required");
    const images = [garmentImage, ...(modelRef ? [modelRef] : []), ...(sceneRef ? [sceneRef] : []), ...referenceImages.map(reference => reference.image)];
    const choice = imageSizeChoice(size);
    const result = await geminiGenerate({ baseURL: this.baseURL, apiKey: this.apiKey, model: this.model, prompt, images,
      aspectRatio: geminiAspectRatio(choice, null), imageSize: choice.resolution, signal });
    return { imageBase64: result.imageBase64, imageUrl: null, costUsd: 0.04, raw: result.raw };
  }

  async healthCheck() {
    if (!this.apiKey) return { ok: false, provider: "gemini", error: "missing api key" };
    try {
      const response = await imageFetch(`${geminiBaseURL(this.baseURL)}/models`, { redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "x-goog-api-key": this.apiKey, Accept: "application/json" } });
      return response.ok ? { ok: true, provider: "gemini" } : { ok: false, provider: "gemini", error: `HTTP ${response.status}` };
    } catch (error) { return { ok: false, provider: "gemini", error: error.message }; }
  }
}
