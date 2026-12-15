import { requireUser } from "@/lib/require-user";
import { AppError, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { capabilities } from "@/lib/domain/studio/providers";
import { prisma } from "@/lib/prisma";
export async function GET() {
  try {
    const user = await requireUser();
    const env = await getCreationEnv(user.id);
    if (env.CREATION_VIDEO_POLICY === "hidden") throw new AppError("CREATION_NOT_ENABLED", 403);
    const [caps, heartbeat] = await Promise.all([capabilities(), prisma.serviceHeartbeat.findUnique({ where: { id: "worker" }, select: { updatedAt: true } })]);
    const workerReady = Boolean(heartbeat && +heartbeat.updatedAt > Date.now() - 90000);
    const allowed = (kind, runs = false) => { try { assertCreationAccess(env, { kind, runs }); return true; } catch { return false; } };
    const videoEnabled = allowed('video', true) && workerReady && caps.tools.find(tool => tool.id === 'video')?.enabled;
    const animationEnabled = allowed('animation', true);
    return Response.json({ video: allowed('video'), motion: allowed('motion'), animation: allowed('animation'), workerReady, videoProvider: caps.videoProvider, videoDefaults: caps.videoDefaults,
      videoModels: caps.videoModels.map(model => ({ ...model, available: Boolean(videoEnabled) })), voiceModels: caps.voiceModels,
      animationModels: caps.animationModels.map(model => ({ ...model, available: Boolean(animationEnabled) })),
      // 单镜头的”润色描述”和”先生成首帧”分别使用后台语言模型与默认生图模型。
      planningAvailable: caps.planningAvailable, directorAvailable: allowed("video", true) && caps.planningAvailable && Boolean(caps.tools.find(tool => tool.id === "video")?.enabled), planningCost: caps.planningCost,
      tools: caps.tools.filter(tool => ["video", "motion-plan", "motion-render", "generate", "tts"].includes(tool.id)).map(tool => {
      const permitted = allowed(["video", "generate"].includes(tool.id) ? "video" : "motion", true);
      return { id: tool.id, available: permitted && tool.available && workerReady, cost: tool.cost, reason: !permitted ? "CREATION_NOT_ENABLED" : !workerReady ? "WORKER_UNAVAILABLE" : tool.reason };
    }) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
