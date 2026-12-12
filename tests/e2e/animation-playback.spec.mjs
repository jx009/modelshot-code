import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { previewDocument, sceneDocument, standaloneDocument } from "../../src/lib/domain/studio/animation-templates.js";

function storyboard() {
  return sceneDocument([0, 2].map(start => ({
    start, duration: 2, ready: true,
    html: `<h1 id="hero">Scene ${start / 2 + 1}</h1>`, css: "h1{margin:0}",
    tracks: [{ target: "#hero", start: 0, duration: 1, from: { opacity: 0 }, to: { opacity: 1 } }],
  })), 320, 180, 4);
}

async function openOffline(page, preview) {
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  page.on("request", request => { if (/^https?:/.test(request.url())) failures.push(request.url()); });
  await page.context().setOffline(true);
  await page.setContent(standaloneDocument(preview, 320, 180));
  const iframe = page.locator("iframe");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  const frame = page.frames().find(item => item.url() === "about:srcdoc");
  expect(frame).toBeDefined();
  await frame.waitForFunction(() => Boolean(window.mainTimeline));
  const seek = async time => {
    await iframe.evaluate((node, value) => node.contentWindow.postMessage({ type: "seek", time: value }, "*"), time);
    await expect.poll(() => frame.evaluate(() => window.mainTimeline.isActive() ? -1 : window.mainTimeline.time())).toBe(time);
  };
  return { frame, seek, failures };
}

test("offline HTML embeds GSAP and switches scenes in both directions", async ({ page }) => {
  const engine = (await readFile("node_modules/gsap/dist/gsap.min.js", "utf8")).replace(/<\/script/gi, "<\\/script");
  const { frame, seek, failures } = await openOffline(page, previewDocument("html", storyboard(), false, engine, 4));
  expect(await frame.evaluate(() => window.gsap.version)).toBe("3.13.0");
  await expect.poll(() => frame.evaluate(() => window.mainTimeline.time())).toBeGreaterThan(0);
  const scenes = frame.locator("section");
  await expect(scenes).toHaveCount(2);
  await seek(2);
  await expect(scenes.first()).toBeHidden();
  await expect(scenes.last()).toBeVisible();
  await seek(0.3);
  await expect(scenes.first()).toBeVisible();
  await expect(scenes.last()).toBeHidden();
  expect(failures).toEqual([]);
});

test("offline SVG seeks SMIL frames and replays after the end", async ({ page }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="1"><animate attributeName="r" from="1" to="11" dur="2s" fill="freeze"/></circle></svg>`;
  const { frame, seek, failures } = await openOffline(page, previewDocument("svg", svg, false, "", 2));
  await expect.poll(() => frame.evaluate(() => window.mainTimeline.time())).toBeGreaterThan(0);
  const radius = () => frame.locator("circle").evaluate(circle => circle.r.animVal.value);
  await seek(1);
  await expect.poll(radius).toBeCloseTo(6, 1);
  await seek(2);
  await expect.poll(radius).toBeCloseTo(11, 1);
  await page.getByRole("button", { name: /Replay/ }).click();
  await expect.poll(() => frame.evaluate(() => window.mainTimeline.isActive())).toBe(true);
  expect(failures).toEqual([]);
});

test("a thumbnail without GSAP stays paused at the requested scene", async ({ page }) => {
  const { frame, failures } = await openOffline(page, previewDocument("html", storyboard(), false, "", 4, 2.5));
  await expect(frame.locator("section").last()).toBeVisible();
  expect(await frame.evaluate(() => [window.mainTimeline.time(), window.mainTimeline.isActive()])).toEqual([2.5, false]);
  expect(failures).toEqual([]);
});
