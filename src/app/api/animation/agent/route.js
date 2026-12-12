import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { ANIMATION_RATIOS } from "@/lib/domain/studio/animation-templates";
import { animationVoiceLibrary } from "@/lib/domain/studio/animation-sound";
import { auditionVoice, narrateAnimation, animationFeedback, animationCatalog, animationStatement, animationSnapshot, controlAnimation, createAnimationSession, listAnimationSessions, postAnimationMessage, saveAnimationMix, stepAnimationSession } from "@/lib/domain/studio/animation-agent";

const sessionId = z.string().min(1).max(64);
const terms = z.string().regex(/^[a-f0-9]{64}$/);
const cursor = { sessionId, runId: sessionId, steps: z.number().int().nonnegative() };
const step = z.object(cursor).strict();
const control = { ...cursor, revision: z.number().int().positive() };
const voiceId = z.string().regex(/^[a-zA-Z0-9_.:-]{1,64}$/);
const sound = z.object({
  voice: z.discriminatedUnion("mode", [
    z.object({ mode:z.literal("auto") }).strict(), z.object({ mode:z.literal("off") }).strict(),
    z.object({ mode:z.literal("native"), id:voiceId }).strict(), z.object({ mode:z.literal("upload"), id:sessionId }).strict(),
    z.object({ mode:z.literal("library"), id:voiceId, provider:z.string().min(1).max(128), quote:terms, cost:z.number().int().min(0).max(1000000) }).strict(),
  ]),
  tone:z.enum(["auto","documentary","calm","curious","teacher","energy","warm","playful","custom"]), custom:z.string().trim().max(140).optional(),
  music:z.enum(["off","original","library","upload"]), trackId:sessionId.optional(), effects:z.boolean(), captions:z.enum(["off","outline","panel","top"]),
}).strict().refine(value => ["library","upload"].includes(value.music) === Boolean(value.trackId));
const schemas = {
  audition: z.object({ model:z.string().min(1).max(128), terms, sound, zh:z.boolean() }).strict(),
  create: z.object({ sound:sound.optional(), kind: z.enum(["html", "svg"]), name: z.string().trim().max(60).optional(), ratio: z.enum(ANIMATION_RATIOS), duration: z.number().int().min(1).max(120), prompt: z.string().trim().min(1).max(4000),
    direction: z.string().trim().max(360).optional(), style: z.string().max(64).optional(), model: z.string().min(1).max(128), terms, research: z.boolean().optional(), autoApprove: z.boolean().optional(), autoSound: z.boolean().optional(), nativeVoice: z.boolean().optional(), background: z.boolean().optional(), svg: z.string().trim().min(1).max(100000).optional(), pauseAt: z.number().int().min(1).max(1000000).optional() })
    .strict().refine(value => value.kind === "html" ? !value.svg : value.duration <= 60),
  message: z.object({ ...cursor, narration:z.array(z.string().trim().max(400)).min(1).max(12).optional(), sound:sound.optional(), background: z.boolean().optional(), text: z.string().trim().min(1).max(2000), approve: z.boolean().optional(), direction: z.string().trim().max(360).optional(), style: z.string().min(1).max(64).optional(), imageFrom: z.number().int().min(1).max(12).optional(), scene: z.number().int().min(1).max(12).optional(), restore: z.number().int().positive().optional() }).strict().refine(value => [value.approve, value.scene, value.restore].filter(Boolean).length <= 1 && (!value.imageFrom || value.scene) && (!(value.style || value.direction || value.narration || value.sound) || value.approve)),
  narrate: z.object({ ...cursor, terms }).strict(),
  feedback: z.object({ ...cursor, rating: z.number().int().min(1).max(5).optional(), favorite: z.boolean().optional(), share: z.boolean().optional() }).strict(),
  mix: z.object({ ...cursor, musicAsset:sessionId.nullable().optional(), speechAsset:sessionId.nullable().optional(), effects:z.boolean().optional(), originalMusic:z.boolean().optional(), scoreVolume: z.number().min(0).max(1).optional(), music: sessionId.nullable(), volume: z.number().min(0).max(1),
    captions: z.enum(["off", "outline", "panel", "top"]), scenes: z.array(z.object({
      narration: z.string().trim().max(400), voiceId: sessionId.nullable(), imageId: sessionId.nullable(),
      transition: z.enum(["slide", "fade", "cut"]),
    }).strict()).min(1).max(12) }).strict(),
  step, pause: step, resume: z.object({ ...control, terms: terms.optional(), skipVoice: z.boolean().optional(), skipReview: z.boolean().optional(), skipResearch: z.boolean().optional() }).strict(), cancel: z.object(control).strict(), settle: z.object(control).strict(),
};

async function authorize(runs = false) {
  const user = await requireUser();
  assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs });
  return user;
}

export async function POST(request) {
  try {
    const action = new URL(request.url).searchParams.get("action");
    if (!Object.hasOwn(schemas, action || "")) throw new AppError("INVALID_ACTION", 400);
    const user = await authorize(!["pause", "cancel", "feedback"].includes(action));
    const data = await readJson(request, schemas[action], action === "create" ? 512 * 1024 : 32768);
    if (action === "audition") {
      await rateLimit("animation-audition", user.id, 12, 3600);
      const key = request.headers.get("Idempotency-Key");
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", 400);
      return Response.json(await auditionVoice(user.id, data, key), { headers:{ "Cache-Control":"private, no-store" } });
    }
    if (action === "create") {
      await rateLimit("animation-create", user.id, 20, 3600);
      const key = request.headers.get("Idempotency-Key");
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", 400);
      return Response.json(await createAnimationSession(user.id, data, key), { status: 201 });
    }
    if (action === "feedback") {
      await rateLimit("animation-feedback", user.id, 100, 3600);
      const result = await animationFeedback(user.id, data);
      return Response.json({ ...await animationSnapshot(user.id, data.sessionId), ...result });
    }
    if (action === "narrate") {
      await rateLimit("animation-narrate", user.id, 20, 3600);
      await narrateAnimation(user.id, data);
    } else if (action === "mix") {
      await rateLimit("animation-mix", user.id, 60, 3600);
      await saveAnimationMix(user.id, data);
    } else if (action === "message") {
      await rateLimit("animation-message", user.id, 120, 3600);
      await postAnimationMessage(user.id, data);
    } else if (["pause", "resume", "cancel", "settle"].includes(action)) {
      await rateLimit("animation-control", user.id, 120, 3600);
      await controlAnimation(user.id, data, action);
    } else {
      await rateLimit("animation-step", user.id, 600, 3600);
      await stepAnimationSession(user.id, data);
    }
    return Response.json(await animationSnapshot(user.id, data.sessionId));
  } catch (error) { return errorResponse(error); }
}

/**
 * GET /api/animation/agent                 当前用户的工程列表
 * GET /api/animation/agent?sessionId=xxx   单个工程的快照
 */
export async function GET(request) {
  try {
    const user = await authorize();
    const query = new URL(request.url).searchParams;
    if (query.has("catalog")) return Response.json({ account: user.id, models: await animationCatalog(user.id), voices: await animationVoiceLibrary() }, { headers: { "Cache-Control": "private, no-store" } });
    const id = query.get("sessionId");
    if (query.has("statement")) {
      const version = Number(query.get("statement"));
      if (!id || id.length > 64 || !Number.isInteger(version) || version < 1 || version > 2147483647) throw new AppError("INVALID_INPUT", 422);
      await rateLimit("animation-statement", user.id, 240, 3600);
      return Response.json(await animationStatement(user.id, id, version), { headers: { "Cache-Control": "private, no-store" } });
    }
    const body = id ? await animationSnapshot(user.id, id) : { sessions: await listAnimationSessions(user.id) };
    return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
