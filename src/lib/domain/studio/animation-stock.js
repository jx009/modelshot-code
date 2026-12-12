import { decryptSecret } from "../../crypto.js";
import { AppError, readBytes } from "../../http.js";
import { createImage } from "../assets/service.js";

// No arbitrary URLs from prompts, client input or search responses reach fetch().
export async function searchPhotos(key, query) {
  if (!key) throw new AppError("ANIMATION_STOCK_DISABLED", 403);
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", query.slice(0, 100));
  url.searchParams.set("per_page", "6");
  const response = await fetch(url, { headers: { Authorization: decryptSecret(key) }, signal: AbortSignal.timeout(6500), redirect: "error" });
  if (!response.ok) throw new AppError("ANIMATION_STOCK_FAILED", 502);
  const body = JSON.parse((await readBytes(response, 150000)).toString("utf8"));
  return body.photos.filter(item => Number.isSafeInteger(item.id) && item.id > 0).slice(0, 6).map(item => ({
    id: item.id, photographer: String(item.photographer || "").slice(0, 100), alt: String(item.alt || "").slice(0, 160),
  }));
}

export async function stockPhoto(id, width) {
  if (!Number.isSafeInteger(id) || id <= 0 || ![320, 1280].includes(width)) throw new AppError("INVALID_INPUT", 422);
  const url = `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&w=${width}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "error" });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg")) throw new AppError("ANIMATION_STOCK_FAILED", 502);
  return readBytes(response, 5000000);
}

export async function importPhoto(userId, id) {
  const bytes = await stockPhoto(id, 1280);
  const asset = await createImage(userId, bytes, { declaredType: "image/jpeg" });
  return { id: asset.id };
}
