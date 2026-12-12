import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { capabilities } from "@/lib/domain/studio/providers";
import { submitStudioJob } from "@/lib/domain/studio/jobs";
import { imageCreditCost } from "@/lib/studio/image-pricing";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const input = z.object({ sessionId: id, runId: id, tool: z.enum(["tts", "generate"]), provider: id.optional(),
  expectedCost: z.number().int().nonnegative(), prompt: z.string().trim().min(1).max(1500), voice: z.string().max(64).optional() }).strict();

export async function GET() {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
    const { tools, voiceModels } = await capabilities();
    const image = tools.find(tool => tool.id === "generate" && tool.available);
    const assets = await prisma.asset.findMany({ where: { userId: user.id, status: "active", deletedAt: null,
      contentType: { in: ["image/jpeg", "image/webp", "image/png", "audio/mpeg"] } },
      select: { id: true, contentType: true, kind: true }, orderBy: { createdAt: "desc" }, take: 48 });
    return Response.json({ assets, voices: tools.some(tool => tool.id === "tts" && tool.enabled) ? voiceModels : [],
      imageCost: image ? imageCreditCost(image, "1024x1024") : null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs: true });
    await rateLimit("animation-media", user.id, 60, 3600);
    const { sessionId, runId, tool, provider, expectedCost, prompt, voice } = await readJson(request, input, 12000);
    if (tool === "tts" && (!provider || !voice || prompt.length > 400)) throw new AppError("INVALID_INPUT", 422);
    const job = await submitStudioJob(user.id, { documentId: sessionId, documentVersion: 1, tool, expectedCost,
      ...(tool === "tts" ? { provider } : {}), params: { prompt, ...(tool === "tts" ? { voice } : {}) } },
      request.headers.get("Idempotency-Key"), prisma, { animationRunId: runId });
    return Response.json(job, { status: 202 });
  } catch (error) { return errorResponse(error); }
}
