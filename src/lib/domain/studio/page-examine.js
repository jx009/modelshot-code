// “重画页面”这一步里要读图、渲染、比对的部分。流程规则在 page-rebuild.js，这里只做和外界打交道的事。
import sharp from "sharp";
import { prisma } from "../../prisma.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { imagePreview } from "../assets/preview.js";
import { renderPage } from "./animation-render.js";
import { checkPage, PageError } from "./page-check.js";
import { changedArea, comparePage } from "./page-compare.js";
import { pageDocument } from "../../video/page-layer.js";

const dataUrl = (bytes, type) => `data:image/${type};base64,${bytes.toString("base64")}`;

// 这张截图发给模型的那一版（最长边 1280）。页面就按它的尺寸来画，核对时也和它比。
export async function screenOriginal(userId, id) {
  const asset = await prisma.asset.findFirst({ where: { id, userId, deletedAt: null, status: "active", contentType: { in: ["image/webp", "image/png", "image/jpeg"] } },
    select: { id: true, userId: true, checksum: true, objectKey: true } });
  if (!asset) return null;
  const bytes = await imagePreview(asset, 1280, objectStorage());
  const { width, height } = await sharp(bytes).metadata();
  return bytes.length <= 3000000 && width > 0 && height > 0 ? { bytes, w: width, h: height } : null;
}

// 这张截图和它的“上一个状态”（同一个页面的前一张截图）之间变了哪一块。量不出来就不要，画面照旧整张切换。
export async function screenChange(userId, baseId, original) {
  try {
    const base = await screenOriginal(userId, baseId);
    if (!base || base.w !== original.w || base.h !== original.h) return undefined;
    const change = await changedArea(base.bytes, original.bytes, original.w, original.h);
    return change ? { after: baseId, box: change.box, ...(change.appears ? { appears: true } : {}) } : undefined;
  } catch { return undefined; }
}

// 发给模型的图：原截图；重画过一次的，再附上上一次画出来的样子，让它自己对着看差在哪里。
export async function rebuildImages(turn, original) {
  const parts = [{ type: "text", text: "Image 1, the screenshot to rebuild:" }, { type: "image_url", image_url: { url: dataUrl(original.bytes, "webp") } }];
  if (turn.renderLast) {
    try {
      const last = { ...turn.renderLast, w: original.w, h: original.h };
      const shot = await renderPage(pageDocument(last, dataUrl(original.bytes, "webp")), original.w, original.h);
      if (shot) parts.push({ type: "text", text: "Image 2, previousAttempt as rendered:" }, { type: "image_url", image_url: { url: dataUrl(shot.image, "jpeg") } });
    } catch { /* 拍不到就只发原图，review 里的文字说明照样有用。 */ }
  }
  return parts;
}

// 模型画完以后：过安全检查，拍一张，和原截图比。返回值的几种形态见 page-rebuild.js 的 applyRebuild。
export async function examinePage(args, original) {
  let checked;
  try { checked = checkPage(args, original.w, original.h); }
  catch (error) {
    if (!(error instanceof PageError)) throw error;
    return { problem: error.message };
  }
  let shot;
  try { shot = await renderPage(pageDocument(checked.page, dataUrl(original.bytes, "webp")), original.w, original.h); }
  catch { return { failed: true }; }
  if (!shot) return { unavailable: true };
  const score = await comparePage(original.bytes, shot.image, original.w, original.h);
  return { ...checked, score, measure: shot.measure };
}
