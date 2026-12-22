import { defaultGallery, gallerySchema } from "@/lib/inspiration/gallery";
import { mixInspirationItems } from "@/lib/inspiration/display-order";
import { deliveredPublicGallery } from "./inspiration-cache.js";
import { buildingSite } from "./build-phase.js";

/** 运行期读取失败时直接抛出，由 ISR 保留上一份正常页面，不要用内置作品覆盖它。 */
export async function renderedGallery() {
  if (!buildingSite()) return deliveredPublicGallery();
  const { items, layout } = gallerySchema.parse(defaultGallery);
  return { items: items.filter(item => item.enabled), layout };
}

/** 首页直出用的精简列表：只带卡片需要的字段，完整提示词仍由详情页和接口提供。 */
export function galleryPreview(items, locale) {
  const zh = locale !== "en";
  return mixInspirationItems(items).map(({ id, title, titleEn, category, size, aspect, position, cover, imageVersion, imageUrl, thumbnailUrl, prompt, promptZh }) => ({
    id, title, titleEn, category, size, aspect, position, cover, imageVersion, imageUrl, thumbnailUrl,
    prompt: ((zh && promptZh) || prompt || "").slice(0, 80),
  }));
}
