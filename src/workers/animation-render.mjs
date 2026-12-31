// Deploy separately, as an unprivileged user in a resource-limited, egress-denied container.
import { createServer } from "node:http";
import { spawn,execFile } from "node:child_process";
import { promisify } from "node:util";
import {PLATE_TYPE,receivePlates} from "../lib/video/plate-transport.mjs";
import {FILM_FPS,MAX_FILM_SECONDS,renderRequestBytes,renderTimeoutMs,videoRateLimit} from "../lib/video/film-capacity.mjs";
import {renderScore} from "../lib/video/animation-score.js";
import {mixGraph,verifyNarration,verifyOutput} from "./animation-audio.mjs";
import { createReadStream } from "node:fs";
import {mkdtemp,rm,stat,writeFile,readFile} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { chromium } from "playwright-core";
import {MEASURE_PAGE} from "../lib/video/page-measure.mjs";

const key = process.env.ANIMATION_RENDER_KEY;
if (process.env.ANIMATION_RENDER_ISOLATED !== "true" || !key || key.length < 32) throw new Error("Isolated rendering host and private key required");
let busy = false, activeJob=null;

const renderEnv={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot};
const samples=buf=>new Int16Array(buf.buffer,buf.byteOffset,buf.byteLength/2);
async function decodeAudio(path,duration,signal) {
  const {stdout}=await promisify(execFile)("ffmpeg",["-nostdin","-threads","1","-v","error","-xerror","-protocol_whitelist","file",
    "-i",path,"-map","0:a:0","-vn","-t",String(duration),"-ac","1","-ar","8000","-f","s16le","pipe:1"],{
    encoding:"buffer",signal,timeout:18000,maxBuffer:Math.ceil(duration+1)*16000,windowsHide:true,env:renderEnv,
  });
  return stdout;
}

// Encode the soundtrack once. A failed voice check must not cost thousands
// of browser captures. Mux these exact packets into the final MP4.
async function encodeAudio(project,directory,signal) {
  if (!project.tracks.length) return null;
  const path=join(directory,"mix.m4a");
  const args=["-nostdin","-v","error","-xerror"];
  const dry=join(directory,"voice.s16le");
  let synthesized=0,stereo=false;
  for (const [i,source] of project.audio.entries()) {
    signal.throwIfAborted();
    const path=join(directory,`${i}.audio`);
    if (typeof source==="string") {
      await writeFile(path,Buffer.from(source,"base64"));
      continue;
    }
    const stem=project.tracks.find((t,j)=>(t.input ?? j)===i);
    if (++synthesized>2 || !["score","effects"].includes(stem?.kind) ||
        !Array.isArray(source?.cues) || !source.cues.length || source.duration!==stem.length ||
        source.duration>project.duration+.001) throw new Error("Invalid generated track");
    const wav=renderScore(source.cues,source.duration);
    stereo ||= new DataView(wav.buffer).getUint16(22,true)===2;
    await writeFile(path,wav);
  }
  const graph=mixGraph(project.tracks,project.duration,stereo,0);
  for (const [i, track] of project.tracks.entries()) {
    const path = join(directory, `${track.input ?? i}.audio`);
    if (track.loop && !track.region) args.push("-stream_loop", "-1");
    args.push("-protocol_whitelist", "file", "-format_whitelist", "mp3,wav,mov,ogg,flac,aac", "-i", path);
  }
  args.push("-filter_complex_threads","1","-filter_complex",graph.filter,"-map","[mix]","-t",String(project.duration),
    "-c:a","aac","-b:a",stereo?"192k":"128k","-threads","1",path);
  if (graph.check) args.push("-map","[reference]","-t",String(project.duration),"-ac","1","-ar","8000","-f","s16le",dry);
  await promisify(execFile)("ffmpeg",args,{signal,timeout:90000,maxBuffer:65536,windowsHide:true,env:renderEnv});
  if (!graph.check) return {path};
  const reference=samples(await readFile(dry));
  const verified=await decodeAudio(path,project.duration,signal);
  verifyNarration(reference,samples(verified),project.tracks);
  return {path,reference,verified};
}

async function encode(page, seek, project, directory, signal) {
  const audio=await encodeAudio(project,directory,signal);
  const fps=FILM_FPS,args=["-nostdin","-loglevel","error","-threads","1","-filter_threads","1",
    "-f","image2pipe","-framerate",String(fps),"-vcodec","mjpeg","-i","pipe:0"];
  if (audio) args.push("-protocol_whitelist","file","-i",audio.path,"-map","0:v","-map","1:a","-c:a","copy");
  if (project.notices) {
    if (typeof project.notices!=="string" || Buffer.byteLength(project.notices)>90000 || project.notices.includes("\0")) throw new Error("Invalid notices");
    args.push("-metadata",`comment=${project.notices}`);
  }
  const output = join(directory, "output.mp4");
  args.push("-t", String(project.duration), "-c:v", "libx264", "-threads", "1", "-preset", "veryfast", "-crf", "19",
    ...videoRateLimit(project.duration,!!audio), "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-fs", "129000000", output);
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
    // Use the same nearest-frame count as verifyOutput. Audio retains the exact film duration.
    const frameCount = Math.round(project.duration * fps);
    for (let i = 0; i < frameCount; i++) {
      signal.throwIfAborted();
      await seek(i / fps);
      const frame = await page.screenshot({ type: "jpeg", quality: 95 });
      await new Promise((resolve, reject) => ffmpeg.stdin.write(frame, error => error ? reject(error) : resolve()));
      if (activeJob) activeJob.progress=Math.floor(95*(i+1)/frameCount);
    }
    ffmpeg.stdin.end();
    if (await closed !== 0) throw new Error("Encoding failed");
    const {stdout}=await promisify(execFile)("ffprobe",["-v","error","-show_entries","stream=codec_type,codec_name,width,height,duration,nb_frames,avg_frame_rate","-of","json",output],{
      signal,timeout:12000,maxBuffer:65536,windowsHide:true,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot},
    });
    verifyOutput(JSON.parse(stdout),project,fps);
    if (audio?.verified) {
      if (activeJob) activeJob.progress=96;
      const final=await decodeAudio(output,project.duration,signal);
      if (!final.equals(audio.verified)) verifyNarration(audio.reference,samples(final),project.tracks);
    }
    return output;
  } finally { signal.removeEventListener("abort", terminate); terminate(); await closed; }
}

async function render(project, frames, res, signal, pictures) {
  const { width, height, duration, times, preview } = project;
  if (!Array.isArray(project.audio) || !Array.isArray(project.tracks) || project.audio.length>project.tracks.length || project.tracks.some((track,i)=>{ const n=track.input ?? i;return !Number.isInteger(n) || n<0 || n>=project.audio.length; }) || typeof preview !== "string" || !preview.length || (frames && project.audio.length)) throw new Error("Invalid payload");
  if (![width, height].every(Number.isInteger) || !Number.isFinite(duration) || width < 1 || height < 1 || Math.max(width, height) > 1280 || duration < 1 || duration > MAX_FILM_SECONDS || project.tracks.length > 64) throw new Error("Invalid project");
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
    const seek = async time => {
      const pending=await shot.evaluate(t => {
        if (window.mainTimeline) window.mainTimeline.pause(t);
        else { const svg = document.querySelector("svg"); svg.pauseAnimations(); svg.setCurrentTime(t); }
        const missing=window.mainTimeline?.missingPictures?.() || [];
        return missing.length || window.mainTimeline?.decodingPictures?.() ? missing : null;
      }, time);
      if(!pending) return;
      for(const slot of new Set(pending)) {
        if(!pictures || !Number.isSafeInteger(slot) || slot<0 || slot>=project.pictureCount) throw Error("Missing picture");
        const data=await readFile(join(pictures,String(slot)),{signal});
        await shot.evaluate(({slot,src})=>window.mainTimeline.mountPlate(slot,src),{slot,src:"data:image/webp;base64,"+data.toString("base64")});
      }
      await shot.evaluate(()=>window.mainTimeline.decodePictures());
    };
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
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": size, "X-Film-Mix":"3","X-Film-Review":"2" });
      await pipeline(createReadStream(output), res, { signal });
    } finally { await rm(directory, { recursive: true, force: true }); }
  } finally { signal.removeEventListener("abort", abort); await browser.close(); }
}

// One still of a rebuilt screenshot page, plus where its marked controls ended up.
// The document comes from the application after its own markup checks. It is
// still loaded in a script-less sandbox, offline, like every film.
async function snapshot(project, res, signal) {
  const {width, height, html} = project;
  if (![width, height].every(Number.isInteger) || width < 16 || height < 16 || Math.max(width, height) > 1280 || typeof html !== "string" || !html.length || html.length > 3000000) throw new Error("Invalid page");
  const browser = await chromium.launch({ chromiumSandbox: true, timeout: 10000, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  const abort = () => { void browser.close().catch(() => {}); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: "block", offline: true, acceptDownloads: false });
    await context.route("**/*", route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.setContent('<style>body{margin:0}iframe{border:0;display:block;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts"></iframe>');
    await page.evaluate(source => new Promise(resolve => {
      const frame = document.querySelector("iframe");
      frame.onload = () => resolve(); frame.srcdoc = source;
    }), html);
    const frame = page.frames()[1];
    await frame.evaluate(async () => { await document.fonts.ready; });
    const measure = await frame.evaluate(MEASURE_PAGE);
    const image = (await page.screenshot({ type: "jpeg", quality: 90 })).toString("base64");
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ image, measure }));
  } finally { signal.removeEventListener("abort", abort); await browser.close(); }
}

createServer({ requestTimeout: 180000, headersTimeout: 10000 }, async (req, res) => {
  if (req.headers.authorization !== `Bearer ${key}`) return res.writeHead(403).end();
  if (req.method==="GET" && req.url==="/ready") return res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"})
    .end(JSON.stringify({mix:3,review:2,indexedAudio:true,frames:true,pages:true,busy}));
  const job=req.headers["x-export-id"];
  if (req.method==="GET" && req.url==="/progress") {
    if (!job || job!==activeJob?.id) return res.writeHead(404).end();
    return res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify({progress:activeJob.progress}));
  }
  if (req.method!=="POST" || !["/frames","/mp4","/page"].includes(req.url)) return res.writeHead(403).end();
  const maxBytes=renderRequestBytes(MAX_FILM_SECONDS);
  if (Number(req.headers["content-length"])>maxBytes) return res.writeHead(413).end();
  if (busy) return res.writeHead(503).end();
  busy = true;
  activeJob=job && req.url==="/mp4" ? {id:job,progress:0}:null;
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  const expire=()=>{controller.abort(); if (!req.complete) req.destroy();};
  const withPictures=req.url==="/mp4" && req.headers["content-type"]===PLATE_TYPE;
  let timer=setTimeout(expire,withPictures?180000:21000);
  let pictures;
  try {
    let project,size=0;
    if(withPictures) {
      pictures=await mkdtemp(join(tmpdir(),"plates-"));
      size=Number(req.headers["x-manifest-bytes"]);
      project=await receivePlates(req,size,maxBytes,(slot,bytes)=>writeFile(join(pictures,String(slot)),bytes,{signal:controller.signal}));
    } else {
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size>maxBytes) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      controller.signal.throwIfAborted();
      project=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      chunks.length=0;
    }
    if (req.url==="/page") {
      await snapshot(project,res,controller.signal);
      return;
    }
    if (size>renderRequestBytes(project.duration)) return res.writeHead(413).end();
    if (req.url==="/mp4") {
      clearTimeout(timer);
      timer=setTimeout(expire,renderTimeoutMs(project.duration)-10000);
    }
    await render(project,req.url==="/frames",res,controller.signal,pictures);
  } catch (error) {
    if (res.headersSent) res.destroy();
    else if (error.code==="ANIMATION_MIX_MISMATCH") {
      console.warn(JSON.stringify({code:error.code,reason:error.reason,shot:error.shot,atMs:error.at}));
      res.writeHead(422,{"X-Film-Error":error.code,
        ...(Number.isSafeInteger(error.shot) && error.shot>0 ? {"X-Film-Shot":String(error.shot)} : {})}).end();
    }
    else res.writeHead(500).end();
  }
  finally {
    clearTimeout(timer);
    if(pictures) await rm(pictures,{recursive:true,force:true}).catch(()=>{});
    busy = false; activeJob=null;
  }
}).listen(Number(process.env.PORT || 8094), process.env.ANIMATION_RENDER_HOST || "127.0.0.1");
