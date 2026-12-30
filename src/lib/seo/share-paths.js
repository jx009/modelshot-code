import { FEATURE_LINKS } from "./feature-links.js";
import { builtinGuides } from "./guides.js";
import { videoTools } from "./video-tools.js";
import { animationStyles } from "../video/animation-styles.js";
import { styleGroups } from "../video/style-catalog.js";

/**
 * 有专属分享图的页面（不含语言前缀）。全部来自代码里的固定内容，
 * 所以可以在打包时一次生成，线上不现画。
 */
export function sharePaths() {
  return [
    "", "/video", "/studio-v2", "/commerce", "/creation",
    ...FEATURE_LINKS.map(item => "/features/" + item.slug),
    "/tools", ...videoTools.map(tool => "/tools/" + tool.slug),
    "/templates", ...styleGroups.map(group => "/templates/" + group.id), ...animationStyles.map(item => "/templates/" + item.id),
    "/guides", ...builtinGuides.map(guide => "/guides/" + guide.slug),
  ];
}

let known;
/** 页面该用哪张分享图：后台发布的指南用指南栏目的图，其余没有专属图的页面用首页的图。 */
export function cardPath(path = "") {
  known ||= new Set(sharePaths());
  if (known.has(path)) return path;
  return path.startsWith("/guides/") ? "/guides" : "";
}
