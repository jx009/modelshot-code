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
        // 带 _rsc 参数的地址是框架的页面数据预取，内容与原页面重复，不应占用抓取配额。
        disallow: ["/api/", "/api/public-films/*/review.mp4$", "/*_rsc=", ...routing.locales.map(locale => `/${locale}/admin`)],
      },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/published-sitemap.xml`],
  };
}
