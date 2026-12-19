// Standalone, offline. Run with node --test --test-concurrency=1 tests/video-watermark.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import { canvasSize, previewDocument, sceneDocument, standaloneDocument } from "../src/lib/domain/studio/animation-templates.js";
import { filmPreview } from "../src/lib/video/film-art.js";
import { lessonFilms } from "../src/lib/video/lesson-films.js";

const marker = "data-film-watermark";
const low = { bottom: 2, color: "#fff", size: 32, font: "system-ui", stroke: 0, background: "#192439de" };
const cue = { start: 0, end: 2, text: "一条时间线，读懂朝代更替" };
const shot = {
  html: `<div class="title">朝代更替</div>
    <svg width="100%" height="100%" viewBox="0 0 720 500">
      <circle cx="510" cy="203" r="62" fill="#d46138"/>
      <path d="M45 310 245 175 376 283 470 217 680 310Z" fill="#a5ab94"/>
      <path d="M45 310 200 241 325 302 420 250 680 310Z" fill="#536c62"/>
      <path d="M60 367H660" stroke="#976640" stroke-width="2"/>
      <g text-anchor="middle" font-size="28" fill="#523227">
        <text x="100" y="410">秦</text><text x="230" y="410">汉</text><text x="360" y="410">隋</text>
        <text x="490" y="410">唐</text><text x="620" y="410">宋</text>
      </g>
    </svg>`,
  css: '.title{position:absolute;top:16%;width:100%;text-align:center;font:700 8vmin serif;color:#523227}',
  tracks: [], duration: 2, start: 0, paper: "#f7eed9", subtitles: [cue],
};

test("source, poster and review frames stay clean and offline playback gets one mark", () => {
  const doc = sceneDocument([shot], 1280, 720, 2, "panel");
  for (const [kind, body] of [["html",doc], ["svg",'<svg xmlns="http://www.w3.org/2000/svg"></svg>']]) {
    assert.ok(!body.includes(marker));
    assert.ok(!previewDocument(kind, body, false, "", 2, 0).includes(marker));
    assert.ok(!previewDocument(kind, body, false, "", 2, null, { review: true }).includes(marker));
    const player = previewDocument(kind, body);
    assert.equal(standaloneDocument(player, 1280, 720).split(marker).length, 2);
    assert.match(player, /connect-src 'none'/);
  }
});

async function inspect(frame, time) {
  const sample = await frame.evaluate(async t => {
    await document.fonts.ready;
    window.mainTimeline.pause(t);
    const marks = document.querySelectorAll("[data-film-watermark]");
    const mark = marks[0], box = mark.getBoundingClientRect();
    const captions = [...document.querySelectorAll("section > div:nth-child(2)")].map(n => n.getBoundingClientRect());
    const style = getComputedStyle(mark);
    return {
      count: marks.length, copy: mark.textContent.trim(), color: style.color, opacity: Number(style.opacity),
      clicks: style.pointerEvents, rect: box.toJSON(), time: window.mainTimeline.time(),
      collision: captions.some(c => c.width && c.top < box.bottom && c.bottom > box.top && c.left < box.right && c.right > box.left),
    };
  }, time);
  assert.equal(sample.count, 1);
  assert.equal(sample.copy, "来塔绘梦");
  assert.equal(sample.time, time);
  assert.equal(sample.clicks, "none");
  assert.ok(sample.opacity > .3 && sample.opacity < .7);
  assert.equal(sample.collision, false);
  return sample;
}

test("sandbox playback keeps a single, unobtrusive mark across aspect ratios, cuts and seeks", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, locale: "zh-CN", serviceWorkers: "block" });
  await page.route("**/*", route => route.abort());
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  async function load(preview, width, height) {
    await page.setViewportSize({ width, height });
    await page.setContent('<style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts"></iframe>');
    await page.locator("iframe").evaluate((iframe, source) => new Promise(resolve => {
      iframe.onload = () => resolve();
      iframe.srcdoc = source;
    }), preview);
    return page.frames()[1];
  }
  for (const ratio of ["16:9", "9:16", "1:1", "4:3"]) {
    const [w,h] = canvasSize(ratio);
    const next = { ...shot, start: 2, transition: "fade" };
    const body = sceneDocument([shot,next], w, h, 4, "panel");
    const frame = await load(previewDocument("html", body), w, h);
    const first = await inspect(frame, 0);
    assert.equal(first.color, "rgb(37, 35, 43)");
    const box = first.rect;
    assert.ok(box.left >= w*.83 && box.top >= h*.94 && box.right < w && box.bottom < h);
    assert.ok(box.width*box.height < w*h*.004 && box.width > 90 && box.height > 18);
    for (const time of [2.1, 3.9, 1]) assert.deepEqual((await inspect(frame, time)).rect, box);
    await page.screenshot({ path: `test-results-watermark/light-${w}x${h}.png` });
  }

  const film = filmPreview(lessonFilms.find(item => item.id === "dynasty-river"), true);
  const { width, height, duration } = film;
  const frame = await load(film.preview, width, height);
  const chapter = film.scenes[4];
  const dark = await inspect(frame, chapter.start + chapter.duration*.82);
  assert.equal(dark.color, "rgb(255, 255, 255)");
  assert.ok(dark.rect.top >= height*.94);
  await page.screenshot({ path: "test-results-watermark/dynasty.png" });

  // A low caption in a later shot moves the whole film, never just that shot.
  const custom = film.scenes.map((s,i) => i === 4 ? { ...s, captionStyle: low } : s);
  const body = sceneDocument(custom, width, height, duration, "outline");
  const moved = await load(previewDocument("html", body), width, height);
  const start = await inspect(moved, 0);
  assert.ok(start.rect.top >= height*.12 && start.rect.top < height*.14);
  assert.deepEqual((await inspect(moved, dark.time)).rect, start.rect);
  await page.screenshot({ path: "test-results-watermark/low-captions.png" });

  const overlay = { ...shot, layers: [{ type: "text", x: 83, y: 94, w: 15, h: 6, text: "来源", start: 0, end: 2 }] };
  const placed = await load(previewDocument("html", sceneDocument([overlay], width, height, 2)), width, height);
  assert.ok((await inspect(placed, 1)).rect.right < width*.17);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle r="8"/></svg>';
  const vector = await load(previewDocument("svg", svg), width, height);
  await inspect(vector, 1);
  assert.equal(await vector.evaluate(() => document.querySelector("svg").getCurrentTime()), 1);
  await page.setContent(standaloneDocument(film.preview, width, height));
  const offline = page.frameLocator("iframe").locator("[data-film-watermark]");
  await offline.waitFor({ state: "visible", timeout: 4000 });
  assert.equal(await offline.count(), 1);
  assert.deepEqual(errors, []);
});
