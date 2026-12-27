import { localeUrl } from "./site";
import { breadcrumbs } from "./structured-data";
import { pageMetadata } from "./metadata";

export const groupCopy = {
  explain: ["用节点串起原因和结果，把看不见的过程画出来。","Follow signals, gears and close-ups to explain how a system works."],
  lesson: ["让条件、作图和推导留在同一块板上，方便学生回看。","Build up diagrams and equations without losing the givens."],
  history: ["沿着年代、文物和人物线索，把历史讲成一段故事。","Follow objects, archival clues and dates through a historical story."],
  map: ["用站点、航线和地形展示一段行程，适合旅行和地理讲解。","Connect stops, flights and elevations to narrate a journey."],
  tech: ["从系统全景进入局部操作，让观众看清每次输入和反馈。","Move from a system overview to the details of an interaction."],
  data: ["让数量、趋势和比较对象随着解说逐步出现。","Compare amounts and reveal trends as the narration unfolds."],
  story: ["用动作、对话和镜头切换交代人物之间的关系。","Direct characters through gestures, dialogue and changes of shot."],
  product: ["从拆解到使用，逐层展示产品构造和操作细节。","Show a product in use, then take a closer look at how it is made."],
  motion: ["让文字、图形和色彩配合节拍，适合片头和转场。","Time typography, shapes and colour to a beat for titles and transitions."],
};
export const names = {
  tools: ["AI 创作工具", "AI creation tools"],
  templates: ["视频动画模板", "Animation templates"],
  guides: ["创作教程", "Creator guides"],
  watch: ["视频作品广场", "Video gallery"],
};
const introductions = {
  tools: ["从文章、图片或一个想法开始，选择合适的制作方式，查看示例并继续编辑。","Start with a document, a picture or an idea. See an example and open the right editor for your project."],
  templates: ["按题材挑选视频模板，预览真实分镜的运动方式，带着所选风格进入视频工作台。","Explore animation by subject. Play a sample scene and use the same style in your own film."],
  guides: ["通过具体案例学习怎样准备素材、编辑解说稿和检查成片。","Practical examples for preparing material, editing narration and reviewing your work."],
  watch: ["观看创作者主动公开的成片，了解不同题材的叙事和画面设计。","Watch films published by their creators and explore their approaches to visual storytelling."],
};
export function listingPath(key, page) {
  return "/" + key + (page > 1 ? "?page=" + page : "");
}
export function sectionInfo(key, locale, page = 1) {
  const i = locale === "en" ? 1 : 0;
  const suffix = page > 1 ? (i ? " · Page " + page : " · 第 " + page + " 页") : "";
  return { title: names[key][i] + suffix, description: introductions[key][i], path: listingPath(key, page) };
}
export function sectionMeta(key, locale) {
  return pageMetadata({ locale, ...sectionInfo(key, locale) });
}
export function collectionGraph(locale, path, title, rows, parents = []) {
  return { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", name: title, url: localeUrl(locale, path),
      mainEntity: { "@type": "ItemList", itemListElement: rows.map(({ title: name, href }, i) =>
        ({ "@type": "ListItem", position: i + 1, name, url: localeUrl(locale, href) })) } },
    breadcrumbs(locale, [...parents, [title, path]]),
  ] };
}
export function localMetadata({locale, ...input}) {
  const meta = pageMetadata({locale, ...input});
  // An editorial post or submitted film has a single language until a translation exists.
  if (meta.alternates) meta.alternates = { canonical: meta.alternates.canonical };
  return meta;
}
