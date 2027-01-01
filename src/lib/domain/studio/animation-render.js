import {illustrationAssets} from "../../video/illustrations.js";
import {verifiedFilmAudio} from "./film-audio-integrity.js";
import {playbackFiles} from "./animation-cast.js";
import {usedStickers} from "../../video/stickers.js";
import {filmNotices} from "./film-notices.js";
import {visualSources} from "../../video/clip-sources.js";
import {mixPlan,publicTrack,playbackTracks,sourceKey} from "../../video/audio-plan.js";
import { filmImage } from "../../video/film-templates.js";
import { tourPictures } from "../../video/tour-scene.js";
import { captionMode } from "../../video/animation-director.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import {pipeline} from "node:stream/promises";
import {PLATE_TYPE,encodePlates} from "../../video/plate-transport.mjs";
import { AppError, readBytes } from "../../http.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { imagePreview } from "../assets/preview.js";
import { ownedAsset } from "../assets/service.js";
import { activeTrack } from "./music-library.js";
import {frameScene,frameWindow,sourcePosition} from "../../video/frame-reference.js";
import {checkScene} from "./animation-checks.js";
import { canvasSize, previewDocument, sceneDocument, standaloneDocument } from "./animation-templates.js";
import {FILM_FPS,filmMediaBytes,renderRequestBytes,renderTimeoutMs} from "../../video/film-capacity.mjs";
import { playbackScore,renderScore } from "../../video/animation-score.js";
import { streamFilm } from "../../video/film-stream.js";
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
async function renderInputs(userId, session, files, times,signal,compact=true, deferred=null,plates=null) {
  const mode = projectMode(session, files);
  if (!["scenes", "svg"].includes(mode)) throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  try { checkProject(session, files); } catch { throw new AppError("ANIMATION_INVALID_FILE", 422); }
  const [width, height] = canvasSize(session.promptRatio), duration = session.promptDuration;
  const plan = readPlan(files), pictures = {}, audio = [], tracks = [];
  let scenes=timeline(files);
  if (mode==="scenes") files=playbackFiles(files,scenes);
  if (mode==="scenes" && times?.length===1) {
    const shot=frameScene(scenes,times[0],duration);
    if (!shot?.ready) throw new AppError("ANIMATION_FRAME_REFERENCE",422);
    const part=JSON.parse(files.get(scenePath(shot.index)));
    const {transition}=sourcePosition(shot,part,times[0]);
    scenes=frameWindow(scenes,shot.index,transition);
  }
  let remaining = filmMediaBytes(duration);
  function count(bytes) {
    remaining -= bytes.length;
    if (remaining < 0) throw new AppError("ANIMATION_MEDIA_LIMIT", 413);
    return bytes;
  }
  const encode=bytes=>count(bytes).toString("base64");
  if(plates) for(const id of illustrationAssets(scenes)) {
    pictures[id]="plate:"+plates.length;
    plates.push(id);
  }
  for (const scene of scenes.flatMap(visualSources)) {
    const { imageId } = scene;
    if (scene.film) for (const slot of ["art","icon"]) {
      const path = filmImage(scene.film,slot), key=`film:${scene.film}:${slot}`;
      if (path && !pictures[key]) {
        const bytes=await readFile(join(process.cwd(),"public",path));
        pictures[key]=`data:image/${slot==="icon" ? "png" : "webp"};base64,${encode(bytes)}`;
      }
    }
    if (imageId && !Object.hasOwn(pictures, imageId)) {
      const asset = await ownedAsset(userId, imageId);
      pictures[imageId] = `data:image/webp;base64,${encode(await imagePreview(asset, 1280, objectStorage()))}`;
    }
  }
  for (const {key,path} of tourPictures(scenes,width,height)) {
    if (!pictures[key]) pictures[key]=`data:image/webp;base64,${encode(await readFile(join(process.cwd(),"public",path)))}`;
  }
  for (const {key,src,bytes} of usedStickers(scenes)) {
    const image=await readFile(join(process.cwd(),"public",src));
    if (image.length!==bytes) throw new AppError("ANIMATION_MEDIA_MISSING",422);
    pictures[key]=`data:image/png;base64,${encode(image)}`;
  }
  const sources=new Map();
  const specs=times?[]:playbackTracks(mixPlan(plan || {},scenes,projectScore(files,duration),duration));
  if (deferred) specs.sort((a,b)=>a.start-b.start);
  for (const spec of specs) {
    if (deferred && !spec.volume) continue;
    const key=sourceKey(spec);
    const {duration:length,...track}=publicTrack(spec);
    if (key && sources.has(key)) {
      tracks.push({...track,length,...sources.get(key)});
      continue;
    }
    const input=audio.length;
    let type="audio/wav";
    if (spec.cues) {
      // Keep generated music off the transport/media budget. The player
      // and isolated worker synthesize the same duration-aware master.
      audio.push(compact ? playbackScore(spec.cues,spec.duration) :
        Buffer.from(renderScore(spec.cues,spec.duration).buffer).toString("base64"));
    } else {
      // Streaming readers only need the bytes. Preserve the MIME type for
      // legacy data URLs, standalone documents and the isolated renderer.
      const read=async cancel=>{
        if (spec.builtin) {
          type="audio/mpeg";
          return readFile(join(process.cwd(),"public",spec.builtin.src),{signal:cancel});
        }
        const asset=spec.library?(await activeTrack(spec.library)).asset:await ownedAsset(userId,spec.asset);
        type=asset.contentType;
        return verifiedFilmAudio(asset,objectStorage(),remaining,cancel);
      };
      if (deferred) {
        type=undefined;
        audio.push(null);
        deferred.push(async cancel=>count(await read(cancel)));
      } else audio.push(encode(await read(signal)));
    }
    if (key) sources.set(key,{input,type});
    tracks.push({...track,type,length,input});
  }
  const content = mode === "svg" ? files.get("animation.svg") : sceneDocument(scenes.map(scene => ({ ...scene, ...JSON.parse(files.get(scenePath(scene.index))),ready:false })), width, height, duration, captionMode(plan), pictures);
  const notices=times?"":await filmNotices(files,plan);
  const preview = previewDocument(session.kind, content, false, "", duration, null, { review: Boolean(times) });
  return { notices, preview, width, height, duration, times, audio, tracks };
}

export async function sharedDocument(userId, session, files, { playback = false, compact = playback, stream = false, signal, artSlots=false } = {}) {
  const inputs=playback && stream ? [] : null;
  const plates=playback && artSlots?[]:null;
  const { preview, width, height, duration, tracks, audio, notices } = await renderInputs(userId, session, files, null, signal,playback && (compact || stream),inputs,plates);
  // Only the compiled sandbox document and the public mix. Reused audio is sent once.
  if (playback) {
    const film={ kind: session.kind, preview, width, height, duration, tracks, audio, notices,...(plates?.length?{pictureCount:plates.length}:{}) };
    return inputs ? streamFilm(film,inputs,signal) : film;
  }
  return standaloneDocument(preview, width, height, tracks.map(({ type, length,input, ...track }) => ({
    ...track,src: `data:${type};base64,${audio[input]}`,duration:length,
  })),notices);
}

// MP4 response headers arrive only after all frames are encoded. Use the job
// deadline for this private connection and keep the output streamed to Web.
function requestVideo(url, body, headers, signal, readers) {
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const transport=readers?.length?{"Content-Type":PLATE_TYPE,"X-Manifest-Bytes":Buffer.byteLength(body)}:{"Content-Length":Buffer.byteLength(body)};
    const request = send(url, { method: "POST", signal, agent: false, headers: { ...headers,...transport } }, response => {
      if (response.statusCode===503) {
        response.destroy(); reject(new AppError("ANIMATION_RENDER_BUSY",503)); return;
      }
      if (response.statusCode===422 && response.headers["x-film-error"]==="ANIMATION_MIX_MISMATCH") {
        const error=new AppError("ANIMATION_MIX_MISMATCH",422);
        const shot=Number(response.headers["x-film-shot"]);
        if (Number.isSafeInteger(shot) && shot>0 && shot<=10000) error.shot=shot;
        response.destroy();reject(error);return;
      }
      const size = Number(response.headers["content-length"]);
      if (response.statusCode !== 200 || response.headers["x-film-mix"] !== "3" || response.headers["x-film-review"] !== "2" || response.headers["content-type"] !== "video/mp4" ||
          !Number.isSafeInteger(size) || size <= 0 || size > 128000000) {
        response.destroy();
        reject(new Error("Invalid renderer response"));
        return;
      }
      resolve({ body: Readable.toWeb(response), size });
    });
    request.on("error", reject);
    if(readers?.length) pipeline(Readable.from(encodePlates(body,readers),{objectMode:false}),request,{signal}).catch(reject);
    else request.end(body);
  }).catch(error => { if (["ANIMATION_RENDER_BUSY","ANIMATION_MIX_MISMATCH"].includes(error?.code)) throw error; throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503); });
}

// 给重画的页面拍一张，并量出标记过的控件的位置。渲染服务一次只做一件事，正忙时稍等再试。
// 返回 null 表示这台渲染服务还不支持（旧版本），调用方按“无法核对”处理。
export async function renderPage(html, width, height, signal) {
  if (!rendererEnabled()) return null;
  const url = new URL("/page", process.env.ANIMATION_RENDER_URL);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ANIMATION_RENDER_KEY}` };
  const body = JSON.stringify({ html, width, height });
  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(20000);
    const response = await fetch(url, { method: "POST", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers, body })
      .catch(() => { throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503); });
    if (response.status === 403 || response.status === 404) { await response.body?.cancel(); return null; }
    if (response.status === 503 && attempt < 5) {
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, 2500 + attempt * 1500));
      signal?.throwIfAborted();
      continue;
    }
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
      await response.body?.cancel();
      throw new AppError(response.status === 503 ? "ANIMATION_RENDER_BUSY" : "ANIMATION_RENDER_UNAVAILABLE", 503);
    }
    const { image, measure } = JSON.parse((await readBytes(response, 6000000)).toString("utf8"));
    if (typeof image !== "string" || !image.startsWith("/9j/") || !measure || !Array.isArray(measure.controls)) throw new AppError("ANIMATION_INVALID_FILE", 422);
    return { image: Buffer.from(image, "base64"), measure };
  }
}

export async function renderProgress(id) {
  const response=await fetch(new URL("/progress",process.env.ANIMATION_RENDER_URL),{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2500),
    headers:{Authorization:`Bearer ${process.env.ANIMATION_RENDER_KEY}`,"X-Export-Id":id}});
  if (!response.ok) return null;
  const {progress}=await response.json();
  return Number.isInteger(progress) && progress>=0 && progress<=96 ? progress : null;
}

export async function renderProject(userId, session, files, times, signal, jobId) {
  if (!rendererEnabled()) throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  const plates=times?null:[];
  const inputs = await renderInputs(userId, session, files, times,signal,true,null,plates);
  if(plates?.length) inputs.pictureCount=plates.length;
  return sendRender(inputs,{userId,signal,jobId,plates});
}

// The film is unfinished. Validate just the saved drawing that will enter the
// sandbox. Never send a user's screen recording, uploaded media or editor layers
// as an automatic reference. Exports and reviews still require checkProject.
export async function renderHandoffFrame(session,files,scenes,index) {
  const previous=scenes[index-2],next=scenes[index-1];
  if (!rendererEnabled() || session.kind!=="html" || !previous?.ready || !next || next.ready ||
      [previous,next].some(s=>s.tour || s.replay || s.film || s.imageId || s.illustration || s.panels || s.layers?.some(layer=>!layer.hidden))) return null;
  // Cuts belong to the incoming shot. Sample the final exported frame strictly
  // before this cut, even when the narration ends between two frame ticks.
  const time=(Math.ceil(next.start*FILM_FPS)-1)/FILM_FPS;
  const duration=session.promptDuration;
  if (!Number.isFinite(time) || time<previous.start || time>=next.start || time>duration) return null;
  const saved=playbackFiles(files,scenes,previous);
  const part=JSON.parse(saved.get(scenePath(previous.index)));
  if (part.pieces || part.vector || part.visualFallback || part.needsVisualReview) return null;
  checkScene(part,previous.duration);
  const {html,css,tracks}=part;
  const [width,height]=canvasSize(session.promptRatio);
  const shot={html,css,tracks,index:previous.index,ready:false,start:previous.start,duration:previous.duration,
    transition:previous.transition,paper:previous.paper,camera:previous.camera};
  const content=sceneDocument([shot],width,height,duration,"off");
  const preview=previewDocument("html",content,false,"",duration,null,{review:true});
  const [image]=await sendRender({preview,width,height,duration,times:[time],audio:[],tracks:[]},{frameTimeout:3000,frameLimit:160000});
  // Only a small, complete JPEG may enter the drawing request.
  const bytes=Buffer.from(image,"base64");
  return bytes.at(-2)===0xff && bytes.at(-1)===0xd9 ? image : null;
}

async function sendRender(inputs,{userId,signal,jobId,plates,frameTimeout=22000,frameLimit=1000000}) {
  const {times}=inputs;
  const timeout = AbortSignal.timeout(times ? frameTimeout : renderTimeoutMs(inputs.duration));
  const body = JSON.stringify(inputs);
  if (Buffer.byteLength(body)>renderRequestBytes(inputs.duration)) throw new AppError("ANIMATION_MEDIA_LIMIT", 413);
  const url = new URL(times ? "/frames" : "/mp4", process.env.ANIMATION_RENDER_URL);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ANIMATION_RENDER_KEY}` };
  if (jobId) headers["X-Export-Id"]=jobId;
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  if (!times) return requestVideo(url, body, headers, deadline,plates.map(id=>async()=>{
    deadline.throwIfAborted();
    const asset=await ownedAsset(userId,id);
    const bytes=await imagePreview(asset,1280,objectStorage());
    // Preserve the available frame size unless a very large film would
    // exhaust the renderer's bounded temporary storage.
    return bytes.length*plates.length<=190*1024*1024 ? bytes : imagePreview(asset,640,objectStorage());
  }));
  const response = await fetch(url, { method: "POST", redirect: "error", signal: deadline, headers, body })
    .catch(() => { throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503); });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    await response.body?.cancel();
    throw new AppError("ANIMATION_RENDER_UNAVAILABLE", 503);
  }
  const { frames } = JSON.parse((await readBytes(response, times.length * frameLimit + 1024)).toString("utf8"));
  if (!Array.isArray(frames) || frames.length !== times.length || !frames.every(frame => typeof frame === "string" && frame.startsWith("/9j/") && frame.length < frameLimit)) throw new AppError("ANIMATION_INVALID_FILE", 422);
  return frames;
}
