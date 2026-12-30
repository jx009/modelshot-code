import { SITE_NAME, SITE_NAME_EN, languageUrls, localeUrl } from "./site.js";
import { PAGE_META } from "./pages.js";
import { cardPath } from "./share-paths.js";

const clip = (text, length) => {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  return value.length > length ? `${value.slice(0, length - 1).trimEnd()}…` : value;
};

// 每个页面有自己的分享图（见 app/og），打包时生成。地址不带图片后缀，避免被服务器的静态文件规则拦下。
const shareImage = (locale, path, alt) => ({ url: `/og/${locale === "en" ? "en" : "zh"}${cardPath(path)}`, width: 1200, height: 630, type: "image/jpeg", alt });

/**
 * 单个页面的完整元数据。canonical 与 hreflang 必须逐页给出：
 * 放在 layout 里会被所有子页面继承，等于告诉搜索引擎它们都是首页。
 */
export function pageMetadata({ locale, path = "", title, description, image, index = true }) {
  const brand = locale === "en" ? SITE_NAME_EN : SITE_NAME;
  const fullTitle = title.includes(brand) ? title : `${title} - ${brand}`;
  const summary = clip(description, locale === "en" ? 200 : 120);
  if (!index) return { title: fullTitle, description: summary, robots: { index: false, follow: true } };
  const images = [image || shareImage(locale, path, fullTitle)];
  return {
    title: fullTitle,
    description: summary,
    alternates: { canonical: localeUrl(locale, path), languages: languageUrls(path) },
    openGraph: {
      type: "website", siteName: brand, title: fullTitle, description: summary, url: localeUrl(locale, path),
      locale: locale === "en" ? "en_US" : "zh_CN", images,
    },
    twitter: { card: "summary_large_image", title: fullTitle, description: summary, images: images.map(item => item.url) },
  };
}

/** 固定页面：文案集中在 pages.js，页面文件只声明路径。 */
export async function routeMetadata(params, path) {
  const { locale } = await params;
  const page = PAGE_META[path];
  const [title, description] = page[locale === "en" ? "en" : "zh"];
  return pageMetadata({ locale, path, title, description, index: page.index !== false });
}
