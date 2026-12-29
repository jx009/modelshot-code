import { sharedAnimation } from "@/lib/domain/studio/animation-agent";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { readBytes, sameOrigin } from "@/lib/http";
import { FILM_STREAM } from "@/lib/video/film-stream";

const headers = {
  "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
};

// Old /api/animation/share#… bookmarks inherit their fragment on this redirect.
export function GET() {
  return new Response(null, { status: 307, headers: { ...headers, Location: "/zh/share" } });
}

export async function POST(request) {
  const playback = request.headers.get("accept") === "application/json";
  const stream = playback && request.headers.get("x-film-stream") === "1";
  try {
    sameOrigin(request);
    const params=new URLSearchParams((await readBytes(request, 256)).toString("utf8"));
    const link=params.get("link");
    if (!/^[a-zA-Z0-9_-]{1,64}[.][a-f0-9]{64}$/.test(link || "")) return new Response(null, { status: 404, headers });
    const [run, token] = link.split(".");
    if(params.has("picture")) {
      if(!/^\d{1,3}$/.test(params.get("picture"))) return new Response(null,{status:404,headers});
      await rateLimit("animation-share-picture",run,1800,600);
      const picture=Number(params.get("picture"));
      const bytes=await sharedAnimation(run,token,{picture});
      return new Response(bytes,{headers:{...headers,"Content-Type":"image/webp"}});
    }
    await rateLimit("animation-share", run, 30, 600);
    const result = await sharedAnimation(run, token, { playback, stream, artSlots:request.headers.get("x-film-pictures")==="1", compact: request.headers.get("x-film-score")==="1", signal: request.signal });
    if (stream) return new Response(result, { headers: { ...headers, "Content-Type": FILM_STREAM, "X-Accel-Buffering": "no" } });
    if (playback) return Response.json(result, { headers });
    return new Response(result, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; frame-src 'self' about:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    } });
  } catch (error) {
    const status = error.status === 429 ? 429 : !error.status || error.status >= 500 ? 503 : 404;
    return new Response("分享不可用、已撤销或过期 / Share unavailable, revoked or expired", { status, headers });
  }
}
