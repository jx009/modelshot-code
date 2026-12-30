import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing.js";

/**
 * locale 路由代理：
 * - / → 按 Accept-Language 重定向到 /en 或 /zh，识别不出时进入 /zh
 * - 旧 /studio 路由由页面层跳转到项目画布
 * - api / uploads / _next 静态资源和 /og 分享图不处理
 */
const localeProxy = createMiddleware(routing);
export default function proxy(request) {
  if (request.nextUrl.pathname.startsWith("/uploads/")) return new Response(null, { status: 404 });
  return localeProxy(request);
}

export const config = {
  matcher: ["/uploads/:path*", "/((?!api|_next|_vercel|uploads|og/|.*\\..*).*)"],
};
