import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { errorResponse, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { recordedFilm } from "@/lib/domain/studio/video-playback";
import { FILM_STREAM } from "@/lib/video/film-stream";

const input = z.object({ id: z.string().min(1).max(128),picture:z.number().int().min(0).max(599).optional() }).strict();
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;
    const { id,picture } = await readJson(request, input, 512);
    if(picture!=null) {
      await rateLimit("admin-video-picture",auth.user.id,1800,600);
      const bytes=await recordedFilm(auth.user.id,id,{picture});
      return new Response(bytes,{headers:{...headers,"Content-Type":"image/webp"}});
    }
    await rateLimit("admin-video-playback", auth.user.id, 120, 600);
    const stream = request.headers.get("x-film-stream") === "1";
    const film = await recordedFilm(auth.user.id, id, { playback: true, stream, signal: request.signal,...(request.headers.get("x-film-pictures")==="1"?{artSlots:true}:{}) });
    if (film instanceof ReadableStream) return new Response(film, { headers: { ...headers, "Content-Type": FILM_STREAM, "X-Accel-Buffering": "no" } });
    return Response.json(film, { headers });
  } catch (error) { return errorResponse(error); }
}
