import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import ShareCard, { CARD, TILE } from "@/components/seo/ShareCard";
import { shareCard } from "@/lib/seo/share-cards";
import { SITE_NAME, SITE_NAME_EN } from "@/lib/seo/site";
import { animationStyles } from "@/lib/video/animation-styles";
import { styleArtwork } from "@/lib/video/style-art";

// 字体随项目内置（思源黑体，OFL 许可），不依赖机器上装了什么字体，线上不会出现方块字。
const FONT_DIR = path.join(process.cwd(), "src", "fonts", "share");
const THUMBS = path.join(process.cwd(), "public", "inspiration", "thumbs");

let fonts, thumbs;
const loadFonts = () => fonts ||= Promise.all([["Bold", 700], ["Regular", 400]].map(async ([file, weight]) =>
  ({ name: "Noto Sans SC", weight, style: "normal", data: await readFile(path.join(FONT_DIR, `NotoSansSC-${file}.otf`)) })));

const dataUri = (type, bytes) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

function styleImage(id, [width, height]) {
  const item = animationStyles.find(row => row.id === id), art = item && styleArtwork(id, item);
  if (!art) throw new Error("SHARE_ART_MISSING " + id);
  return dataUri("image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" width="${width * 2}" height="${height * 2}">`
    + `<rect width="160" height="90" fill="${item.paper}"/>${art.base + art.actor + art.sample + art.sampleActor}</svg>`);
}

// 出图组件不认 WebP，先裁成需要的尺寸再转成 JPEG。
const works = new Map();
function workImage(name, [width, height]) {
  if (!works.has(name)) works.set(name, (async () => {
    thumbs ||= readdir(THUMBS);
    const file = (await thumbs).find(entry => entry.startsWith(name + "."));
    if (!file) throw new Error("SHARE_WORK_MISSING " + name);
    return dataUri("image/jpeg", await sharp(path.join(THUMBS, file)).resize(width * 2, height * 2, { fit: "cover" }).jpeg({ quality: 86 }).toBuffer());
  })());
  return works.get(name);
}

async function artImages(art) {
  if (art.kind === "style") return [styleImage(art.style, TILE.hero)];
  if (art.kind === "grid") return art.styles.map(id => styleImage(id, TILE.grid));
  if (art.kind === "tiles") return Promise.all(art.tiles.map(async tile => tile.style
    ? { kind: "style", src: styleImage(tile.style, TILE.style) }
    : { kind: "work", src: await workImage(tile.work, TILE.work) }));
  return [];
}

/** 某个页面的分享图（JPEG）。没有专属图的地址返回 null。 */
export async function renderShareCard(locale, pagePath = "") {
  const card = shareCard(locale, pagePath);
  if (!card) return null;
  const element = createElement(ShareCard, { card, brand: locale === "en" ? SITE_NAME_EN : SITE_NAME, images: await artImages(card.art) });
  const png = await new ImageResponse(element, { ...CARD, fonts: await loadFonts() }).arrayBuffer();
  // 带照片的图存成 PNG 有五六百 KB，统一转成 JPEG；4:4:4 取样保住文字边缘。
  return sharp(Buffer.from(png)).jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
}
