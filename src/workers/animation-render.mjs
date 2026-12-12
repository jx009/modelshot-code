// Deploy separately, as an unprivileged user in a resource-limited, egress-denied container.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { chromium } from "playwright-core";

const key = process.env.ANIMATION_RENDER_KEY;
if (process.env.ANIMATION_RENDER_ISOLATED !== "true" || !key || key.length < 32) throw new Error("Isolated rendering host and private key required");
let busy = false;

async function encode(page, seek, project, directory, signal) {
  const fps = 24, args = ["-nostdin", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-vcodec", "mjpeg", "-i", "pipe:0"];
  const filters = [];
  for (const [i, track] of project.tracks.entries()) {
    const { start, length, volume, loop } = track;
    if (![start, length, volume].every(Number.isFinite) || start < 0 || length <= 0 || start + length > project.duration + 0.001 || typeof loop !== "boolean" || volume < 0 || volume > 1) throw new Error("Invalid audio");
    const path = join(directory, `${i}.audio`);
    await writeFile(path, Buffer.from(project.audio[i], "base64"));
    if (loop) args.push("-stream_loop", "-1");
    args.push("-protocol_whitelist", "file", "-format_whitelist", "mp3,wav,mov,ogg,flac,aac", "-i", path);
    filters.push(`[${i+1}:a]atrim=duration=${length},asetpts=PTS-STARTPTS,volume=${volume},adelay=${Math.round(start*1000)}:all=1[a${i}]`);
  }
  if (filters.length) {
    const mix = filters.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${filters.length}:normalize=0,alimiter=limit=0.95[mix]`;
    args.push("-filter_complex", [...filters, mix].join(";"), "-map", "0:v", "-map", "[mix]", "-c:a", "aac");
  }
  const output = join(directory, "output.mp4");
  args.push("-t", String(project.duration), "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-fs", "129000000", output);
  signal.throwIfAborted();
  const ffmpeg = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "ignore"], windowsHide: true, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } });
  const terminate = () => { if (ffmpeg.exitCode === null) ffmpeg.kill("SIGKILL"); };
  signal.addEventListener("abort", terminate, { once: true });
  ffmpeg.stdin.on("error", () => ffmpeg.kill());
  const closed = new Promise(resolve => {
    ffmpeg.once("error", () => { if (!ffmpeg.pid) resolve(-1); });
    ffmpeg.once("close", resolve);
  });
  try {
    for (let i = 0; i < project.duration * fps; i++) {
      signal.throwIfAborted();
      await seek(i / fps);
      const frame = await page.screenshot({ type: "jpeg", quality: 95 });
      await new Promise((resolve, reject) => ffmpeg.stdin.write(frame, error => error ? reject(error) : resolve()));
    }
    ffmpeg.stdin.end();
    if (await closed !== 0) throw new Error("Encoding failed");
    return output;
  } finally { signal.removeEventListener("abort", terminate); terminate(); await closed; }
}

async function render(project, frames, res, signal) {
  const { width, height, duration, times, preview } = project;
  if (!Array.isArray(project.audio) || !Array.isArray(project.tracks) || project.tracks.length !== project.audio.length || typeof preview !== "string" || !preview.length || (frames && project.audio.length)) throw new Error("Invalid payload");
  if (![width, height, duration].every(Number.isInteger) || width < 1 || height < 1 || Math.max(width, height) > 1280 || duration < 1 || duration > 120 || project.tracks.length > 14) throw new Error("Invalid project");
  if (frames && (!Array.isArray(times) || times.length > 12 || !times.every(t => Number.isFinite(t) && t >= 0 && t <= duration))) throw new Error("Invalid frame list");
  const browser = await chromium.launch({ chromiumSandbox: true, timeout: 10000, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  const abort = () => { void browser.close().catch(() => {}); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: frames ? 0.5 : 1, serviceWorkers: "block", offline: true, acceptDownloads: false });
    await context.route("**/*", route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.setContent('<style>body{margin:0}iframe{border:0;display:block;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts"></iframe>');
    await page.evaluate(source => new Promise(resolve => {
      const frame = document.querySelector("iframe");
      frame.onload = () => resolve(); frame.srcdoc = source;
    }), preview);
    const shot = page.frames()[1];
    await shot.evaluate(async () => {
      await document.fonts.ready;
      if (!window.mainTimeline || await window.mainTimeline.imagesReady === false) throw new Error("Incomplete frame");
    });
    const seek = time => shot.evaluate(t => {
      if (window.mainTimeline) window.mainTimeline.pause(t);
      else { const svg = document.querySelector("svg"); svg.pauseAnimations(); svg.setCurrentTime(t); }
    }, time);
    if (frames) {
      const images = [];
      for (const t of times) { await seek(t); images.push((await page.screenshot({ type: "jpeg", quality: 82 })).toString("base64")); }
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ frames: images }));
      return;
    }
    const directory = await mkdtemp(join(tmpdir(), "animation-"));
    try {
      const output = await encode(page, seek, project, directory, signal);
      const { size } = await stat(output);
      if (size < 1 || size >= 128000000) throw new Error("Invalid output size");
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": size });
      await pipeline(createReadStream(output), res, { signal });
    } finally { await rm(directory, { recursive: true, force: true }); }
  } finally { signal.removeEventListener("abort", abort); await browser.close(); }
}

createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
  if (req.method !== "POST" || !["/frames", "/mp4"].includes(req.url) || req.headers.authorization !== `Bearer ${key}`) return res.writeHead(403).end();
  if (Number(req.headers["content-length"]) > 26000000) return res.writeHead(413).end();
  if (busy) return res.writeHead(503).end();
  busy = true;
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  const timer = setTimeout(() => { controller.abort(); if (!req.complete) req.destroy(); }, req.url === "/frames" ? 21000 : 590000);
  try {
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 26000000) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    controller.signal.throwIfAborted();
    await render(JSON.parse(Buffer.concat(chunks).toString("utf8")), req.url === "/frames", res, controller.signal);
  } catch { if (!res.headersSent) res.writeHead(500).end(); else res.destroy(); }
  finally { clearTimeout(timer); busy = false; }
}).listen(Number(process.env.PORT || 8094), process.env.ANIMATION_RENDER_HOST || "127.0.0.1");
