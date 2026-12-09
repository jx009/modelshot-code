import { z } from "zod";
import { IMAGE_SIZES } from "./image-size.js";
import { imageCreditCost } from "./image-pricing.js";
import { commerceSchema } from "../commerce/schema.js";
import { TOOLS, getTool } from "./tool-catalog.js";
import { ADJUSTMENT_KEYS } from "./adjustments.js";
import { IMAGE_REFERENCE_ROLES } from "./image-references.js";
import { motionSchema, videoDocumentSchema, videoMediaSchema, videoRatios, videoDurationSchema, MOTION_SCENARIOS, directorProposalSchema, directorQuestionsSchema } from "../video/schema.js";
import { RESOLUTIONS } from "../video/pricing.js";

export { TOOLS, getTool } from "./tool-catalog.js";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const positive = z.number().int().min(1).max(8192);
const edgePadding = z.number().int().min(0).max(1024);
const boundsSchema = z.object({ left: z.number().int().min(0).max(8192), top: z.number().int().min(0).max(8192), width: positive, height: positive }).strict();
export const adjustmentsSchema = z.object(Object.fromEntries(ADJUSTMENT_KEYS.map(key => [key, z.number().min(-100).max(100).optional()]))).strict();
export const paramsSchema = z.object({
  referenceRoles: z.array(z.enum(IMAGE_REFERENCE_ROLES)).max(3).optional(),
  prompt: z.string().trim().max(4000).default(""),
  size: z.enum(IMAGE_SIZES).default("1024x1024"),
  scale: z.union([z.literal(2), z.literal(4)]).default(2),
  rect: z.object({ left: z.number().int().min(0).max(8192), top: z.number().int().min(0).max(8192), width: positive, height: positive }).strict().optional(),
  cropShape: z.enum(["rectangle", "ellipse", "triangle", "heart", "grid"]).default("rectangle"),
  cropGrid: z.object({ x: z.array(z.number().min(.01).max(.99)).max(4), y: z.array(z.number().min(.01).max(.99)).max(4) }).strict().refine(grid => [grid.x, grid.y].every(cuts => cuts.every((value, index) => !index || value > cuts[index - 1])), "INVALID_CROP_GRID").optional(),
  padding: z.union([
    z.number().int().min(32).max(1024),
    z.object({ left: edgePadding, right: edgePadding, top: edgePadding, bottom: edgePadding }).strict()
      .refine(value => value.left + value.right + value.top + value.bottom >= 32, "EXPANSION_REQUIRED"),
  ]).default(256),
  dx: z.number().int().min(-8192).max(8192).default(100),
  dy: z.number().int().min(-8192).max(8192).default(0),
  moveSource: boundsSchema.extend({ rotation: z.number().min(-360).max(360).default(0) }).optional(),
  moveTarget: boundsSchema.extend({ rotation: z.number().min(-360).max(360).default(0) }).optional(),
  selectionMode: z.enum(["mask", "object", "region"]).default("mask"),
  editPadding: z.number().min(0.05).max(0.5).default(0.25),
  preserveOutside: z.boolean().optional(),
  feather: z.number().int().min(0).max(32).optional(),
  duration: videoDurationSchema.default(5),
  ratio: z.enum(videoRatios).optional(),
  videoVariant: id.optional(),
  // 输出清晰度。官方按分辨率分档计价，报价与扣费都以这个值为准。
  resolution: z.enum(RESOLUTIONS).optional(),
  motion: motionSchema.optional(),
  media: z.array(videoMediaSchema).max(50).optional(),
  videoFields: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), z.string().max(1000)).refine(value => Object.keys(value).length <= 12).optional(),
  numLayers: z.number().int().min(2).max(8).default(4),
  voice: z.string().regex(/^[a-zA-Z0-9_.:-]{1,64}$/).optional(),
  scenario: z.enum(MOTION_SCENARIOS).optional(),
  newText: z.string().trim().max(1000).optional(),
  language: z.enum(["zh", "en", "ja", "ko", "fr", "de", "es", "pt", "ru", "th"]).optional(),
  focusPoints: z.array(z.object({ id, x: z.number().min(0).max(1), y: z.number().min(0).max(1), label: z.string().trim().min(1).max(100) }).strict()).min(1).max(10).optional(),
}).strict();
export const jobSchema = z.object({ origin: z.enum(["chat", "canvas"]).optional(), expectedCost: z.number().int().min(0).max(200000).optional(), tool: z.enum(TOOLS.map(tool => tool.id)), provider: id.optional(), documentId: id, documentVersion: z.number().int().positive(), targetId: id.optional(), assetId: id.optional(), maskId: id.optional(), moveBundle: z.object({ objectAssetId: id, holeAssetId: id, bounds: boundsSchema }).strict().optional(), referenceAssetIds: z.array(id).max(2).optional(), sectionId: id.optional(), sectionAttempt: z.number().int().min(0).max(50).optional(), params: paramsSchema.prefault({}) }).strict().superRefine((data, ctx) => {
  const tool = getTool(data.tool);
  if (data.params.referenceRoles && (tool.dependency !== "image" || data.params.referenceRoles.length !== (data.assetId ? 1 : 0) + (data.referenceAssetIds?.length || 0))) ctx.addIssue({ code: "custom", message: "IMAGE_REFERENCE_ROLES_INVALID" });
  if (tool.clientOnly) ctx.addIssue({ code: "custom", message: "LOCAL_TOOL_ONLY" });
  if (data.tool === "text-edit" && !data.params.newText) ctx.addIssue({ code: "custom", message: "REPLACEMENT_TEXT_REQUIRED" });
  if (data.tool === "translate" && !data.params.language) ctx.addIssue({ code: "custom", message: "LANGUAGE_REQUIRED" });
  if (data.tool === "merge" && !data.referenceAssetIds?.length) ctx.addIssue({ code: "custom", message: "REFERENCES_REQUIRED" });
  if (data.tool === "focus" && (data.referenceAssetIds?.length || 0) > 1) ctx.addIssue({ code: "custom", message: "TOO_MANY_FOCUS_REFERENCES" });
  if (data.tool === "focus" && !data.params.focusPoints?.length) ctx.addIssue({ code: "custom", message: "FOCUS_POINTS_REQUIRED" });
  if (data.moveBundle && data.tool !== "move") ctx.addIssue({ code: "custom", message: "INVALID_MOVE_BUNDLE" });
  if (tool.source && !data.assetId) ctx.addIssue({ code: "custom", message: "SOURCE_REQUIRED", path: ["assetId"] });
  if (data.params.selectionMode === "region" && (data.tool !== "move" || !data.params.moveSource || !data.params.moveTarget)) ctx.addIssue({ code: "custom", message: "MOVE_REGIONS_REQUIRED" });
  if (data.params.selectionMode === "region" && data.params.moveSource && data.params.moveTarget && JSON.stringify(data.params.moveSource) === JSON.stringify(data.params.moveTarget)) ctx.addIssue({ code: "custom", message: "MOVE_DESTINATION_REQUIRED" });
  if (tool.mask && !data.maskId && !(data.tool === "move" && data.params.selectionMode === "region")) ctx.addIssue({ code: "custom", message: "MASK_REQUIRED", path: ["maskId"] });
  if (data.tool === "crop" && !data.params.rect) ctx.addIssue({ code: "custom", message: "CROP_REQUIRED", path: ["params"] });
  if (["generate", "edit", "inpaint", "motion-plan", "focus", "merge"].includes(data.tool) && !data.params.prompt || data.tool === "video" && !data.params.prompt && !data.assetId && !data.params.media?.length) ctx.addIssue({ code: "custom", message: "PROMPT_REQUIRED", path: ["params", "prompt"] });
  if (data.tool === "motion-render" && !data.params.motion) ctx.addIssue({ code: "custom", message: "MOTION_REQUIRED" });
  if (data.tool === "tts" && (!data.params.prompt || data.params.prompt.length > 400 || !data.params.voice)) ctx.addIssue({ code: "custom", message: "VOICEOVER_TEXT_REQUIRED", path: ["params", "prompt"] });
  if (data.tool !== "tts" && data.params.voice) ctx.addIssue({ code: "custom", message: "INVALID_VOICE_TOOL" });
  if (data.tool !== "motion-plan" && data.params.scenario) ctx.addIssue({ code: "custom", message: "INVALID_MOTION_TOOL" });
  if (!["motion-plan", "motion-render"].includes(data.tool) && data.params.motion || !["video", "motion-plan", "motion-render"].includes(data.tool) && data.params.media) ctx.addIssue({ code: "custom", message: "INVALID_MOTION_TOOL" });
  if (data.tool !== "video" && data.params.videoFields) ctx.addIssue({ code: "custom", message: "VIDEO_FIELDS_INVALID" });
  if (data.tool !== "video" && data.params.videoVariant) ctx.addIssue({ code: "custom", message: "VIDEO_VARIANT_UNSUPPORTED" });
});

const layer = z.object({
  id, type: z.enum(["image", "text", "video"]), name: z.string().max(160), assetId: id.optional(),
  x: z.number().finite().min(-100000).max(100000), y: z.number().finite().min(-100000).max(100000), width: z.number().min(1).max(8192), height: z.number().min(1).max(8192),
  rotation: z.number().finite().min(-360).max(360).default(0), visible: z.boolean().default(true), opacity: z.number().min(0).max(1).default(1),
  pixelWidth: positive.optional(), pixelHeight: positive.optional(), text: z.string().max(8000).optional(), fontSize: z.number().min(8).max(512).optional(), fill: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), sourceJobId: id.optional(),
  textKind: z.enum(["prompt"]).optional(), ocrJobId: id.optional(),
  videoDocumentId: id.optional(),
  sourceLayerIds: z.array(id).max(50).optional(), sourceAssetIds: z.array(id).max(50).optional(),
  posterAssetId: id.optional(), duration: z.number().finite().min(0).max(1800).optional(),
  groupId: id.optional(), layerRole: z.enum(["background", "object", "decomposed"]).optional(), repairJobId: id.optional(),
  selectionGroup: id.optional(), locked: z.boolean().optional(), adjustments: adjustmentsSchema.optional(),
}).strict();
export const contentSchema = z.object({
  schemaVersion: z.literal(1), layers: z.array(layer).max(1000),
  commerce: commerceSchema.optional(),
  video: videoDocumentSchema.optional(),
  composer: z.object({ size: z.enum(IMAGE_SIZES).optional(), provider: z.string().trim().min(1).max(128).optional(), text: z.string().max(4000).default(""), fixedPrompt: z.string().max(2000).default(""), referenceIds: z.array(id).max(3).default([]), referenceRoles: z.record(id, z.enum(IMAGE_REFERENCE_ROLES)).refine(value => Object.keys(value).length <= 3).optional(), outputCount: z.number().int().min(1).max(4).default(1) }).strict().optional(),
  // type / proposal / questions 只用于视频工作台的智能导演：方案卡片与可点选的追问。
  messages: z.array(z.object({ id, role: z.enum(["user", "assistant"]), text: z.string().max(8000), assetId: id.optional(), type: z.enum(["ask", "proposal"]).optional(), proposal: directorProposalSchema.optional(), questions: directorQuestionsSchema.optional() }).strict()).max(20000),
  jobs: z.array(id).max(100),
  appliedJobs: z.array(id).max(20000).default([]),
  taskPositions: z.record(id, z.object({ x: z.number().finite().min(-100000).max(100000), y: z.number().finite().min(-100000).max(100000) }).strict()).refine(value => Object.keys(value).length <= 1000).optional(),
  plan: z.object({ id, provider: id.nullable().optional(), expectedCosts: z.array(z.number().int().min(0).max(200000)).max(4).optional(), referenceAssetIds: z.array(id).max(2).optional(), referenceRoles: z.array(z.enum(IMAGE_REFERENCE_ROLES)).max(3).optional(), serverRunId: id.optional(), summary: z.string().max(1000), steps: z.array(z.object({ tool: z.enum(TOOLS.map(t => t.id)), params: paramsSchema, explanation: z.string().max(500) }).strict()).min(1).max(4), credits: z.number().int().nonnegative(), attempt: z.number().int().min(0).max(100).default(0), index: z.number().int().min(0).max(4), targetId: id.nullable(), activeJob: id.nullable(), status: z.enum(["ready", "running", "paused", "complete"]) }).strict().nullable().optional(),
}).strict().superRefine((content, ctx) => {
  if (content.video && content.commerce) ctx.addIssue({ code: "custom", message: "DOCUMENT_KIND_CONFLICT" });
  if (new Set(content.layers.map(l => l.id)).size !== content.layers.length) ctx.addIssue({ code: "custom", message: "DUPLICATE_LAYER" });
  for (const l of content.layers) if (l.type !== "text" && !l.assetId) ctx.addIssue({ code: "custom", message: "ASSET_REQUIRED" });
});
export const documentSchema = z.object({ saveKey: id.optional(), copyFromId: id.optional(), id: id.optional(), version: z.number().int().positive().optional(), createKey: id.optional(), nameSource: z.enum(["manual", "prompt", "upload", "fallback"]).optional(), name: z.string().trim().min(1).max(100), content: contentSchema }).strict();
export const planSchema = z.object({ summary: z.string().max(1000), steps: z.array(z.object({ tool: z.enum(["generate", "edit", "expand", "upscale", "describe", "split", "remove-bg", "ocr", "video"]), params: paramsSchema, explanation: z.string().max(500) }).strict()).min(1).max(4) }).strict();

export function validatePlan(value, available, hasImage, costs = {}) {
  const plan = planSchema.parse(value);
  for (const [index, step] of plan.steps.entries()) {
    const tool = getTool(step.tool);
    if (!available.includes(step.tool) || tool.source && !hasImage || ["generate", "edit", "video"].includes(step.tool) && !step.params.prompt) throw new Error("INVALID_AGENT_PLAN");
    if (["describe", "ocr", "video"].includes(step.tool) && index !== plan.steps.length - 1) throw new Error("INVALID_AGENT_PLAN");
    if (!["describe", "ocr", "video"].includes(step.tool)) hasImage = true;
  }
  return { ...plan, credits: plan.steps.reduce((sum, step) => sum + imageCreditCost(typeof costs[step.tool] === "number" ? { cost: costs[step.tool] } : costs[step.tool] || getTool(step.tool), step.params.size, 0), 0) };
}
