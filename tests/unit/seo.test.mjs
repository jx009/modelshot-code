import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

const mocks = vi.hoisted(() => ({ gallery: vi.fn(), access: vi.fn() }));
vi.mock("@/lib/server/inspiration-cache", () => ({ deliveredPublicGallery: mocks.gallery }));
vi.mock("@/lib/creation/access", () => ({ getCreationAccessConfig: mocks.access }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/discover/CaseDetail", () => ({ default: () => null }));
vi.mock("@/components/discover/InspirationDetail", () => ({ default: () => null }));
vi.mock("@/components/seo/FeaturePage", () => ({ default: () => null }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: () => null }));
vi.mock("@/lib/prisma", () => ({prisma:{ modelProvider:{findMany:async()=>[]}, seoGuide:{findMany:async()=>[]} }}));

const { pageMetadata, routeMetadata } = await import("@/lib/seo/metadata");
const { PAGE_META } = await import("@/lib/seo/pages");
const { FEATURE_LINKS } = await import("@/lib/seo/feature-links");
const { getFeature } = await import("@/lib/seo/features");
const { default: JsonLd } = await import("@/components/seo/JsonLd");
const { default: robots } = await import("@/app/robots");
const { default: sitemap } = await import("@/app/sitemap");
const { llmsText } = await import("@/lib/seo/llms");
const { videoTools } = await import("@/lib/seo/video-tools");
const { styleGroups } = await import("@/lib/video/style-catalog");
const { guideDefaults } = await import("@/lib/seo/guides");
const llms = await import("@/app/llms.txt/route");
const { routing } = await import("@/i18n/routing");
const work = await import("@/app/[locale]/(creative)/explore/[slug]/page");
const feature = await import("@/app/[locale]/(creative)/features/[slug]/page");

const item = {
  id: "ink-dragon", title: "墨龙出海", titleEn: "Ink dragon rising", category: "illustration", description: "水墨巨龙从云海升起。", descriptionEn: "An ink dragon rises.",
  prompt: "An ink dragon", size: "1536x1024", cover: { type: "builtin", file: "mist-river-scroll" }, enabled: true,
  imageUrl: "https://cdn.test/original", thumbnailUrl: "https://cdn.test/640.webp",
};
const params = value => ({ params: Promise.resolve(value) });

beforeEach(() => {
  mocks.gallery.mockResolvedValue({ items: [item], layout: { mode: "masonry", columns: 4, gap: 16 } });
  mocks.access.mockResolvedValue({ workspace:true, videoAdminOnly: false, video: true });
});
afterEach(() => vi.unstubAllEnvs());

test("canonical and hreflang point at the page itself on the primary domain", () => {
  const meta = pageMetadata({ locale: "en", path: "/commerce", title: "Sets", description: "Text" });
  expect(meta.alternates.canonical).toBe("https://letaidraw.cn/en/commerce");
  expect(meta.alternates.languages).toEqual({
    zh: "https://letaidraw.cn/zh/commerce", en: "https://letaidraw.cn/en/commerce", "x-default": "https://letaidraw.cn/zh/commerce",
  });
  expect(meta.openGraph.images[0].url).toBe("/og/en/commerce");
  expect(meta.twitter.card).toBe("summary_large_image");
});

test("visitors without a language preference get Chinese, and the proxy sends no competing hreflang", () => {
  expect(routing.defaultLocale).toBe("zh");
  expect(routing.alternateLinks).toBe(false);
});

test("personal pages are noindex and claim no canonical", async () => {
  for (const path of ["/projects", "/assets", "/animation"]) {
    const meta = await routeMetadata(Promise.resolve({ locale: "zh" }), path);
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates).toBeUndefined();
  }
});

test("every public page has its own title and description in both languages", () => {
  for (const locale of ["zh", "en"]) {
    const rows = [
      ...Object.values(PAGE_META).map(page => page[locale]),
      ...FEATURE_LINKS.map(({ slug }) => { const { title, description } = getFeature(slug, locale); return [title, description]; }),
    ];
    expect(new Set(rows.map(row => row[0])).size).toBe(rows.length);
    expect(new Set(rows.map(row => row[1])).size).toBe(rows.length);
    for (const [, description] of rows) expect(description.length).toBeLessThanOrEqual(locale === "zh" ? 120 : 200);
  }
});

test("robots blocks the localized admin and keeps the public gallery API crawlable", () => {
  const { rules: [rule], sitemap: url } = robots();
  expect(rule.disallow).toEqual(expect.arrayContaining(["/api/", "/zh/admin", "/en/admin"]));
  expect(rule.allow).toContain("/api/inspiration");
  expect(rule.allow).toContain("/api/public-films/");
  expect(rule.disallow).toContain("/api/public-films/*/review.mp4$");
  // Prefetch payloads duplicate the page and must not use up crawl budget.
  expect(rule.disallow).toContain("/*_rsc=");
  expect(url).toEqual(["https://letaidraw.cn/sitemap.xml","https://letaidraw.cn/published-sitemap.xml"]);
});

test("llms.txt leads with what the site does and fits the part AI crawlers read", () => {
  const text = llmsText({ video: true, animation: true, groups: styleGroups, guides: guideDefaults("zh", true) });
  expect(text.startsWith("# 来塔绘梦（Letai Draw）\n\n> ")).toBe(true);
  const order = ["## 核心功能", "## 功能介绍与常见问题", "## 视频工具", "## 视频模板", "## 使用指南"].map(heading => text.indexOf(heading));
  expect(order.every((at, n) => at > 0 && at > (order[n - 1] ?? 0))).toBe(true);
  expect(Buffer.byteLength(text.slice(0, order[2]))).toBeLessThan(4000);
  expect(Buffer.byteLength(text)).toBeLessThan(10000);
  for (const { slug } of videoTools) expect(text).toContain("](https://letaidraw.cn/zh/tools/" + slug + ")");
  expect(text).toContain("](https://letaidraw.cn/zh/guides/article-to-script)");
  expect(text).not.toMatch(/\/(projects|assets|admin|api)\b/);
});

test("llms.txt lists only what a visitor can open and keeps admin text from breaking links", async () => {
  const text = llmsText({ guides: [{ slug: "note", title: "[草稿]\n标题", summary: "第一行\n第二行" }] });
  expect(text).not.toContain("/zh/video");
  expect(text).not.toContain("/tools");
  expect(text).not.toContain("/templates");
  expect(text).toContain("- [草稿 标题](https://letaidraw.cn/zh/guides/note)：第一行 第二行");
  const response = await llms.GET(), body = await response.text();
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(body).toContain("](https://letaidraw.cn/zh/video)");
  expect(body).toContain("](https://letaidraw.cn/zh/guides/product-photo)");
  expect(body).not.toContain("/zh/tools");
});

test("sitemap lists configured works and features, never personal pages", async () => {
  const rows = await sitemap(), urls = rows.map(row => row.url);
  expect(new Set(urls).size).toBe(urls.length);
  expect(urls.every(url => url.startsWith("https://letaidraw.cn/"))).toBe(true);
  expect(urls).toEqual(expect.arrayContaining(["https://letaidraw.cn/zh", "https://letaidraw.cn/zh/explore/ink-dragon", "https://letaidraw.cn/en/explore/ink-dragon", "https://letaidraw.cn/zh/features/ai-ppt", "https://letaidraw.cn/zh/video"]));
  expect(urls.some(url => /\/(projects|assets|admin|animation)/.test(url))).toBe(false);
  expect(rows.find(row => row.url.endsWith("/zh/explore/ink-dragon")).images).toEqual([item.imageUrl]);
});

test("sitemap leaves out video while it is limited to administrators", async () => {
  mocks.access.mockResolvedValue({ workspace:true, videoAdminOnly: true, video: true });
  expect((await sitemap()).some(row => row.url.endsWith("/video"))).toBe(false);
});

test("image builds use bundled works without reading the database", async () => {
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  const urls = (await sitemap()).map(row => row.url);
  expect(urls).toContain("https://letaidraw.cn/zh/explore/mist-river-scroll");
  expect(mocks.gallery).not.toHaveBeenCalled();
  expect(mocks.access).not.toHaveBeenCalled();
});

test("a database failure keeps the previous sitemap instead of publishing bundled works", async () => {
  mocks.gallery.mockRejectedValue(new Error("DB_DOWN"));
  await expect(sitemap()).rejects.toThrow("DB_DOWN");
});

test("work pages describe the work in the page language with its own image", async () => {
  const zh = await work.generateMetadata(params({ locale: "zh", slug: item.id })), en = await work.generateMetadata(params({ locale: "en", slug: item.id }));
  expect(zh.title).toBe("墨龙出海 - 艺术插画 AI 提示词 - 来塔绘梦");
  expect(zh.description).toBe(item.description);
  expect(en.title).toContain("Ink dragon rising");
  expect(en.openGraph.images[0]).toMatchObject({ url: item.imageUrl, width: 1536, height: 1024, alt: "Ink dragon rising" });
  expect(zh.alternates.canonical).toBe("https://letaidraw.cn/zh/explore/ink-dragon");
});

test("work pages are cached on first visit, support legacy cases and reject unknown slugs", async () => {
  expect(work.generateStaticParams()).toEqual([]);
  expect(work.revalidate).toBe(300);
  expect((await work.generateMetadata(params({ locale: "zh", slug: "quiet-living" }))).title).toContain("把日常，过成喜欢的样子");
  expect(await work.default(params({ locale: "zh", slug: "quiet-living" }))).toBeTruthy();
  await expect(work.default(params({ locale: "zh", slug: "missing" }))).rejects.toThrow("NOT_FOUND");
});

test("only known feature pages exist", async () => {
  expect(feature.dynamicParams).toBe(false);
  expect(feature.generateStaticParams()).toEqual(FEATURE_LINKS.map(({ slug }) => ({ slug })));
  await expect(feature.default(params({ locale: "zh", slug: "missing" }))).rejects.toThrow("NOT_FOUND");
});

test("structured data cannot close its script element", () => {
  const html = renderToStaticMarkup(createElement(JsonLd, { data: { name: "</script><script>alert(1)</script>" } }));
  expect(html.match(/<\/script>/g)).toHaveLength(1);
  expect(JSON.parse(html.replace(/^<script[^>]*>|<\/script>$/g, "")).name).toBe("</script><script>alert(1)</script>");
});
