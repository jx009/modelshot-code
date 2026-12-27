import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo/site";

// 个人页面用 noindex 而不是在这里禁止：禁止抓取后搜索引擎读不到 noindex。
export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        // 灵感库接口是公开内容，渲染首页时需要读取。
        allow: ["/", "/api/inspiration", "/api/public-films/"],
        disallow: ["/api/", "/api/public-films/*/review.mp4$", ...routing.locales.map(locale => `/${locale}/admin`)],
      },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/published-sitemap.xml`],
  };
}
