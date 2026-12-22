import { routing } from "@/i18n/routing";
import { CASES, caseImage } from "@/lib/commerce/catalog";
import { getCreationAccessConfig } from "@/lib/creation/access";
import { inspirationImage } from "@/lib/inspiration/presentation";
import { FEATURE_LINKS } from "@/lib/seo/feature-links";
import { absoluteUrl, languageUrls, localeUrl } from "@/lib/seo/site";
import { buildingSite } from "@/lib/server/build-phase";
import { renderedGallery } from "@/lib/server/public-gallery";

// 作品来自后台配置，每小时更新一次；不写 lastModified，避免每次都声称全部页面刚更新。
export const revalidate = 3600;

async function videoPublic() {
  if (buildingSite()) return false;
  const access = await getCreationAccessConfig();
  return !access.videoAdminOnly && Boolean(access.video || access.motion || access.animation);
}

export default async function sitemap() {
  const [{ items }, video] = await Promise.all([renderedGallery(), videoPublic()]);
  const works = new Map(CASES.map(item => [item.id, caseImage(item)]));
  for (const item of items) works.set(item.id, inspirationImage(item));
  const pages = [
    { path: "", changeFrequency: "daily", priority: 1 },
    ...FEATURE_LINKS.map(({ slug }) => ({ path: `/features/${slug}`, changeFrequency: "monthly", priority: 0.9 })),
    ...["/commerce", "/studio-v2", "/creation", ...(video ? ["/video"] : [])].map(path => ({ path, changeFrequency: "monthly", priority: 0.8 })),
    ...[...works].map(([id, image]) => ({ path: `/explore/${id}`, changeFrequency: "monthly", priority: 0.6, images: [absoluteUrl(image)] })),
  ];
  return routing.locales.flatMap(locale => pages.map(({ path, ...entry }) => ({
    url: localeUrl(locale, path), ...entry, alternates: { languages: languageUrls(path) },
  })));
}
