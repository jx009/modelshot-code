import { requireUser } from "@/lib/require-user";
import { readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { studioConfig } from "@/lib/domain/studio/providers";
import { createAnimationSession, startAnimationRun, executeAnimationAgent, executeToolCall } from "@/lib/domain/studio/animation-agent";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSessionSchema = z.object({
  kind: z.enum(["html", "svg"]),
  name: z.string().min(1).max(200).optional(),
  ratio: z.string().optional(),
  duration: z.number().int().min(1).max(120).optional(),
  initialPrompt: z.string().min(1).max(4000)
}).strict();

const continueSchema = z.object({
  runId: z.string().min(1),
  userMessage: z.string().min(1).max(2000).optional()
}).strict();

const toolCallSchema = z.object({
  runId: z.string().min(1),
  toolName: z.string().min(1).max(100),
  toolArgs: z.record(z.any())
}).strict();

export async function POST(request) {
  try {
    const user = await requireUser();
    const env = await getCreationEnv(user.id);
    assertCreationAccess(env, { kind: "animation" });

    const url = new URL(request.url);
    const action = url.searchParams.get("action");

    if (action === "create") {
      await rateLimit("animation-create", user.id, 10, 3600);
      const data = await readJson(request, createSessionSchema);

      const config = await studioConfig(undefined, undefined, "animation", null);
      if (!config.animationChannel) throw new Error("ANIMATION_NOT_CONFIGURED");

      // 检查余额
      // const balance = await getUserBalance(user.id);
      // if (balance < config.animationChannel.animationMinBalance) throw new Error("INSUFFICIENT_BALANCE");

      const session = await createAnimationSession(user.id, data.kind, data.name, data.ratio, data.duration);
      const run = await startAnimationRun(session.id, user.id, data.initialPrompt);

      // 启动第一次 Agent 迭代
      const result = await executeAnimationAgent(run.id, user.id, config.animationChannel);

      return Response.json({
        sessionId: session.id,
        runId: run.id,
        version: run.version,
        response: result.response.content,
        toolCalls: result.toolCalls,
        usage: result.usage,
        creditsCharged: result.creditsCharged
      });
    }

    if (action === "continue") {
      await rateLimit("animation-continue", user.id, 60, 3600);
      const data = await readJson(request, continueSchema);

      const config = await studioConfig(undefined, undefined, "animation", null);
      if (!config.animationChannel) throw new Error("ANIMATION_NOT_CONFIGURED");

      const result = await executeAnimationAgent(data.runId, user.id, config.animationChannel, data.userMessage);

      return Response.json({
        response: result.response.content,
        toolCalls: result.toolCalls,
        usage: result.usage,
        creditsCharged: result.creditsCharged
      });
    }

    if (action === "tool") {
      const data = await readJson(request, toolCallSchema);
      const result = await executeToolCall(data.runId, user.id, data.toolName, data.toolArgs);
      return Response.json(result);
    }

    throw new Error("INVALID_ACTION");

  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("sessionId");

    if (!sessionId) {
      // 列出用户的所有动画会话
      const sessions = await prisma.animationSession.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          kind: true,
          name: true,
          currentVersion: true,
          createdAt: true,
          updatedAt: true
        }
      });
      return Response.json({ sessions });
    }

    // 获取特定会话详情
    const session = await prisma.animationSession.findUnique({
      where: { id: sessionId },
      include: {
        runs: {
          orderBy: { version: "desc" },
          take: 1,
          include: {
            files: {
              orderBy: { createdAt: "desc" }
            }
          }
        }
      }
    });

    if (!session || session.userId !== user.id) throw new Error("ANIMATION_SESSION_NOT_FOUND");

    const latestRun = session.runs[0];
    const files = latestRun?.files || [];

    // 构建文件快照：每个 path 取最新版本
    const fileMap = new Map();
    for (const file of files) {
      if (!fileMap.has(file.path)) {
        fileMap.set(file.path, file);
      }
    }

    const latestFiles = Array.from(fileMap.values()).filter(f => f.content.length > 0);

    return Response.json({
      session: {
        id: session.id,
        kind: session.kind,
        name: session.name,
        ratio: session.promptRatio,
        duration: session.promptDuration,
        currentVersion: session.currentVersion,
        messages: JSON.parse(session.messages || "[]")
      },
      run: latestRun ? {
        id: latestRun.id,
        version: latestRun.version,
        status: latestRun.status,
        tokenUsage: JSON.parse(latestRun.tokenUsage || "{}"),
        errorCode: latestRun.errorCode
      } : null,
      files: latestFiles.map(f => ({ path: f.path, mimeType: f.mimeType, size: f.content.length }))
    });

  } catch (error) {
    return errorResponse(error);
  }
}
