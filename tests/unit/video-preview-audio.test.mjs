import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect, it } from "vitest";

// A short sound exclusively at the head. Skipping the first half second
// makes the entire sample silent, even if play() eventually succeeds.
function openingTone() {
  const rate = 24000, wav = Buffer.alloc(44 + rate * 2);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate * .16; i++) {
    wav.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + 2 * i);
  }
  return "data:audio/wav;base64," + wav.toString("base64");
}

it.skipIf(!existsSync(chromium.executablePath()))("hears the first syllable on cold start, replay and project re-entry", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    const modules = new Set(["preview-audio.js", "music-region.js", "audio-plan.js", "track-volume.js",
      "audio-library.js", "animation-score.js", "score-sampler.js", "score-bank.js", "film-capacity.mjs", "ducking.mjs", "clip-sources.js"]);
    await page.route("**/*", async route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (!name) return route.fulfill({ contentType: "text/html", body: `
        <button>Play</button>
        <script type="module">
          import { soundtrack } from "/preview-audio.js";
          window.soundtrack = soundtrack;
        </script>` });
      if (!modules.has(name)) return route.abort();
      const code = await readFile("src/lib/video/" + name, "utf8");
      return route.fulfill({ contentType: "application/javascript", body: code.replace("process.env.NEXT_PUBLIC_ANIMATION_FRAME_BUDGET", "undefined") });
    });
    await page.goto("https://preview.invalid/");
    await page.evaluate(src => {
      const { soundtrack } = window;
      const connect = GainNode.prototype.connect;
      const play = HTMLMediaElement.prototype.play;
      const cold = new WeakSet();
      let analyser, bus;
      GainNode.prototype.connect = function(destination, ...rest) {
        if (destination === this.context.destination) {
          analyser = this.context.createAnalyser();
          analyser.fftSize = 1024;
          connect.call(this, analyser);
        }
        return connect.call(this, destination, ...rest);
      };
      // Force an actual gap between canplay and the first decoded audio.
      HTMLMediaElement.prototype.play = async function() {
        if (!cold.has(this) && !this.src.endsWith("#fast")) {
          cold.add(this);
          await new Promise(resolve => setTimeout(resolve, 500));
        }
        return play.call(this);
      };
      window.runs = [];
      document.querySelector("button").onclick = async () => {
        if (window.runs.length === 2) { bus.close(); bus = null; }
        const voice = { src, kind: "voice", start: 0, duration: 1, volume: 1 };
        const music = { ...voice, kind: "music", volume: .1 };
        // In the reopened project the voice is ready 500 ms before the bed.
        bus ??= soundtrack(window.runs.length === 2 ? [{ ...voice, src: src + "#fast" }, music] : [voice]);
        const before = performance.now();
        let early = 0;
        const samples = new Float32Array(analyser.fftSize);
        const probe = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          early = Math.max(early, ...samples);
        }, 12);
        await bus.prepare(0, 1, { signal: new AbortController().signal });
        clearInterval(probe);
        const start = performance.now();
        let first = 0, tail = 0;
        function tick() {
          const time = (performance.now() - start) / 1000;
          bus.sync(time, true);
          analyser.getFloatTimeDomainData(samples);
          if (time < .2) first = Math.max(first, ...samples);
          if (time > .4) tail = Math.max(tail, ...samples);
          if (time < .55) return requestAnimationFrame(tick);
          bus.sync(time, false);
          window.runs.push({ first, tail, early, waited: start - before });
          if (window.runs.length === 3) bus.close();
        }
        tick();
      };
    }, openingTone());
    for (let i = 1; i <= 3; i++) {
      await page.locator("button").click();
      await page.waitForFunction(index => window.runs.length === index, i, { timeout: 4500 });
    }
    const runs = await page.evaluate(() => window.runs);
    for (const run of runs) {
      expect(run.early).toBeLessThan(.01);
      expect(run.first).toBeGreaterThan(.2);
      expect(run.tail).toBeLessThan(.01);
    }
    expect(runs[0].waited).toBeGreaterThanOrEqual(490);
    expect(runs[2].waited).toBeGreaterThanOrEqual(490);
  } finally { await browser.close(); }
}, 20000);
