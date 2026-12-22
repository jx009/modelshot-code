// 功能介绍页的入口：首页、页脚和站点地图共用。正文在 features.js，不随首页下发到浏览器。
export const FEATURE_LINKS = [
  { slug: "ai-product-images", zh: ["AI 电商主图与套图", "上传商品图，策划并生成主图、卖点图和细节图。"], en: ["AI product image sets", "Plan and generate hero, benefit and detail images from one product photo."] },
  { slug: "ai-poster", zh: ["AI 产品海报", "写清产品和画面，生成可以继续改字、改图的海报。"], en: ["AI product posters", "Describe the product and scene, then keep refining text and artwork."] },
  { slug: "ai-image-generator", zh: ["AI 图片生成与编辑", "文字生成图片，再用扩图、抠图和局部修改完成细节。"], en: ["AI image generator and editor", "Turn text into images, then expand, cut out and edit locally."] },
  { slug: "ai-ppt", zh: ["AI 生成 PPT", "输入主题，先确认大纲，再逐页生成可编辑的幻灯片。"], en: ["AI presentation maker", "Type a topic, review the outline and get editable slides."] },
];

export const featureLink = (item, locale) => {
  const [title, summary] = item[locale === "en" ? "en" : "zh"];
  return { href: `/features/${item.slug}`, title, summary };
};
