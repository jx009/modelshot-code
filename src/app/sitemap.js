import { routing } from "@/i18n/routing";
import { CASES, caseImage } from "@/lib/commerce/catalog";
import { searchCatalog } from "@/lib/server/search-catalog";
import { videoTools } from "@/lib/seo/video-tools";
import { inspirationImage } from "@/lib/inspiration/presentation";
import { FEATURE_LINKS } from "@/lib/seo/feature-links";
import { absoluteUrl, languageUrls, localeUrl } from "@/lib/seo/site";
import { renderedGallery } from "@/lib/server/public-gallery";

// 作品来自后台配置，每小时更新一次；不写 lastModified，避免每次都声称全部页面刚更新。
export const revalidate = 3600;

export default async function sitemap() {
  const [{ items }, {video,animation,groups,styles}] = await Promise.all([renderedGallery(), searchCatalog()]);
  const works = new Map(CASES.map(item => [item.id, caseImage(item)]));
  for (const item of items) works.set(item.id, inspirationImage(item));
  const pages = [
    { path: "", changeFrequency: "daily", priority: 1 },
    { path: "/tools" }, { path: "/guides" },
    ...(animation ? videoTools.map(tool => ({path:"/tools/"+tool.slug})) : []),
    ...(groups.length ? [{path:"/templates"}, ...[...groups,...styles].map(item => ({path:"/templates/"+item.id}))] : []),
    ...FEATURE_LINKS.map(({ slug }) => ({ path: `/features/${slug}`, changeFrequency: "monthly", priority: 0.9 })),
    ...["/commerce", "/studio-v2", "/creation", ...(video ? ["/video"] : [])].map(path => ({ path, changeFrequency: "monthly", priority: 0.8 })),
    ...[...works].map(([id, image]) => ({ path: `/explore/${id}`, changeFrequency: "monthly", priority: 0.6, images: [absoluteUrl(image)] })),
  ];
  return routing.locales.flatMap(locale => pages.map(({ path, ...entry }) => ({
    url: localeUrl(locale, path), ...entry, alternates: { languages: languageUrls(path) },
  })));
}
