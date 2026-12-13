import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/http";
import { byteRange } from "@/lib/domain/assets/range";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { sharedVideo } from "@/lib/domain/studio/video-share";
import { objectStorage } from "@/lib/infra/storage/s3";

const headers = {
  "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
};
const tokenSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const unavailable = error => new Response(null, { status: error.status === 429 ? 429 : error.status && error.status < 500 ? 404 : 503, headers });

// Native video makes its own Range requests. Keep the fragment out of the URL,
// and scope the short-lived, first-party playback cookie to this one MP4.
export async function POST(request, context) {
  try {
    const { id } = await context.params;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return new Response(null, { status: 404, headers });
    const { token } = await readJson(request, tokenSchema, 128);
    await rateLimit("video-share-open", id, 120, 600);
    const { width, height } = await sharedVideo(id, token);
    const src = `/api/video/share/${id}`;
    const response = NextResponse.json({ kind: "mp4", src, width, height }, { headers });
    response.cookies.set("lt-film", token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: src, maxAge: 3600 });
    return response;
  } catch (error) { return unavailable(error); }
}

export async function GET(request, context) {
  try {
    const { id } = await context.params;
    const token = request.cookies.get("lt-film")?.value;
    if (!token || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return new Response(null, { status: 404, headers });
    const { bytes, objectKey } = await sharedVideo(id, token);
    const responseHeaders = { ...headers, "Accept-Ranges": "bytes", "Content-Type": "video/mp4", "Content-Length": String(bytes) };
    const range = request.headers.get("range");
    let slice;
    if (range) {
      try { slice = byteRange(range, bytes); }
      catch { return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes}` } }); }
      responseHeaders["Content-Length"] = String(slice.end - slice.start + 1);
      responseHeaders["Content-Range"] = `bytes ${slice.start}-${slice.end}/${bytes}`;
    }
    const stream = await objectStorage().stream(objectKey, slice && `bytes=${slice.start}-${slice.end}`, request.signal);
    return new Response(stream, { status: slice ? 206 : 200, headers: responseHeaders });
  } catch (error) { return unavailable(error); }
}
