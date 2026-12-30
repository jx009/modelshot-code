import { groupCopy, sectionInfo } from "./catalog.js";
import { FEATURE_LINKS } from "./feature-links.js";
import { builtinGuides } from "./guides.js";
import { PAGE_META } from "./pages.js";
import { templateExamples } from "./template-examples.js";
import { toolText, videoTools } from "./video-tools.js";
import { animationStyles } from "../video/animation-styles.js";
import { styleGroups, styleRules } from "../video/style-catalog.js";

// 站内默认深色；模板页改用模板自己的三色。
const DARK = { paper: "#0b0b0b", ink: "#ffffff", accent: "#ff5c1a" };

// 内置作品图（public/inspiration/thumbs），按功能分组。两列各三张，第二列错位。
const WORKS = {
  commerce: ["sneaker-chrome", "cocoa-lux", "soft-sound", "citrus-burst", "sneaker-cobalt", "cocoa-splash"],
  products: ["cocoa-strawberry", "sneaker-track", "ocean-popsicle", "sneaker-editorial", "cocoa-orbit", "botanical-lab-glass"],
  poster: ["club-festival", "city-type", "kyoto-print", "club-riso", "petal-editorial", "club-future"],
  image: ["linocut-whale", "gouache-rooftop-cat", "mist-river-scroll", "paper-coral-reef", "little-astronaut", "glass-orbit"],
  editor: ["paper-garden", "tiny-night-market", "embroidered-orchard", "clay-planet-garden", "wool-friend", "forest-exposure"],
};
const work = name => ({ work: name });
const style = id => ({ style: id });

const sentence = text => String(text || "").split(/(?<=[。？！])|(?<=[.?!])\s/)[0].trim();
const clip = (text, length) => text.length > length ? text.slice(0, length - 1).trimEnd() + "…" : text;
const styleOf = id => animationStyles.find(item => item.id === id);

function product(path, zh) {
  const [title, description] = PAGE_META[path][zh ? "zh" : "en"];
  const [head, ...rest] = title.split(" - ");
  return { title: head, subtitle: rest.join(" - ") || sentence(description) };
}

/**
 * 一张分享图要画的内容：标签、标题、说明和右侧配图。
 * 文字全部取页面自己的文案，中文图不出现英文说明，英文图不出现中文。
 */
export function shareCard(locale, path = "") {
  const zh = locale !== "en", t = (cn, en) => zh ? cn : en;
  const [, section, slug] = path.split("/");

  if (!path) return {
    theme: DARK,
    title: t("文章、逐字稿\n做成配音动画视频", "Turn articles and scripts into narrated videos"),
    subtitle: t("也能生成 AI 图片、电商套图和可编辑的 PPT", "Plus AI images, product visuals and editable slide decks"),
    art: { kind: "tiles", tiles: [style("orbit"), work("cocoa-lux"), style("slope"), work("kyoto-print"), style("night-map"), work("sneaker-chrome")] },
  };

  if (!slug && PAGE_META[path] && PAGE_META[path].index !== false) return {
    theme: DARK, ...product(path, zh),
    art: path === "/video" ? { kind: "grid", styles: ["orbit", "night-map", "slope", "ink"] }
      : path === "/creation" ? { kind: "deck" }
      : { kind: "tiles", tiles: WORKS[path === "/commerce" ? "commerce" : "image"].map(work) },
  };

  if (section === "features") {
    const feature = FEATURE_LINKS.find(item => item.slug === slug);
    if (!feature) return null;
    const [title, subtitle] = feature[zh ? "zh" : "en"];
    const works = { "ai-product-images": "products", "ai-poster": "poster", "ai-image-generator": "editor" }[slug];
    return { theme: DARK, tag: t("功能介绍", "Feature"), title, subtitle, art: works ? { kind: "tiles", tiles: WORKS[works].map(work) } : { kind: "deck" } };
  }

  if (section === "tools") {
    if (!slug) return {
      theme: DARK, title: sectionInfo("tools", locale).title, subtitle: sentence(sectionInfo("tools", locale).description),
      note: t(videoTools.length + " 个视频工具", videoTools.length + " video tools"),
      art: { kind: "grid", styles: ["nodes", "ruler", "dynasty", "stick"] },
    };
    const tool = videoTools.find(item => item.slug === slug);
    if (!tool) return null;
    const { title, description, sample } = toolText(tool, locale);
    return {
      theme: DARK, tag: t("视频工具", "Video tool"), title, subtitle: sentence(description),
      art: { kind: "style", style: tool.style, caption: clip(sentence(sample.split("\n")[0]), zh ? 19 : 40) },
    };
  }

  if (section === "templates") {
    if (!slug) return {
      theme: DARK, title: sectionInfo("templates", locale).title, subtitle: sentence(sectionInfo("templates", locale).description),
      note: t(styleGroups.length + " 类 · " + animationStyles.length + " 个模板", styleGroups.length + " themes · " + animationStyles.length + " templates"),
      art: { kind: "grid", styles: ["nodes", "night-map", "slope", "stick"] },
    };
    const group = styleGroups.find(item => item.id === slug);
    if (group) {
      const styles = animationStyles.filter(item => item.group === group.id);
      return {
        theme: DARK, tag: t("动画模板", "Animation templates"), title: group[locale] + t("视频模板", " video templates"),
        subtitle: groupCopy[group.id][zh ? 0 : 1], note: t(styles.length + " 个模板", styles.length + " templates"),
        art: { kind: "grid", styles: styles.slice(0, 4).map(item => item.id) },
      };
    }
    const item = styleOf(slug);
    if (!item) return null;
    const parent = styleGroups.find(row => row.id === item.group);
    return {
      theme: { paper: item.paper, ink: item.ink, accent: item.accent },
      tag: t("动画模板 · " + parent.zh, "Template · " + parent.en), title: item[locale],
      subtitle: zh ? styleRules.find(rule => rule.id === slug).motion + "。" : sentence(templateExamples[slug]),
      art: { kind: "style", style: slug },
    };
  }

  if (section === "guides") {
    const guides = builtinGuides.map(guide => ({ slug: guide.slug, text: guide[zh ? "zh" : "en"] }));
    if (!slug) return {
      theme: DARK, title: sectionInfo("guides", locale).title, subtitle: sentence(sectionInfo("guides", locale).description),
      art: { kind: "steps", rows: guides.slice(0, 3).map(guide => guide.text[0]) },
    };
    const guide = guides.find(row => row.slug === slug);
    if (!guide) return null;
    const [title, , ...blocks] = guide.text;
    const rows = blocks.map(block => block.split("\n")[0].replace(/^#+\s*/, ""));
    return { theme: DARK, tag: t("使用指南 · " + rows.length + " 步", "Guide · " + rows.length + " steps"), title, art: { kind: "steps", rows, numbered: true } };
  }
  return null;
}
