import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import sharp from "sharp";
import { geminiAspectRatio, geminiBaseURL, geminiImageMime } from "../../src/lib/ai/adapters/gemini.js";
import { generateImage, capabilities, resolveStudioConfig } from "../../src/lib/domain/studio/providers.js";
import { encryptSecret } from "../../src/lib/crypto.js";
import { CHANNEL_PRESETS, channelCapability, channelScope, validChannel } from "../../src/lib/studio/model-channels.js";
import { imageSizeError } from "../../src/lib/studio/image-size.js";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), download: vi.fn() }));
vi.mock("../../src/lib/infra/storage/download.js", () => ({ downloadProviderImage: mocks.download }));
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const config = { imageKind: "gemini", imageMode: "both", imageModel: "firefly-gpt-image-2", apiKey: "gemini-key", baseURL: "https://y.junlistudio.com" };
let png;
beforeAll(async () => { png = await sharp({ create: { width: 32, height: 18, channels: 4, background: "red" } }).png().toBuffer(); });
beforeEach(() => { vi.stubGlobal("fetch", mocks.fetch); mocks.fetch.mockReset(); mocks.download.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  [undefined, "https://generativelanguage.googleapis.com/v1beta"],
  ["https://y.junlistudio.com", "https://y.junlistudio.com/v1beta"],
  ["https://y.junlistudio.com/v1beta/", "https://y.junlistudio.com/v1beta"],
  ["https://y.junlistudio.com/v1beta/models/firefly-gpt-image-2:generateContent", "https://y.junlistudio.com/v1beta"],
  ["https://gateway.example/proxy/", "https://gateway.example/proxy/v1beta"],
])("normalizes Gemini base URL %s", (value, expected) => {
  expect(geminiBaseURL(value)).toBe(expected);
});

it("posts GenerateContent with inline references, aspect ratio and resolution", async () => {
  mocks.fetch.mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: "done" }, { inlineData: { mimeType: "image/png", data: png.toString("base64") } }] }, finishReason: "STOP" }] }));
  const signal = new AbortController().signal;
  expect(await generateImage(config, { image: png, references: [png], prompt: "A cat by the window", size: "16:9@2K", signal })).toEqual(png);
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  const [url, request] = mocks.fetch.mock.calls[0];
  expect(url).toBe("https://y.junlistudio.com/v1beta/models/firefly-gpt-image-2:generateContent");
  expect(request).toMatchObject({ method: "POST", redirect: "error", headers: { "x-goog-api-key": "gemini-key", "Content-Type": "application/json" } });
  const body = JSON.parse(request.body);
  expect(body.contents[0].role).toBe("user");
  expect(body.contents[0].parts).toHaveLength(3);
  expect(body.contents[0].parts.slice(0, 2)).toEqual([1, 2].map(() => ({ inlineData: { mimeType: "image/png", data: png.toString("base64") } })));
  expect(body.contents[0].parts[2]).toEqual({ text: "A cat by the window" });
  expect(body.generationConfig).toEqual({ responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "16:9", imageSize: "2K" } });
});

it("maps legacy sizes and auto aspect ratios onto protocol tiers", async () => {
  // A response body can be read once, so each of the two calls gets its own.
  mocks.fetch.mockImplementation(async () => json({ candidates: [{ content: { parts: [{ inlineData: { data: png.toString("base64") } }] } }] }));
  await generateImage(config, { prompt: "A scene", size: "1024x1536" });
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body).generationConfig.imageConfig).toEqual({ aspectRatio: "2:3", imageSize: "1K" });
  await generateImage(config, { image: png, prompt: "A scene", size: "auto@4K" });
  expect(JSON.parse(mocks.fetch.mock.calls[1][1].body).generationConfig.imageConfig).toEqual({ aspectRatio: "16:9", imageSize: "4K" });
  expect(geminiAspectRatio({ ratio: "auto" }, null)).toBe("1:1");
  expect(geminiImageMime(Buffer.from([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
});

it("accepts data URI and URL image results from compatible gateways", async () => {
  mocks.fetch.mockResolvedValueOnce(json({ candidates: [{ content: { parts: [{ inlineData: { data: `data:image/png;base64,${png.toString("base64")}` } }] } }] }));
  expect(await generateImage(config, { prompt: "A scene" })).toEqual(png);
  mocks.download.mockResolvedValueOnce(png);
  mocks.fetch.mockResolvedValueOnce(json({ candidates: [{ content: { parts: [{ inlineData: { data: "https://cdn.example/result.png" } }] } }] }));
  expect(await generateImage(config, { prompt: "A scene" })).toEqual(png);
  expect(mocks.download).toHaveBeenCalledWith("https://cdn.example/result.png");
});

it.each([
  [400, "INVALID_ARGUMENT", 422],
  [401, "UNAUTHENTICATED", 401],
  [403, "PERMISSION_DENIED", 403],
  [404, "NOT_FOUND", 404],
  [429, "RESOURCE_EXHAUSTED", 429],
  [500, "INTERNAL", 502],
  [503, "UNAVAILABLE", 503],
])("maps Gemini %s errors to retry-aware HTTP %s", async (httpStatus, status, expected) => {
  mocks.fetch.mockResolvedValue(json({ error: { code: httpStatus, status, message: "upstream detail" } }, httpStatus));
  await expect(generateImage(config, { prompt: "A scene" })).rejects.toMatchObject({ status: expected, code: status });
  expect(mocks.download).not.toHaveBeenCalled();
});

it("rejects blocked or empty responses without downloading anything", async () => {
  mocks.fetch.mockResolvedValueOnce(json({ candidates: [{ finishReason: "SAFETY" }] }));
  await expect(generateImage(config, { prompt: "A scene" })).rejects.toMatchObject({ status: 422, code: "SAFETY" });
  mocks.fetch.mockResolvedValueOnce(json({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }));
  await expect(generateImage(config, { prompt: "A scene" })).rejects.toMatchObject({ status: 422, code: "PROHIBITED_CONTENT" });
  mocks.fetch.mockResolvedValueOnce(json({ candidates: [] }));
  await expect(generateImage(config, { prompt: "A scene" })).rejects.toMatchObject({ status: 502, code: "EMPTY_PROVIDER_RESULT" });
});

it("rejects unsupported Gemini ratios before calling upstream", async () => {
  for (const size of ["1:4@1K", "8:1@2K", "4:1@4K", "1:8@1K"]) {
    expect(imageSizeError(config, size)).toBe("IMAGE_SIZE_UNSUPPORTED");
    await expect(generateImage(config, { prompt: "A scene", size })).rejects.toThrow("IMAGE_SIZE_UNSUPPORTED");
  }
  for (const size of ["1:1@2K", "16:9@1K", "21:9@4K", "1024x1024", "1024x1536"]) expect(imageSizeError(config, size)).toBeNull();
  expect(mocks.fetch).not.toHaveBeenCalled();
});

it("validates Gemini as a public image channel", () => {
  const preset = CHANNEL_PRESETS.find(item => item.kind === "gemini");
  expect(validChannel("gemini", preset)).toBe(true);
  expect(channelCapability({ kind: "gemini" }, preset)).toBe("image");
  expect(channelScope({ kind: "gemini" }, preset)).toBe("public");
  for (const change of [{ scope: "language" }, { studioCapability: "video" }, { studioCapability: "ocr" }, { imageMode: "split" }]) {
    expect(validChannel("gemini", { ...preset, ...change })).toBe(false);
  }
});

it("lists a configured Gemini channel for the home selector", async () => {
  vi.stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
  const preset = CHANNEL_PRESETS.find(item => item.kind === "gemini");
  const row = { name: "gemini-gw", kind: "gemini", displayName: "Gemini 图片", creditCost: 18, config: JSON.stringify({ ...preset, scope: "public", imageMode: "both", model: "firefly-gpt-image-2", apiKeyEnc: encryptSecret("gemini-secret") }) };
  const db = { systemConfig: { findUnique: async () => null }, modelProvider: { findMany: async () => [row] }, studioToolConfig: { findMany: async () => [] } };
  const selected = resolveStudioConfig([row], [], "gemini-gw", "image", "generate", { pinned: true, imageOnly: true });
  expect(selected).toMatchObject({ imageKind: "gemini", imageModel: "firefly-gpt-image-2", apiKey: "gemini-secret" });
  const caps = await capabilities(db, selected, undefined, { imageOnly: true });
  expect(caps.imageModels).toEqual([expect.objectContaining({ id: "gemini-gw", maxReferenceImages: 3, prices: { "1024x1024": 18, "1024x1536": 18, "1536x1024": 18 } })]);
  expect(caps.tools.find(tool => tool.id === "generate").available).toBe(true);
  expect(caps.tools.find(tool => tool.id === "edit").available).toBe(true);
  expect(mocks.fetch).not.toHaveBeenCalled();
});
