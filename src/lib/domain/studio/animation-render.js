import { captionMode } from "../../video/animation-director.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import { AppError, readBytes } from "../../http.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { imagePreview } from "../assets/preview.js";
import { ownedAsset } from "../assets/service.js";
import { activeTrack } from "./music-library.js";
import { ANIMATION_MEDIA_BYTES, canvasSize, previewDocument, sceneDocument, standaloneDocument } from "./animation-templates.js";
import { renderScore } from "../../video/animation-score.js";
import { projectScore, checkProject, projectMode, readPlan, scenePath, timeline } from "./animation-project.js";

let gsapSource;
export function animationEngine() {
  gsapSource ??= readFile(join(process.cwd(), "node_modules/gsap/dist/gsap.min.js"), "utf8")
    .then(source => source.replace(/<\/script/gi, "<\\/script"))
    .catch(() => { console.warn("[ANIMATION_GSAP_UNAVAILABLE]"); return ""; });
  return gsapSource;
}

export const rendererEnabled = () => Boolean(process.env.ANIMATION_RENDER_URL && process.env.ANIMATION_RENDER_KEY?.length >= 32);

// Only validated declarative scenes / SMIL are eligible for offline rendering. Never accept HTML from the request.
async function renderInputs(userId, session, files, times) {
  const mode = projectMode(session, files);
  if (!["scenes", "svg"].includes(mode)) throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  try { checkProject(session, files); } catch { throw new AppError("ANIMATION_INVALID_FILE", 422); }
  const [width, height] = canvasSize(session.promptRatio), duration = session.promptDuration;
  const plan = readPlan(files), scenes = timeline(files), pictures = {}, audio = [], tracks = [];
  let remaining = ANIMATION_MEDIA_BYTES;
  function encode(bytes) {
    remaining -= bytes.length;
    if (remaining < 0) throw new AppError("ANIMATION_MEDIA_LIMIT", 413);
    return bytes.toString("base64");
  }
  async function addTrack(asset, start, length, volume, loop) {
    if (asset.bytes > remaining || !asset.contentType.startsWith("audio/")) throw new AppError("ANIMATION_MEDIA_LIMIT", 413);
    audio.push(encode(await objectStorage().get(asset.objectKey)));
    tracks.push({ start, length, volume, loop, type: asset.contentType });
  }
  for (const scene of scenes) {
    const { imageId, voiceId } = scene;
    if (imageId && !Object.hasOwn(pictures, imageId)) {
      const asset = await ownedAsset(userId, imageId);
      pictures[imageId] = `data:image/webp;base64,${encode(await imagePreview(asset, 1280, objectStorage()))}`;
    }
    if (!times && voiceId) await addTrack(await ownedAsset(userId, voiceId), scene.start, scene.duration, 1, false);
  }
  if (!times && plan?.speechAsset) await addTrack(await ownedAsset(userId,plan.speechAsset),0,duration,1,false);
  if (!times && plan?.musicAsset) await addTrack(await ownedAsset(userId,plan.musicAsset),0,duration,plan.volume,true);
  if (!times && plan?.music) await addTrack((await activeTrack(plan.music)).asset, 0, duration, plan.volume, true);
  if (!times && plan?.scoreVolume !== 0) {
    const pcm = renderScore(projectScore(files, duration), duration);
    if (pcm) {
      audio.push(encode(Buffer.from(pcm.buffer)));
      tracks.push({ type: "audio/wav", start: 0, length: duration, volume: plan?.scoreVolume ?? 1, loop: false });
    }
  }
  const content = mode === "svg" ? files.get("animation.svg") : sceneDocument(scenes.map(scene => ({ ...scene, ...JSON.parse(files.get(scenePath(scene.index))) })), width, height, duration, captionMode(plan), pictures);
  return { preview: previewDocument(session.kind, content, false, mode === "svg" ? "" : await animationEngine(), duration), width, height, duration, times, audio, tracks };
}

export async function sharedDocument(userId, session, files) {
  const { preview, width, height, tracks, audio } = await renderInputs(userId, session, files);
  return standaloneDocument(preview, width, height, tracks.map(({ type, start, length, volume, loop }, i) => ({
    src: `data:${type};base64,${audio[i]}`, start, duration: length, volume, loop,
  })));
}

// MP4 response headers arrive only after all frames are encoded. Use the job
// deadline for this private connection and keep the output streamed to Web.
function requestVideo(url, body, headers, signal) {
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = send(url, { method: "POST", signal, agent: false, headers: { ...headers, "Content-Length": Buffer.byteLength(body) } }, response => {
      const size = Number(response.headers["content-length"]);
      if (response.statusCode !== 200 || response.headers["content-type"] !== "video/mp4" ||
          !Number.isSafeInteger(size) || size <= 0 || size > 128000000) {
        response.destroy();
        reject(new Error("Invalid renderer response"));
        return;
      }
      resolve({ body: Readable.toWeb(response), size });
    });
    request.on("error", reject);
    request.end(body);
  }).catch(() => { throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503); });
}

export async function renderProject(userId, session, files, times, signal) {
  if (!rendererEnabled()) throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  const inputs = await renderInputs(userId, session, files, times);
  const timeout = AbortSignal.timeout(times ? 22000 : 600000);
  const body = JSON.stringify(inputs);
  if (Buffer.byteLength(body) > 26000000) throw new AppError("ANIMATION_MEDIA_LIMIT", 413);
  const url = new URL(times ? "/frames" : "/mp4", process.env.ANIMATION_RENDER_URL);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ANIMATION_RENDER_KEY}` };
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  if (!times) return requestVideo(url, body, headers, deadline);
  const response = await fetch(url, { method: "POST", redirect: "error", signal: deadline, headers, body })
    .catch(() => { throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503); });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    await response.body?.cancel();
    throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  }
  const { frames } = JSON.parse((await readBytes(response, times.length * 1000000 + 1024)).toString("utf8"));
  if (!Array.isArray(frames) || frames.length !== times.length || !frames.every(frame => typeof frame === "string" && frame.startsWith("/9j/") && frame.length < 1000000)) throw new AppError("ANIMATION_INVALID_FILE", 422);
  return frames;
}
