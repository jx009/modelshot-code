import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { exportAnimation } from "@/lib/domain/studio/animation-agent";

const id = z.string().min(1).max(64);
export async function POST(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs: true });
    const data = await readJson(request, z.object({ sessionId: id, runId: id, steps: z.number().int().nonnegative() }).strict());
    await rateLimit("animation-render", user.id, 6, 3600);
    const { body, size } = await exportAnimation(user.id, data, request.signal);
    return new Response(body, { headers: { "Content-Type": "video/mp4", "Content-Length": String(size), "Content-Disposition": "attachment; filename=animation.mp4", "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
