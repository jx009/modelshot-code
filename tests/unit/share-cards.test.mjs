import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { routing } from "@/i18n/routing";
import { shareCard } from "@/lib/seo/share-cards";
import { cardPath, sharePaths } from "@/lib/seo/share-paths";
import { pageMetadata } from "@/lib/seo/metadata";
import { renderShareCard } from "@/lib/server/share-image";
import * as route from "@/app/og/[locale]/[[...path]]/route";

// Rendering must never reach the network: a missing glyph would otherwise be fetched from a font CDN during the build.
// The renderer loads its own bundled files through fetch, so only remote addresses are refused.
const local = globalThis.fetch, remote = [];
beforeEach(() => vi.stubGlobal("fetch", (input, init) => {
  const url = String(input?.url || input);
  if (!/^https?:/.test(url)) return local(input, init);
  remote.push(url);
  return Promise.reject(new Error("NETWORK"));
}));
afterEach(() => vi.unstubAllGlobals());

const text = card => [card.tag, card.title, card.subtitle, card.note, card.art.caption, ...(card.art.rows || [])].filter(Boolean).join(" ");

test("every listed page has a card in its own language", () => {
  const paths = sharePaths();
  expect(new Set(paths).size).toBe(paths.length);
  for (const pagePath of paths) {
    const zh = shareCard("zh", pagePath), en = shareCard("en", pagePath);
    expect(zh?.title, pagePath).toBeTruthy();
    expect(en?.title, pagePath).toBeTruthy();
    expect(text(zh), pagePath).toMatch(/[\u4e00-\u9fff]/);
    expect(text(en), pagePath).not.toMatch(/[\u3000-\u9fff\uff00-\uffef]/);
  }
  expect(new Set(paths.map(pagePath => shareCard("zh", pagePath).title)).size).toBeGreaterThan(paths.length - 3);
});

test("pages point at their own card and fall back for content without one", () => {
  expect(cardPath("/tools/pdf-to-video")).toBe("/tools/pdf-to-video");
  expect(cardPath("/guides/written-in-admin")).toBe("/guides");
  expect(cardPath("/watch")).toBe("");
  expect(cardPath("/tools/unknown")).toBe("");
  const meta = pageMetadata({ locale: "zh", path: "/templates/metro", title: "标题", description: "说明" });
  expect(meta.openGraph.images[0]).toMatchObject({ url: "/og/zh/templates/metro", width: 1200, height: 630, type: "image/jpeg" });
  expect(meta.twitter.images).toEqual(["/og/zh/templates/metro"]);
  expect(pageMetadata({ locale: "en", path: "/watch", title: "Films", description: "Text" }).openGraph.images[0].url).toBe("/og/en");
  // A work keeps its own picture.
  expect(pageMetadata({ locale: "en", path: "/explore/a", title: "A", description: "B", image: { url: "https://cdn.test/a.jpg" } }).openGraph.images[0].url).toBe("https://cdn.test/a.jpg");
  expect(shareCard("zh", "/projects")).toBeNull();
  expect(shareCard("zh", "/tools/unknown")).toBeNull();
});

test("the build renders every card once and the language proxy leaves the address alone", async () => {
  const params = route.generateStaticParams();
  expect(params).toHaveLength(sharePaths().length * routing.locales.length);
  expect(params).toContainEqual({ locale: "zh", path: [] });
  expect(params).toContainEqual({ locale: "en", path: ["tools", "pdf-to-video"] });
  expect(route.dynamic).toBe("force-static");
  expect(route.dynamicParams).toBe(false);
  // The proxy module needs the framework runtime, so read its pattern from the source.
  const pattern = /"(\/\(\(\?![^"]+)"/.exec(await readFile("src/proxy.js", "utf8"))[1].replaceAll("\\\\", "\\");
  const matcher = new RegExp("^" + pattern + "$");
  expect(matcher.test("/og/zh/tools/pdf-to-video")).toBe(false);
  expect(matcher.test("/zh/tools/pdf-to-video")).toBe(true);
  expect((await route.GET(null, { params: Promise.resolve({ locale: "zh", path: ["tools", "unknown"] }) })).status).toBe(404);
  expect((await route.GET(null, { params: Promise.resolve({ locale: "fr" }) })).status).toBe(404);
});

// One of each layout by default. SHARE_CARD_OUT=<folder> renders all of them into that folder for review.
const out = process.env.SHARE_CARD_OUT;
const samples = out ? sharePaths() : ["", "/commerce", "/creation", "/video", "/tools/pdf-to-video", "/templates/metro", "/guides/article-to-script"];
test("cards are 1200×630 JPEG files rendered without the network", async () => {
  if (out) await mkdir(out, { recursive: true });
  for (const locale of out ? routing.locales : ["zh"]) for (const pagePath of samples) {
    const image = await renderShareCard(locale, pagePath);
    const { format, width, height } = await sharp(image).metadata();
    expect({ format, width, height }, pagePath).toEqual({ format: "jpeg", width: 1200, height: 630 });
    expect(image.length, pagePath).toBeLessThan(260000);
    if (out) await writeFile(path.join(out, locale + (pagePath.replaceAll("/", "_") || "_home") + ".jpg"), image);
  }
  const response = await route.GET(null, { params: Promise.resolve({ locale: "en", path: ["guides"] }) });
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(remote).toEqual([]);
}, out ? 600000 : 60000);
