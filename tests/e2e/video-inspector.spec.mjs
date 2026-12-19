import { expect, test } from "@playwright/test";
import { publicFilmCatalog } from "../../src/lib/domain/studio/film-catalog.js";

test("film discovery appends on scroll without moving cards or focus and filters creator topics", async ({ page, isMobile }) => {
  const items = await publicFilmCatalog(null, []);
  await page.route("**/api/animation/templates", route => route.fulfill({ json: { items } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto("/zh");
  await page.getByRole("tab", { name: "视频", exact: true }).click();
  const gallery = page.locator("#film-inspiration");
  const grid = gallery.locator(".film-grid");
  const cards = grid.locator(":scope > button");
  const scrollToEnd = () => grid.evaluate(el => el.scrollIntoView({ block: "end", behavior: "instant" }));
  const firstBatch = () => cards.evaluateAll(nodes => nodes.slice(0, 24)
    .map(node => [node.getAttribute("aria-label"), node.offsetLeft, node.offsetTop, node.offsetHeight]));
  await expect(cards).toHaveCount(24);
  await expect(gallery.getByText(/^(已展示 \d+ \/ \d+ 套|再看 \d+ 套)$/)).toHaveCount(0);
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect.poll(() => grid.evaluate(el => el.style.gridAutoRows)).not.toBe("");
  const original = await firstBatch();
  await cards.nth(23).evaluate(el => el.focus({ preventScroll: true }));
  for (let shown = 24; shown < items.length; shown += 24) {
    await scrollToEnd();
    await expect(cards).toHaveCount(Math.min(shown + 24, items.length));
    await expect(cards.nth(23)).toBeFocused();
    expect(await firstBatch()).toEqual(original);
  }
  await expect(gallery.locator(".film-feed-end")).toHaveCount(0);
  expect(await grid.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const search = gallery.getByRole("searchbox", { name: "搜索视频" });
  await search.fill("quiet lake");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("给 AI 说清楚一张图");
  await search.clear();
  // A tall viewport may have already pulled in a second batch after the reset.
  await expect(gallery.locator(".film-feed-end")).toHaveCount(1);
  await scrollToEnd();
  await expect(cards.nth(47)).toBeAttached();
  await gallery.getByRole("button", { name: "自媒体", exact: true }).click();
  await gallery.getByRole("button", { name: "旅行 Vlog", exact: true }).click();
  await expect(cards).toHaveCount(5);
  await expect(grid).toContainText("靠窗座位的一天");
});

test("video launcher anchors compact panels and keeps a two-minute SVG draft", async ({ page, isMobile }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto("/zh");
  await page.getByRole("tab", { name: "视频", exact: true }).click();
  const launcher = page.locator(".vx-launch");
  const button = name => launcher.getByRole("button", { name, exact: true });
  const popup = name => page.getByRole("dialog", { name, exact: true });
  const capture = async name => info.attach(name, { body: await page.screenshot(), contentType: "image/png" });
  await button("视觉风格").click();
  const styles = popup("视觉风格");
  await expect(styles.getByRole("radio")).toHaveCount(19);
  const layout = await styles.evaluate(el => ({
    columns: getComputedStyle(el.querySelector(".an-styles")).gridTemplateColumns.split(" ").length,
    width: el.clientWidth, height: el.clientHeight, overflow: el.scrollWidth - el.clientWidth,
    verticalOverflow: el.scrollHeight - el.clientHeight,
  }));
  expect(layout.columns).toBe(isMobile ? 3 : 6);
  expect(layout.overflow).toBeLessThanOrEqual(1);
  if (!isMobile) {
    expect(layout.width).toBeGreaterThan(layout.height * 1.7);
    expect(layout.verticalOverflow).toBeLessThanOrEqual(1);
  }
  await capture("launcher-styles");
  await styles.getByRole("radio", {name:"动感字排"}).click();
  await expect(button("视觉风格")).toContainText("动感字排");
  await button("SVG 动画").click();
  await button("声音设计").click();
  const sound = popup("声音设计");
  await expect(sound).toBeVisible();
  const pill = await button("声音设计").boundingBox(), menu = await sound.boundingBox();
  const gap = Math.max(pill.y - menu.y - menu.height, menu.y - pill.y - pill.height);
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(gap).toBeLessThanOrEqual(12);
  await capture("launcher-sound");
  await sound.getByRole("button", { name: "仅画面" }).click();
  await button("视频时长").click();
  const duration = popup("视频时长"), slider = duration.getByRole("slider");
  await expect(slider).toHaveValue("6");
  const bar = await slider.boundingBox(), y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + 10, y);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width - 2, y, {steps:8});
  await page.mouse.up();
  await expect(duration.getByRole("spinbutton")).toHaveValue("120");
  await capture("launcher-duration");
  await duration.getByRole("button", { name: "完成" }).click();
  await expect(button("视频时长")).toContainText("120s");
  await expect(button("开始创作")).toBeVisible();
  await button("高级设置").click();
  await expect(page.locator(".vs-pills").getByRole("button", { name:"视频时长" })).toContainText("120s");
  await expect(page.locator(".vs-pills").getByRole("button", { name:"声音设计" })).toContainText("仅画面");
});

// Exercise the real guest route, not the static layout sample. No model or paid action.
test("studio tools share a dismissible inspector without replacing the player", async ({ page, isMobile }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/zh/video?mode=html");
  const studio = page.locator(".an-work");
  const rail = studio.getByRole("navigation", { name: "创作工具" });
  const tool = name => rail.getByRole("button", { name, exact: true });
  const card = studio.locator(".vs-inspector");
  const prompt = studio.getByRole("textbox", { name: "创作需求" });
  const draft = "给我一个讲解中国历史朝代更替的视频。";
  await prompt.fill(draft);
  await expect(rail.getByRole("button")).toHaveCount(7);
  await expect(card).toBeHidden();
  await tool("风格").click();
  await expect(card).toHaveAccessibleName("风格");
  await tool("素材").click();
  await expect(card).toHaveAccessibleName("素材");
  await tool("素材").click();
  await expect(card).toBeHidden();
  await expect(prompt).toHaveValue(draft);
  await studio.getByRole("button", { name: /查看示例时间轴/ }).click();
  const output = studio.locator(":scope > .an-output");
  const frame = output.locator(".an-stage iframe");
  const position = output.getByRole("slider", { name: "播放进度" });
  const readTime = () => position.getAttribute("aria-valuenow");
  const timeline = output.locator(".an-timeline-wrap");
  const width = async target => (await target.boundingBox()).width;
  await expect(position).toBeEnabled();
  await output.locator(".an-clip-slot").nth(1).getByRole("button").click();
  await expect.poll(async () => Number(await readTime())).toBeGreaterThan(0);
  const time = await readTime();
  const original = await frame.elementHandle();
  const before = await width(frame);
  const trackWidth = await width(timeline);
  const capture = async name => info.attach(name, { body: await page.screenshot(), contentType: "image/png" });
  await capture("guest-canvas-closed");
  await tool("音色").click();
  await expect(card).toBeVisible();
  await expect(card).toHaveAccessibleName("音色");
  if (isMobile) {
    await expect(output).toHaveAttribute("inert", "");
    await expect(studio.locator(".vs-scrim")).toBeVisible();
  } else {
    // The rail reserves real space for the toolbar, canvas AND timeline.
    // A height-limited frame can stay at exactly the same scale.
    await expect.poll(() => width(timeline)).toBeLessThan(trackWidth - 1);
    const bounds = await card.boundingBox();
    const video = await frame.boundingBox();
    expect(video.x + video.width).toBeLessThanOrEqual(bounds.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual((await rail.boundingBox()).x);
    const tracks = await timeline.boundingBox();
    expect(tracks.x + tracks.width).toBeLessThanOrEqual(bounds.x);
    expect(bounds.height).toBeGreaterThan(video.height);
    expect(video.width / video.height).toBeCloseTo(Number(await frame.getAttribute("width")) / Number(await frame.getAttribute("height")), 2);
  }
  await capture("guest-canvas-voice");
  await tool("配乐").click();
  await expect(card).toHaveAccessibleName("配乐");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect.poll(() => width(frame)).toBeCloseTo(before, 0);
  await expect.poll(() => width(timeline)).toBeCloseTo(trackWidth, 0);
  expect(await original.evaluate(node => node.isConnected)).toBe(true);
  await expect(position).toHaveAttribute("aria-valuenow", time);
  await output.getByRole("button", { name: "播放", exact: true }).click();
  await expect.poll(async () => Number(await readTime())).toBeGreaterThan(Number(time));
  await tool("高级").click();
  await card.getByRole("button", { name: "收起工具" }).click();
  await expect(output.getByRole("button", { name: "暂停", exact: true })).toBeVisible();
  await output.getByRole("button", { name: "返回创作" }).click();
  await expect(prompt).toHaveValue(draft);
});
