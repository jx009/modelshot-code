import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { studioConfig } from "@/lib/domain/studio/providers";
import { importPhoto, searchPhotos, stockPhoto } from "@/lib/domain/studio/animation-stock";

async function authorize(runId, write) {
  const user = await requireUser();
  assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs: write });
  await rateLimit(write ? "animation-stock" : "animation-stock-preview", user.id, write ? 60 : 360, 3600);
  const run = await prisma.animationRun.findFirst({ where: { id: runId, userId: user.id, session: { kind: "html" } }, select: { tokenUsage: true } });
  if (!run) throw new AppError("ANIMATION_RUN_NOT_FOUND", 404);
  const { animationChannel } = await studioConfig(prisma, run.tokenUsage?.channel || undefined, "animation");
  if (!animationChannel?.pexelsKeyEnc) throw new AppError("ANIMATION_STOCK_DISABLED", 403);
  return { userId: user.id, key: animationChannel.pexelsKeyEnc };
}

export async function GET(request) {
  try {
    const query = new URL(request.url).searchParams;
    await authorize(query.get("runId") || "", false);
    return new Response(await stockPhoto(Number(query.get("id")), 320), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=900", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return errorResponse(error); }
}

const runId = z.string().min(1).max(64);
const schema = z.union([z.object({ runId, query: z.string().trim().min(1).max(100) }).strict(), z.object({ runId, id: z.number().int().positive() }).strict()]);
export async function POST(request) {
  try {
    const data = await readJson(request, schema);
    const { userId, key } = await authorize(data.runId, true);
    return Response.json(data.query ? { items: await searchPhotos(key, data.query) } : await importPhoto(userId, data.id));
  } catch (error) { return errorResponse(error); }
}
