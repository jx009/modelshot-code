import { renderScore } from "./animation-score.js";
import { ANIMATION_MEDIA_BYTES, previewDocument, sceneDocument, standaloneDocument } from "../domain/studio/animation-templates.js";

// Only owned resources from the application's authenticated media routes enter a project.
async function dataUrl(url, signal, budget, kind) {
  const response = await fetch(url, { signal, redirect: "error" });
  if (Number(response.headers.get("content-length")) > budget.left) {
    await response.body?.cancel();
    throw Object.assign(new Error(), { code: "ANIMATION_MEDIA_LIMIT" });
  }
  const blob = await response.blob();
  budget.left -= blob.size;
  if (budget.left < 0) throw Object.assign(new Error(), { code: "ANIMATION_MEDIA_LIMIT" });
  if (!response.ok || !blob.size || !blob.type.startsWith(kind + "/")) throw Object.assign(new Error(), { code: "ANIMATION_MEDIA_MISSING" });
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

export async function prepareAnimation(file, session, signal) {
  if (!file.preview || !["scenes", "svg"].includes(file.mode)) return file;
  const pictures = {}, tracks = [], budget = { left: ANIMATION_MEDIA_BYTES };
  const { width, height, duration } = session;
  for (const scene of file.scenes) {
    const { voiceId, imageId, start, duration } = scene;
    if (imageId && !Object.hasOwn(pictures, imageId)) pictures[imageId] = await dataUrl(`/api/assets/${encodeURIComponent(imageId)}?delivery=proxy&preview=1280`, signal, budget, "image");
    if (!voiceId) continue;
    const src = await dataUrl(`/api/assets/${encodeURIComponent(voiceId)}`, signal, budget, "audio");
    tracks.push({ src, start, duration, volume: 1, loop: false });
  }
  for (const [id, loop] of [[file.speechAsset, false], [file.musicAsset, true]]) {
    if (!id) continue;
    const src = await dataUrl(`/api/assets/${encodeURIComponent(id)}`, signal, budget, "audio");
    tracks.push({ kind:loop ? "music" : "speech", src, start:0, duration, volume:loop ? file.volume : 1, loop });
  }
  if (file.music) tracks.push({ src: await dataUrl(`/api/video/music/${encodeURIComponent(file.music)}/audio`, signal, budget, "audio"), start: 0, duration, volume: file.volume, loop: true });
  if (file.scoreVolume !== 0 && file.score?.length) {
    signal?.throwIfAborted();
    const pcm = renderScore(file.score, duration);
    if (pcm.length > budget.left) throw Object.assign(new Error(), { code: "ANIMATION_MEDIA_LIMIT" });
    const src = await blobUrl(new Blob([pcm], { type: "audio/wav" }));
    tracks.push({ kind: "score", src, start: 0, duration, volume: file.scoreVolume ?? 1, loop: false });
  }
  if (file.mode === "svg") return { ...file, tracks };
  let preview = file.preview;
  if (Object.keys(pictures).length) {
    const parts = file.scenes.map(scene => ({ ...scene, ...(scene.ready ? JSON.parse(file.sources[`scenes/${scene.index}.json`]) : { html: "", css: "", tracks: [] }) }));
    const engine = file.preview.match(/<script data-engine>([\s\S]*?)<\/script>/)?.[1] || "";
    preview = previewDocument("html", sceneDocument(parts, width, height, duration, file.captions, pictures), false, engine);
  }
  return { ...file, preview, pictures, tracks, content: file.content ? standaloneDocument(preview, width, height, tracks) : undefined };
}

// A private Web Audio bus records only project audio, never tab or microphone audio.
export function soundtrack(tracks, onFailure) {
  const context = new AudioContext(), output = context.createMediaStreamDestination();
  // Muting the monitor must never strip the recorded soundtrack.
  const monitor = context.createGain();
  monitor.connect(context.destination);
  const nodes = tracks.map(track => {
    const local = track.cues ? URL.createObjectURL(new Blob([renderScore(track.cues, track.duration)], { type: "audio/wav" })) : null;
    const audio = new Audio(local || track.src);
    audio.loop = track.loop;
    const source = context.createMediaElementSource(audio), gain = context.createGain();
    gain.gain.value = track.volume;
    source.connect(gain); gain.connect(output); gain.connect(monitor);
    return { ...track, audio, local };
  });
  return {
    stream: output.stream,
    unlock() { return context.resume(); },
    mute(value) { monitor.gain.value = value ? 0 : 1; },
    sync(time, playing, speed = 1) {
      for (const { audio, start, duration, loop } of nodes) {
        if (!playing || time < start || time >= start + duration) { audio.pause(); continue; }
        if (audio.playbackRate !== speed) audio.playbackRate = speed;
        const position = loop && audio.duration ? (time - start) % audio.duration : time - start;
        if (!loop && position >= audio.duration) { audio.pause(); continue; }
        if (audio.paused || Math.abs(position - audio.currentTime) > 0.2) audio.currentTime = position;
        if (audio.paused) audio.play().catch(error => {
          if (error.name !== "AbortError" && context.state !== "closed") onFailure?.();
        });
      }
    },
    close() {
      for (const { audio, local } of nodes) {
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
  const image = rest.match(/^@(?:素材|image)\s*(\d+)\s*[:：,，]?\s*/i);
  const prompt = rest.slice(image?.[0].length || 0).trim();
  if (!prompt || /@(?:分镜|素材|scene\b|image\b|scene\d|image\d)/i.test(prompt)) return null;
  if ((match || selected) && !scenes?.some(item => item.index === index && item.ready)) return null;
  if (image && (!index || !scenes?.some(item => item.index === Number(image[1]) && item.ready && item.imageId))) return null;
  return { text: prompt, ...(index ? { scene: index } : {}), ...(image ? { imageFrom: Number(image[1]) } : {}) };
}

// Sample only the audible portion; short non-looping clips leave actual silence at the end.
export function waveform(samples, sampleRate, duration, loop, bins = 72) {
  const length = Math.ceil(sampleRate * duration);
  const peaks = Array.from({ length: bins }, (_, i) => {
    let peak = 0;
    const end = Math.floor((i + 1) * length / bins);
    for (let n = Math.floor(i * length / bins); n < end; n++) {
      if (!loop && n >= samples.length) break;
      peak = Math.max(peak, Math.abs(samples[n % samples.length] || 0));
    }
    return peak;
  });
  const max = Math.max(0.001, ...peaks);
  return peaks.map(peak => Math.round(peak / max * 14));
}
