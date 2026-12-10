import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { ANIMATION_RATIOS } from "@/lib/domain/studio/animation-templates";
import { animationSnapshot, createAnimationSession, listAnimationSessions, postAnimationMessage, stepAnimationSession } from "@/lib/domain/studio/animation-agent";

const sessionId = z.string().min(1).max(64);
const schemas = {
  create: z.object({ kind: z.enum(["html", "svg"]), name: z.string().trim().max(60).optional(), ratio: z.enum(ANIMATION_RATIOS), duration: z.number().int().min(1).max(120), prompt: z.string().trim().min(1).max(4000) })
    .strict().refine(value => value.kind === "html" || value.duration <= 60),
  message: z.object({ sessionId, text: z.string().trim().min(1).max(2000) }).strict(),
  step: z.object({ sessionId }).strict(),
};

async function authorize() {
  const user = await requireUser();
  assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
  return user;
}

/**
 * POST /api/animation/agent?action=create   新建工程（不调用模型）
 * POST /api/animation/agent?action=message  用户发言：回答提问或开启新版本
 * POST /api/animation/agent?action=step     推进一步：一次模型调用 + 执行工具
 * message 与 step 都返回最新的工程快照，客户端在 run.status 为 running 时继续调用 step。
 */
export async function POST(request) {
  try {
    const user = await authorize();
    const action = new URL(request.url).searchParams.get("action");
    if (!Object.hasOwn(schemas, action || "")) throw new AppError("INVALID_ACTION", 400);
    const data = await readJson(request, schemas[action]);
    if (action === "create") {
      await rateLimit("animation-create", user.id, 20, 3600);
      return Response.json(await createAnimationSession(user.id, data), { status: 201 });
    }
    if (action === "message") {
      await rateLimit("animation-message", user.id, 120, 3600);
      await postAnimationMessage(user.id, data.sessionId, data.text);
    } else {
      await rateLimit("animation-step", user.id, 600, 3600);
      await stepAnimationSession(user.id, data.sessionId);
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
    const id = new URL(request.url).searchParams.get("sessionId");
    const body = id ? await animationSnapshot(user.id, id) : { sessions: await listAnimationSessions(user.id) };
    return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
