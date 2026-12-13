// Run from the private staging network, with the same renderer configuration as Web.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { previewDocument, sceneDocument } from "../src/lib/domain/studio/animation-templates.js";

const { ANIMATION_RENDER_KEY: key, ANIMATION_RENDER_URL: base } = process.env;
assert(base && key?.length >= 32, "Supply the staging renderer URL and key");
const ready=await fetch(new URL('/ready',base),{headers:{Authorization:`Bearer ${key}`},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
assert.equal(ready.status,200);
const capabilities=await ready.json();
assert.equal(capabilities.mix,3);assert.equal(capabilities.review,2);
assert.equal(capabilities.indexedAudio,true);assert.equal(capabilities.frames,true);
assert.equal(capabilities.busy,false,'Wait for the staging renderer to become idle');
const project = { width: 320, height: 180, duration: 1, audio: [], tracks: [] };
async function request(path, input, type) {
  const result = await fetch(new URL(path, base), {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(60000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...project, ...input }),
  });
  assert.equal(result.status, 200, `Renderer ${path} returned ${result.status}`);
  assert(result.headers.get("content-type")?.startsWith(type));
  return result;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="80" height="180" fill="navy"><animate attributeName="x" from="0" to="240" dur="1s" fill="freeze"/></rect></svg>`;
const first = previewDocument("svg", svg, false, "", 1);
const engine = (await readFile("node_modules/gsap/dist/gsap.min.js", "utf8")).replace(/<\/script/gi, "<\\/script");
const scene = { ready: true, start: 0, duration: 1, html: '<h1 id="title">动画 / Motion</h1>', css: "h1{margin:0;color:navy}",
  tracks: [{ target: "#title", start: 0, duration: 1, from: { y: 0 }, to: { y: 110 } }] };
const second = previewDocument("html", sceneDocument([scene], 320, 180, 1), false, engine, 1);

// One second of mono PCM. No account, asset storage or provider calls are needed.
function tone() {
  const rate = 16000, wav = Buffer.alloc(44 + rate * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.round(5000 * Math.sin(880 * Math.PI * i / rate)), 44 + i * 2);
  return wav.toString("base64");
}

for (const [kind, preview] of [["svg", first], ["html", second]]) {
  const snapshots = await request("/frames", { preview, times: [0, 0.8] }, "application/json");
  const { frames } = await snapshots.json();
  assert.equal(frames.length, 2);
  assert(frames.every(image => image.startsWith("/9j/")) && frames[0] !== frames[1], `${kind} keyframes did not move`);
  const sound = kind === "html" ? { audio: [tone()], tracks: [
    {kind:"voice",input:0,start:0,length:1,volume:.5,loop:false},
    {kind:"music",input:0,start:0,length:1,volume:.08,loop:true,offset:.3,region:{from:.25,to:.75},ducking:[[0,1]]},
  ] } : {};
  const mp4 = await request("/mp4", { preview, ...sound }, "video/mp4");
  assert.equal(mp4.headers.get('x-film-mix'),'3');assert.equal(mp4.headers.get('x-film-review'),'2');
  const input = Buffer.from(await mp4.arrayBuffer());
  assert.equal(input.length, Number(mp4.headers.get("content-length")));
  const { streams } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", "pipe:0"], {
    input, timeout: 10000, windowsHide: true, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
  }));
  const video = streams.find(stream => stream.codec_type === "video");
  assert.equal(video?.codec_name, "h264");
  assert.equal(video.width, project.width);
  assert.equal(video.height, project.height);
  assert.equal(video.avg_frame_rate, "24/1");
  assert.equal(Number(video.nb_frames), 24);
  assert(Math.abs(Number(video.duration) - project.duration) < 1 / 24);
  const audio = streams.filter(stream => stream.codec_type === "audio");
  assert.deepEqual(audio.map(stream => stream.codec_name), kind === "html" ? ["aac"] : []);
  console.log(`${kind} passed: 2 distinct keyframes, 24 H.264 frames, ${audio.length} audio track(s)`);
}
