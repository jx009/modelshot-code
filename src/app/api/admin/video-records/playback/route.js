import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { errorResponse, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { recordedFilm } from "@/lib/domain/studio/video-playback";
import { FILM_STREAM } from "@/lib/video/film-stream";

const input = z.object({ id: z.string().min(1).max(128) }).strict();
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;
    const { id } = await readJson(request, input, 512);
    await rateLimit("admin-video-playback", auth.user.id, 120, 600);
    const stream = request.headers.get("x-film-stream") === "1";
    const film = await recordedFilm(auth.user.id, id, { playback: true, stream, signal: request.signal });
    if (film instanceof ReadableStream) return new Response(film, { headers: { ...headers, "Content-Type": FILM_STREAM, "X-Accel-Buffering": "no" } });
    return Response.json(film, { headers });
  } catch (error) { return errorResponse(error); }
}
