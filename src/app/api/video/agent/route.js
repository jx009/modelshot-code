import { requireUser } from "@/lib/require-user";
import { readJson, errorResponse } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { directorInputSchema } from "@/lib/video/director";
import { runVideoDirector } from "@/lib/domain/studio/video-director";

export async function POST(request) {
  try {
    const user = await requireUser();
    const data = await readJson(request, directorInputSchema, 256 * 1024);
    await rateLimit("video-director", user.id, 60, 3600);
    const result = await runVideoDirector(user.id, data, request.headers.get("idempotency-key"));
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
