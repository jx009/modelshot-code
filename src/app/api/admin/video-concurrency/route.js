import { requireAdmin } from "@/lib/admin-auth";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { auditedOperation } from "@/lib/domain/identity/admin-operation";
import {
  liveVideoSteps, lockVideoAdmission, saveVideoLimits, videoLimits, videoLimitUpdate,
} from "@/lib/domain/studio/animation-capacity";
import { VIDEO_LANES } from "@/lib/video/concurrency";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  try {
    const { config } = await videoLimits(prisma);
    const live = await liveVideoSteps(prisma);
    const active = Object.fromEntries(VIDEO_LANES.map(lane => [lane, live.filter(step => step.lane === lane).length]));
    active.total = live.length;
    return Response.json({ config, active, canManage:auth.user.role === "root" },
      { headers:{ "Cache-Control":"private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request) {
  const auth = await requireAdmin(request, "root");
  if (auth.response) return auth.response;
  try {
    const input = await readJson(request, videoLimitUpdate);
    const action = input.id ? "UPDATE_USER_VIDEO_CONCURRENCY" : "UPDATE_VIDEO_CONCURRENCY";
    const result = await auditedOperation(auth.user.id, request.headers.get("idempotency-key"), action, input,
      async tx => {
        if (input.id && !await tx.user.findUnique({ where:{id:input.id}, select:{id:true} })) {
          throw new AppError("USER_NOT_FOUND", 404);
        }
        return saveVideoLimits(tx, input);
      }, prisma, "root", { beforeActorLock:lockVideoAdmission });
    return Response.json(result);
  } catch (error) { return errorResponse(error); }
}
