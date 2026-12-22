import { defineRouting } from "next-intl/routing";

/**
 * i18n 路由配置 — 加新语言只需在这里加 + messages/ 加文件
 */
export const routing = defineRouting({
  locales: ["en", "zh"],
  // 主要用户和收录都在中文；没有语言信息的访问（多数爬虫）进入中文版。
  defaultLocale: "zh",
  localePrefix: "always", // /en/studio /zh/studio，SEO 需要
  // hreflang 由各页面元数据输出。中间件按请求 Host 生成的 Link 头会指向 www，与主域名冲突。
  alternateLinks: false,
});
