import { sharedAnimation } from "@/lib/domain/studio/animation-agent";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { readBytes, sameOrigin } from "@/lib/http";

const headers = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
};

// The fragment never enters request URLs or access logs. Only the fixed bootstrap
// page can submit the capability; the playback response is separately sandboxed.
export async function GET() {
  return new Response(`<!doctype html><meta charset="utf-8"><title>Animation</title>
    <p>正在打开动画… / Opening animation…</p><form method="post" action="/api/animation/share"><input type="hidden" name="link"></form>
    <script>const link=location.hash.slice(1);history.replaceState(null,'',location.pathname);
    if(/^[a-zA-Z0-9_-]{1,64}[.][a-f0-9]{64}$/.test(link)){document.querySelector('input').value=link;document.querySelector('form').submit()}
    else document.querySelector('p').textContent='链接无效 / Invalid link';</script>`, { headers: { ...headers,
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  } });
}

export async function POST(request) {
  try {
    sameOrigin(request);
    const link = new URLSearchParams((await readBytes(request, 256)).toString("utf8")).get("link");
    if (!/^[a-zA-Z0-9_-]{1,64}[.][a-f0-9]{64}$/.test(link || "")) throw new Error();
    const [run, token] = link.split(".");
    await rateLimit("animation-share", run, 30, 600);
    const document = await sharedAnimation(run, token);
    return new Response(document, { headers: { ...headers,
      "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; frame-src 'self' about:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    } });
  } catch { return new Response("<meta charset=utf-8>分享不可用、已撤销或过期 / Share unavailable, revoked or expired", { status: 404, headers }); }
}
