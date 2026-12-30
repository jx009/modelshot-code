import { llmsText } from "@/lib/seo/llms";
import { searchCatalog } from "@/lib/server/search-catalog";
import { listedGuides } from "@/lib/server/seo-guides";

// 给 AI 助手读的站点说明。功能开关和指南来自后台，所以按请求生成，由访问方缓存一小时。
export async function GET() {
  const [{ video, animation, groups }, guides] = await Promise.all([searchCatalog(), listedGuides("zh", { take: 20 })]);
  return new Response(llmsText({ video, animation, groups, guides }), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
