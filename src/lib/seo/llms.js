import { FEATURE_LINKS } from "./feature-links.js";
import { PAGE_META } from "./pages.js";
import { SITE_NAME, SITE_NAME_EN, SITE_URL, localeUrl } from "./site.js";
import { videoTools } from "./video-tools.js";

// 后台填写的标题可能带方括号或换行，会破坏 Markdown 链接。
const plain = text => String(text || "").replace(/[\[\]]/g, "").replace(/\s+/g, " ").trim();
const link = (title, path, note) => `- [${plain(title)}](${localeUrl("zh", path)})${note ? `：${plain(note)}` : ""}`;

/**
 * 给 AI 助手读的站点说明（/llms.txt）。不少爬虫只读前 10 KB：
 * 定位和核心功能必须排在最前，工具、模板、指南这些长列表依次往后。
 * 只列出访客此刻真的能打开的页面，开关与站点地图保持一致。
 */
export function llmsText({ video = false, animation = false, groups = [], guides = [] } = {}) {
  const products = ["/video", "/studio-v2", "/commerce", "/creation"].filter(path => path !== "/video" || video);
  const sections = [
    `# ${SITE_NAME}（${SITE_NAME_EN}）`,
    `> ${PAGE_META[""].zh[1]}在浏览器里直接使用，不需要安装，界面有中文和英文。`,
    `English: ${PAGE_META[""].en[1]} English pages start at ${localeUrl("en")}.`,
    ["## 核心功能", ...products.map(path => link(PAGE_META[path].zh[0], path, PAGE_META[path].zh[1]))],
    ["## 功能介绍与常见问题", ...FEATURE_LINKS.map(item => link(item.zh[0], `/features/${item.slug}`, item.zh[1]))],
    animation && ["## 视频工具", "每个工具页都有一份可以直接试的示例稿。", link("全部视频工具", "/tools"),
      ...videoTools.map(tool => link(tool.zh[0], `/tools/${tool.slug}`, tool.zh[1]))],
    groups.length > 0 && ["## 视频模板", "按题材分组的动画模板，页面上可以播放示例。", link("全部视频模板", "/templates"),
      ...groups.map(group => link(group.zh, `/templates/${group.id}`))],
    guides.length > 0 && ["## 使用指南", link("全部指南", "/guides"),
      ...guides.map(guide => link(guide.title, `/guides/${guide.slug}`, guide.summary))],
    ["## 站点地图", `- ${SITE_URL}/sitemap.xml`, `- ${SITE_URL}/published-sitemap.xml`],
  ];
  return sections.filter(Boolean).map(section => [].concat(section).join("\n")).join("\n\n") + "\n";
}
