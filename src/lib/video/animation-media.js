import {musicPosition} from "./music-region.js";
import {usedStickers} from "./stickers.js";
import {locateFailure} from "./media-locations.js";
import {readMention,mentionedImage} from "./image-references.js";
import {visualSources} from "./clip-sources.js";
import {mixPlan,mixGain,publicTrack,playbackTracks} from "./audio-plan.js";
import {audioLane} from "./track-volume.js";
import { filmImage } from "./film-templates.js";
import { renderScore } from "./animation-score.js";
import { ANIMATION_MEDIA_BYTES, previewDocument, sceneDocument, standaloneDocument } from "../domain/studio/animation-templates.js";

// Only owned resources from the application's authenticated media routes enter a project.
async function dataUrl(url, signal, budget, kind) {
  const privateAudio=kind==="audio" && url.startsWith("/api/");
  const response = await fetch(url, { signal, redirect: "error",...(privateAudio?{cache:"no-store"}:{}) });
  const length=Number(response.headers.get("content-length"));
  const type=response.headers.get("content-type") || "";
  const error=code=>Object.assign(new Error(),{code});
  if (!response.ok || !type.startsWith(kind+"/") || length>budget.left || !response.body) {
    await response.body?.cancel();
    throw error(length>budget.left?"ANIMATION_MEDIA_LIMIT":"ANIMATION_MEDIA_MISSING");
  }
  // Content-Length may be absent after a proxy. Enforce the budget on actual
  // bytes before allocating a data URL or accepting a complete media source.
  const reader=response.body.getReader(),parts=[];
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) break;
      budget.left-=value.byteLength;
      if (budget.left<0) {await reader.cancel();throw error("ANIMATION_MEDIA_LIMIT");}
      parts.push(value);
    }
  } finally {reader.releaseLock();}
  const blob=new Blob(parts,{type});
  if (!blob.size || (length && !response.headers.has("content-encoding") && blob.size!==length)) throw error("ANIMATION_MEDIA_MISSING");
  if (privateAudio) {
    // Immutable asset and library endpoints return the SHA-256 as a strong
    // ETag. Some proxies strip ETags; server delivery still verifies storage.
    const hash=response.headers.get("etag")?.match(/^"([a-f0-9]{64})"$/i)?.[1];
    if (hash && globalThis.crypto?.subtle) {
      const digest=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
      const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
      if (hex!==hash.toLowerCase()) throw error("ANIMATION_MEDIA_MISSING");
    }
  }
  signal?.throwIfAborted();
  return blobUrl(blob);
}

function blobUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function filmPictures(id, signal, thumb=false, pictures={}, budget={ left:ANIMATION_MEDIA_BYTES }) {
  for (const slot of ["art","icon"]) {
    const path=filmImage(id,slot,thumb), key=`film:${id}:${slot}`;
    if (path && !pictures[key]) pictures[key]=await dataUrl(path,signal,budget,"image");
  }
  return pictures;
}

async function stickerPictures(file,scenes,pictures,budget,signal) {
  for (const {id,key,src} of usedStickers(scenes)) {
    try {
      pictures[key]=file.pictures?.[key] || await dataUrl(src,signal,budget,"image");
    } catch (error) {
      signal?.throwIfAborted();throw locateFailure(error,file,{kind:'image',sticker:id});
    }
  }
}

// Load at most one shot. Do not decode the whole soundtrack on each drag.
export async function layerDocument(file,scene,width,height,captions,signal) {
  const pictures={},budget={left:ANIMATION_MEDIA_BYTES};
  const source=JSON.parse(file.sources[`scenes/${scene.index}.json`]);
  const original=file.scenes[scene.index-1];
  const panels=original.panels?.map((panel,i)=>({...panel,...scene.panels?.[i]}));
  const shot={...scene,...source,panels,ready:false,start:0};
  for (const {imageId,film} of visualSources(shot)) {
    if (film) {
      for (const slot of ['art','icon']) {
        const key=`film:${film}:${slot}`;
        if (file.pictures?.[key]) pictures[key]=file.pictures[key];
      }
      await filmPictures(film,signal,false,pictures,budget);
    }
    if (imageId && !Object.hasOwn(pictures,imageId)) pictures[imageId]=file.pictures?.[imageId] ||
      await dataUrl(`/api/assets/${encodeURIComponent(imageId)}?delivery=proxy&preview=1280`,signal,budget,'image');
  }
  await stickerPictures(file,[shot],pictures,budget,signal);
  return previewDocument('html',sceneDocument([shot],width,height,scene.duration,captions,pictures,true),false,'',scene.duration,0);
}

// Synthesis can take longer than fetching the first frame. Transfer the
// finished PCM off the worker without cloning the full soundtrack.
async function scoreUrl(spec,signal) {
  let worker;
  let stop;
  try {
    signal?.throwIfAborted();
    const pcm=await new Promise((resolve,reject)=>{
      worker=new Worker(new URL("../../workers/animation-score.worker.js",import.meta.url),{type:"module"});
      worker.onmessage=event=>resolve(event.data);
      worker.onerror=()=>reject(new Error("SCORE_WORKER"));
      stop=()=>reject(signal.reason);
      signal?.addEventListener("abort",stop,{once:true});
      worker.postMessage({cues:spec.cues,duration:spec.duration});
    });
    return blobUrl(new Blob([pcm],{type:"audio/wav"}));
  } catch {
    signal?.throwIfAborted();
    return blobUrl(new Blob([renderScore(spec.cues,spec.duration)],{type:"audio/wav"}));
  } finally {
    if (stop) signal?.removeEventListener("abort",stop);
    worker?.terminate();
  }
}

// Cap simultaneous requests across pictures, dialogue and effects. The byte
// budget is shared and decremented synchronously as each response arrives.
export async function loadMediaBatch(tasks,signal) {
  let index=0;
  const controller=new AbortController();
  const linked=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  async function consume() {
    while (index<tasks.length) {
      linked.throwIfAborted();
      await tasks[index++](linked);
    }
  }
  try {await Promise.all(Array.from({length:Math.min(3,tasks.length)},consume));}
  finally {controller.abort();}
}

function scenePreview(file,{width,height,duration},pictures) {
  const parts=file.scenes.map(scene=>({...scene,...(scene.ready ? JSON.parse(file.sources[`scenes/${scene.index}.json`]) : {html:"",css:"",tracks:[]})}));
  return previewDocument("html",sceneDocument(parts,width,height,duration,file.captions,pictures),false,"",duration);
}

export async function prepareAnimation(file, session, signal, onVisuals) {
  if ((!file.preview && !file.compilePreview) || !["scenes","svg"].includes(file.mode)) return file;
  const pictures={},budget={left:ANIMATION_MEDIA_BYTES},images=new Map(),sounds=new Map();
  const {width,height,duration}=session;
  for (const {imageId,film} of file.scenes.flatMap(visualSources)) {
    if (film) images.set(`film:${film}`,async linked=>{
      try {await filmPictures(film,linked,false,pictures,budget);}
      catch(error) {linked.throwIfAborted();throw locateFailure(error,file,{kind:"image",film});}
    });
    if (imageId) images.set(imageId,async linked=>{
      try {pictures[imageId]=await dataUrl(`/api/assets/${encodeURIComponent(imageId)}?delivery=proxy&preview=1280`,linked,budget,"image");}
      catch(error) {linked.throwIfAborted();throw locateFailure(error,file,{kind:"image",asset:imageId});}
    });
  }
  if (usedStickers(file.scenes).length) images.set("stickers:",linked=>stickerPictures(file,file.scenes,pictures,budget,linked));
  const specs=mixPlan(file,file.scenes,file.score || [],duration);
  let preview=file.preview,remaining=images.size;
  function showPicture() {
    if (file.mode==="scenes" && (file.compilePreview || images.size)) preview=scenePreview(file,session,pictures);
    if (specs.length && onVisuals && !signal?.aborted) onVisuals({...file,preview,pictures,preparing:true,tracks:specs.map(publicTrack)});
  }
  if (!remaining) showPicture();
  const tasks=[...images.values()].map(load=>async linked=>{
    await load(linked);
    if (!--remaining) showPicture();
  });
  const paths=specs.map(spec=>{
    if (spec.cues) return spec;
    return spec.builtin ? spec.builtin.src : spec.library ? `/api/video/music/${encodeURIComponent(spec.library)}/audio` : `/api/assets/${encodeURIComponent(spec.asset)}`;
  });
  const queued=new Set();
  // Start the score alongside the first network transfers.
  for (const [index,spec] of specs.entries()) {
    const path=paths[index];
    if (queued.has(path)) continue;
    queued.add(path);
    if (spec.cues) tasks.unshift(async linked=>sounds.set(path,await scoreUrl(spec,linked)));
    else tasks.push(async linked=>{
      try {sounds.set(path,await dataUrl(path,linked,budget,"audio"));}
      catch(error) {linked.throwIfAborted();throw locateFailure(error,file,spec,specs);}
    });
  }
  await loadMediaBatch(tasks,signal);
  signal?.throwIfAborted();
  const tracks=specs.map((spec,index)=>({...publicTrack(spec),src:sounds.get(paths[index])}));
  if (file.mode==="svg") return {...file,tracks};
  return {...file,preview,pictures,tracks,content:file.content?standaloneDocument(preview,width,height,tracks,file.notices):undefined};
}

// Having the bytes (usually a data URL) doesn't mean the element has decoded
// them. Seek once, after metadata, and wait for playable data at *that* point.
// Never play a sacrificial sample: it would also count towards recorded().
function cueTrack(node,time,speed,signal) {
  const {audio,start,tempo=1}=node;
  return new Promise((resolve,reject)=>{
    let positioned=false;
    function check() {
      if (audio.error) return reject(audio.error);
      if (audio.readyState<1) return;
      if (!positioned) {
        positioned=true;
        const target=musicPosition(node,Math.max(0,time-start)*tempo,audio.duration);
        if (!node.loop && target>=audio.duration) return resolve();
        try {
          if (audio.playbackRate!==speed*tempo) audio.playbackRate=speed*tempo;
          if (Math.abs(audio.currentTime-target)>.001) audio.currentTime=target;
        } catch (error) { reject(error);return; }
      }
      if (!audio.seeking && audio.readyState>=3) {
        node.cued=audio.currentTime;
        resolve();
      }
    }
    for (const name of ["loadedmetadata","seeked","canplay","error"]) audio.addEventListener(name,check,{signal});
    audio.preload="auto";
    check();
  });
}

// A private Web Audio bus records only project audio, never tab or microphone audio.
export function soundtrack(tracks, onFailure) {
  const context = new AudioContext(), output = context.createMediaStreamDestination();
  // Muting the monitor must never strip the recorded soundtrack.
  const monitor = context.createGain();
  monitor.connect(context.destination);
  const nodes = playbackTracks(tracks).map(track => {
    const local = track.cues ? URL.createObjectURL(new Blob([renderScore(track.cues, track.duration)], { type: "audio/wav" })) : null;
    const audio = new Audio(local || track.src);
    audio.loop = track.loop && !track.region;
    const source = context.createMediaElementSource(audio), gain = context.createGain();
    gain.gain.value = track.volume;
    const listening=context.createGain();
    source.connect(gain); gain.connect(output); gain.connect(listening); listening.connect(monitor);
    return { ...track, lane:audioLane(track), audio, local, gain, listening, listenLevel:1 };
  });
  return {
    stream: output.stream,
    recorded() {
      if (context.state!=="running" || !output.stream.getAudioTracks().some(t=>t.readyState==="live" && !t.muted)) return false;
      return nodes.every(track=>!track.volume || playedWindow(track,track.audio.played));
    },
    unlock() { return context.resume(); },
    async prepare(time,speed,{signal,end=Infinity,recording=false}) {
      signal.throwIfAborted();
      const events=new AbortController();
      let timer;
      try {
        // Resume within the click. Don't advance the film while the audio
        // device is waking up, but don't wait on dialogue many shots away.
        const resumed=context.resume();
        const limit=Math.min(end,time+.35*speed);
        const opening=nodes.filter(n=>n.volume && (recording || n.listenLevel) &&
          n.start<limit && n.start+n.duration>time);
        const interrupted=new Promise((_,reject)=>{
          signal.addEventListener("abort",()=>reject(signal.reason),{signal:events.signal});
          timer=setTimeout(()=>reject(new Error("AUDIO_START_TIMEOUT")),8000);
        });
        await Promise.race([interrupted,Promise.all([resumed,...opening.map(n=>cueTrack(n,time,speed,events.signal))])]);
      } finally {
        clearTimeout(timer);
        events.abort();
      }
    },
    mute(value) { monitor.gain.value = value ? 0 : 1; },
    listen(mutes=[],solo=null,ratios={}) {
      for (const node of nodes) {
        const {lane,listening}=node;
        const audible=solo ? lane===solo : !mutes.includes(lane);
        const level=audible ? ratios[lane] ?? 1 : 0;
        if (level===node.listenLevel) continue;
        node.listenLevel=level;
        // Smooth live fader moves without changing the capture branch or
        // re-seeking decoders. At startup use the requested mix immediately.
        const param=listening.gain;
        if (context.state==="running") {
          param.cancelScheduledValues(context.currentTime);
          param.setTargetAtTime(level,context.currentTime,.006);
        } else {
          param.value=level;
        }
      }
    },
    sync(time, playing, speed = 1) {
      for (const node of nodes) {
        const { audio,start,duration,loop,gain }=node;
        if (!playing || !node.volume || time < start || time >= start + duration) {
          node.starting=null;
          if (!audio.paused) audio.pause();
          continue;
        }
        const tempo=node.tempo || 1;
        if (audio.playbackRate !== speed*tempo) audio.playbackRate = speed*tempo;
        const position=musicPosition(node,(time-start)*tempo,audio.duration);
        const level=mixGain(node,time);
        gain.gain.cancelScheduledValues(context.currentTime);
        gain.gain.setValueAtTime(level,context.currentTime);
        const lookAhead=Math.min(.025*speed,start+duration-time);
        gain.gain.linearRampToValueAtTime(mixGain(node,time+lookAhead-.00001),context.currentTime+lookAhead/speed);
        if (!loop && position >= audio.duration) { node.starting=null;audio.pause();continue; }
        // Don't keep seeking a decoder whose first play() is still pending.
        if (node.starting) continue;
        // Assigning currentTime even at zero can invalidate the buffer we just
        // prepared. Allow one paint of clock jitter on the first report.
        const tolerance=audio.paused ? (node.cued===audio.currentTime ? .025*speed*tempo : .001) : .2;
        if ((node.region && audio.currentTime>=node.region.to) || Math.abs(position - audio.currentTime)>tolerance) audio.currentTime=position;
        if (audio.paused) {
          node.cued=undefined;
          const starting=node.starting=audio.play();
          starting.catch(error=>{
            if (node.starting===starting && error.name!=="AbortError" && context.state!=="closed") onFailure?.();
          }).finally(()=>{if (node.starting===starting) node.starting=null;});
        }
      }
    },
    close() {
      for (const node of nodes) {
        const {audio,local}=node;
        node.starting=null;
        audio.pause(); audio.removeAttribute("src"); audio.load();
        if (local) URL.revokeObjectURL(local);
      }
      for (const track of output.stream.getTracks()) track.stop();
      void context.close();
    },
  };
}

// The scene address is resolved against the current project, never against an asset ID.
export function sceneRequest(text, scenes, selected) {
  const match = text.trim().match(/^@(?:分镜|scene)\s*(\d+)\s*[:：,，]?\s*/i);
  if (!match && /^@(?:分镜|scene\b)/i.test(text.trim())) return null;
  const index = match ? Number(match[1]) : selected;
  if (selected && selected !== index) return null;
  const rest = text.trim().slice(match?.[0].length || 0).trim();
  const image=readMention(rest);
  if (!image && /^@(?:素材|image)/i.test(rest)) return null;
  const prompt=rest.slice(image?.tag.length || 0).trim();
  if (!prompt || /@(?:分镜|素材|scene\b|image\b|scene\d|image\d)/i.test(prompt)) return null;
  if ((match || selected) && !scenes?.some(item => item.index === index && item.ready)) return null;
  if (image && (!index || !scenes?.some(item=>item.index===image.index && item.ready && mentionedImage(item,image.slot)))) return null;
  return {text:prompt,...(index?{scene:index}:{}),...(image?{imageFrom:image.index}:{}),...(image?.slot?{imageSlot:image.slot}:{})};
}

// Sample only the audible portion; short non-looping clips leave actual silence at the end.
export function waveform(samples, sampleRate, duration, loop, bins = 72, offset=0,region) {
  const length = Math.ceil(sampleRate * duration);
  const first=region?Math.round(region.from*sampleRate):0;
  const period=region?Math.max(1,Math.round(region.to*sampleRate)-first):samples.length;
  const peaks = Array.from({ length: bins }, (_, i) => {
    let peak = 0;
    const end = Math.floor((i + 1) * length / bins);
    for (let n = Math.floor(i * length / bins); n < end; n++) {
      const position=n+Math.round(offset*sampleRate);
      const source=region?first+(position-first)%period:position;
      if (!loop && source >= samples.length) break;
      peak = Math.max(peak, Math.abs(samples[source % samples.length] || 0));
    }
    return peak;
  });
  const max = Math.max(0.001, ...peaks);
  return peaks.map(peak => Math.round(peak / max * 14));
}

// A local capture cannot prove the encoded contents the way the server can.
// Reject known gaps before offering the file, including a silent/missing take.
export function playedWindow(track,ranges) {
  if (!ranges?.length) return false;
  if (track.kind!=="voice" && track.kind!=="speech") return true;
  const from=track.offset || 0,length=track.duration*(track.tempo || 1),end=from+length;
  let covered=0;
  for (let i=0;i<ranges.length;i++) covered+=Math.max(0,Math.min(ranges.end(i),end)-Math.max(ranges.start(i),from));
  return covered>0 && length-covered<=Math.min(.12,length*.12);
}
