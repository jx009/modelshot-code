// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AnnouncementBanner from "../../src/components/AnnouncementBanner.jsx";
import GalleryPreview, { GalleryPreviewContext } from "../../src/components/discover/GalleryPreview.jsx";
import InspirationGallery from "../../src/components/discover/InspirationGallery.jsx";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client-api", () => ({ api: mocks.api }));
vi.mock("next-intl", () => ({ useLocale: () => "zh" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: ({ children, href, ...props }) => <a {...props} href={`/zh${href}`}>{children}</a> }));

const layout = { mode: "masonry", columns: 4, gap: 16 };
const item = id => ({ id, title: `作品 ${id}`, category: "poster", size: "1024x1536", prompt: "提示词", cover: { type: "builtin", file: id } });
const notice = { id: "notice_001", revision: "r1", title: "内测中", content: "欢迎体验", style: "info", closable: true, buttonText: "", buttonUrl: "" };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  mocks.api.mockReset();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("the server HTML links to every work before any script runs", () => {
  const html = renderToString(<GalleryPreview items={[item("one"), item("two")]} layout={layout} zh />);
  expect(html).toContain('href="/zh/explore/one"');
  expect(html).toContain('href="/zh/explore/two"');
  expect(html).toContain("作品 two");
});

// 灵感缓存是模块级状态：失败用例要在写入缓存的用例之前运行。
test("a failed gallery request leaves the server list usable", async () => {
  mocks.api.mockRejectedValue(new Error("offline"));
  render(<GalleryPreviewContext.Provider value={<GalleryPreview items={[item("bundled")]} layout={layout} zh />}><InspirationGallery zh /></GalleryPreviewContext.Provider>);
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByRole("link", { name: "作品 bundled" })).toBeTruthy();
});

test("the server list stays until the live gallery arrives, then is replaced", async () => {
  let resolve;
  mocks.api.mockImplementation(() => new Promise(done => { resolve = done; }));
  render(<GalleryPreviewContext.Provider value={<GalleryPreview items={[item("bundled")]} layout={layout} zh />}><InspirationGallery zh /></GalleryPreviewContext.Provider>);
  expect(screen.getByRole("link", { name: "作品 bundled" })).toBeTruthy();
  await vi.waitFor(() => expect(mocks.api).toHaveBeenCalledOnce());
  await act(async () => resolve({ items: [item("live")], layout }));
  expect(screen.getByRole("link", { name: "作品 live" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "作品 bundled" })).toBeNull();
});

test("the announcement is part of the server HTML so the page does not shift later", () => {
  const html = renderToString(<AnnouncementBanner initial={notice} />);
  expect(html).toContain("内测中");
  expect(html).toContain('data-revision="r1"');
});

test("an announcement dismissed in this session is removed before paint", () => {
  sessionStorage.setItem("letai:announcement:notice_001", "r1");
  document.documentElement.setAttribute("data-announcement-dismissed", "");
  render(<AnnouncementBanner initial={notice} />);
  expect(screen.queryByText("内测中")).toBeNull();
  expect(document.documentElement.hasAttribute("data-announcement-dismissed")).toBe(false);
  expect(document.documentElement.style.getPropertyValue("--site-announcement-height")).toBe("0px");
});
