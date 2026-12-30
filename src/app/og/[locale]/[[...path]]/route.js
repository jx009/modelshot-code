import { routing } from "@/i18n/routing";
import { sharePaths } from "@/lib/seo/share-paths";
import { renderShareCard } from "@/lib/server/share-image";

// 分享图（/og/zh、/og/en/tools/pdf-to-video …）在打包时全部生成好，线上只发文件，不现画：
// 画一张图要解析十几 MB 的中文字体，小服务器不该在访问时做这件事。
// 地址不带 .png/.jpg 后缀：服务器的 Nginx 会把带图片后缀的地址拦下来自己找文件。
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap(locale => sharePaths().map(path => ({ locale, path: path.split("/").filter(Boolean) })));
}

export async function GET(_request, { params }) {
  const { locale, path = [] } = await params;
  const image = routing.locales.includes(locale) ? await renderShareCard(locale, path.map(part => "/" + part).join("")) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(image, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
}
