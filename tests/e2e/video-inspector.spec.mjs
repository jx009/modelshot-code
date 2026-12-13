import { expect, test } from "@playwright/test";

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
