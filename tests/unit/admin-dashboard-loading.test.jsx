// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import AdminDashboard from "../../src/app/[locale]/admin/page.js";

const stats = {
  totalUsers: 2, todayTryons: 1, totalTryons: 3, totalCostUsd: 0,
  needsReview: 0, providerDistribution: [], statusDistribution: [], trend: [], providerHealth: [],
};
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

test("shows separate image and video counts and switches the daily chart without refetching", async () => {
  const data = {
    ...stats,
    images: { today: 7, total: 45, trend: [
      { date: "10/19", total: 0, success: 0, failed: 0 },
      { date: "10/20", total: 7, success: 5, failed: 1 },
    ] },
    videos: { today: 0, total: 12, trend: [
      { date: "10/19", total: 2, success: 1, failed: 1 },
      { date: "10/20", total: 0, success: 0, failed: 0 },
    ] },
  };
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => data }));
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard />);
  const imageCard = within((await screen.findByText("今日图片生成")).parentElement);
  const videoCard = within(screen.getByText("今日视频生成").parentElement);
  expect(imageCard.getByText("7")).toBeTruthy();
  expect(imageCard.getByText("累计 45 次")).toBeTruthy();
  expect(videoCard.getByText("0")).toBeTruthy();
  expect(videoCard.getByText("累计 12 次")).toBeTruthy();
  expect(screen.queryByText("今日生成")).toBeNull();
  const images = screen.getByRole("button", { name: "图片" });
  const videos = screen.getByRole("button", { name: "视频" });
  expect(images.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("img", { name: "10/20 图片共 7 次，成功 5，失败 1，其他 1" })).toBeTruthy();
  fireEvent.click(videos);
  expect(videos.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("img", { name: "10/19 视频共 2 次，成功 1，失败 1，其他 0" })).toBeTruthy();
  const empty = screen.getByRole("img", { name: /10\/20 视频共 0 次/ });
  expect([...empty.children].every(bar => bar.style.height === "0%")).toBe(true);
  fireEvent.click(images);
  expect(screen.getByRole("img", { name: /10\/20 图片共 7 次/ })).toBeTruthy();
  expect(fetcher).toHaveBeenCalledOnce();
});

test("a stalled dashboard request times out and can be retried without a page reload", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn()
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }))
    .mockResolvedValueOnce({ ok: true, json: async () => stats });
  vi.stubGlobal("fetch", fetcher);
  render(<AdminDashboard />);
  expect(screen.getByRole("status").textContent).toContain("正在加载数据看板");
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(screen.getByRole("alert").textContent).toContain("加载超时，请重试。");
  expect(fetcher).toHaveBeenCalledOnce();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "重试" })); });
  expect(screen.getByRole("heading", { name: "数据看板" })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("leaving the dashboard aborts the in-flight request", async () => {
  const fetcher = vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<AdminDashboard />);
  const signal = fetcher.mock.calls[0][1].signal;
  expect(signal.aborted).toBe(false);
  view.unmount();
  await act(async () => {});
  expect(signal.aborted).toBe(true);
});

test("denied statistics produce an error rather than a cached administrative view", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: "Forbidden" }) })));
  render(<AdminDashboard />);
  expect((await screen.findByRole("alert")).textContent).toContain("加载失败，请重试。");
  expect(screen.queryByRole("heading", { name: "数据看板" })).toBeNull();
});
