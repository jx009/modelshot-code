"use client";

import { memo, useEffect, useState } from "react";
import { previewDocument, sceneDocument } from "@/lib/domain/studio/animation-templates";
import { waveform } from "@/lib/video/animation-media";

// No parent DOM injection, full-project reload or GSAP bundle per thumbnail.
const Poster = memo(function Poster({ source, scene, width, height, captions, pictures }) {
  if (!source) return <span aria-hidden className="h-9 w-full rounded bg-divider/30" />;
  const shot = { ...scene, ...JSON.parse(source), start: 0, ready: false };
  const doc = sceneDocument([shot], width, height, scene.duration, captions, pictures);
  const srcDoc = previewDocument("html", doc, false, "", scene.duration, scene.duration * 0.65);
  const scale = 36 / height;
  return <span aria-hidden className="pointer-events-none relative h-9 min-w-0 overflow-hidden rounded" style={{ width: width * scale, maxWidth: "100%" }}>
    <iframe tabIndex={-1} loading="lazy" sandbox="allow-scripts" referrerPolicy="no-referrer" title={scene.title} srcDoc={srcDoc} width={width} height={height}
      style={{ position: "absolute", top: 0, left: 0, maxWidth: "none", border: 0, transformOrigin: "top left", transform: `scale(${scale})` }} />
  </span>;
});

// Decode serially at low sample rate. Playback and export never depend on this optional visualization.
async function decodeTrack(track, signal) {
  if (track.src.length > 12000000) return null;
  const audio = new Audio();
  try {
    const duration = await new Promise(resolve => {
      const done = value => { clearTimeout(timer); signal.removeEventListener("abort", abort); resolve(value); };
      const abort = () => done(0);
      const timer = setTimeout(abort, 4000);
      signal.addEventListener("abort", abort, { once: true });
      audio.preload = "metadata";
      audio.onloadedmetadata = () => done(audio.duration);
      audio.onerror = abort;
      audio.src = track.src;
    });
    if (!(duration > 0 && duration <= 180) || signal.aborted) return null;
    const binary = atob(track.src.slice(track.src.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const buffer = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes.buffer);
    return waveform(buffer.getChannelData(0), buffer.sampleRate, track.duration, track.loop, track.loop ? 256 : 72);
  } finally {
    audio.onerror = audio.onloadedmetadata = null;
    audio.removeAttribute("src"); audio.load();
  }
}

function usePeaks(tracks) {
  const [peaks, setPeaks] = useState({});
  useEffect(() => {
    if (!tracks?.length || !window.OfflineAudioContext || !window.matchMedia("(min-width: 1024px)").matches) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      for (const track of tracks) {
        if (controller.signal.aborted) break;
        const bars = await decodeTrack(track, controller.signal).catch(() => null);
        if (bars && !controller.signal.aborted) setPeaks(current => ({ ...current, [track.loop ? "music" : track.start]: bars }));
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tracks]);
  return peaks;
}

const Bars = memo(function Bars({ peaks, label }) {
  if (!peaks) return label;
  return <svg className="h-4 w-full" viewBox={`0 0 ${peaks.length * 2} 16`} preserveAspectRatio="none" role="img" aria-label={label}>
    <path stroke="currentColor" d={peaks.map((h, i) => `M${2 * i + 1} ${8 - h / 2}v${h}`).join("")} />
  </svg>;
});

export default function AnimationTimeline({ scenes, total, time, active, recording, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, onSelectScene }) {
  const peaks = usePeaks(tracks);
  const voice = scenes.some(scene => scene.voiceId), subtitles = scenes.some(scene => scene.narration);
  const minWidth = Math.min(4800, Math.max(scenes.length * 116, total * 42));
  return <div className="overflow-x-auto pb-1" aria-label={zh ? "分镜时间轴" : "Scene timeline"}>
    <div className="relative" style={{ minWidth }}>
      <div className="flex">
        {scenes.map(scene => <button type="button" key={scene.index} aria-current={active === scene ? "time" : undefined} aria-pressed={onSelectScene ? selectedScene === scene.index : undefined} disabled={!scene.ready || recording} onClick={() => {
          seek(scene.start);
          onSelectScene?.(selectedScene === scene.index ? null : scene.index);
        }} title={`${scene.title} · ${scene.description}`} style={{ width: `${scene.duration / total * 100}%` }} className="flex min-w-0 shrink-0 flex-col gap-1 overflow-hidden rounded-lg border border-divider px-1 py-1 text-left text-xs text-secondary-text motion-safe:transition-colors motion-safe:duration-200 aria-pressed:border-primary aria-[current=time]:bg-primary-muted disabled:opacity-50">
          <span className="flex w-full items-center gap-1.5">
            <Poster source={sources?.[`scenes/${scene.index}.json`]} scene={scene} width={width} height={height} captions={captions} pictures={pictures} />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium text-primary-text">{scene.index}. {scene.title}</span>
              <span className="block truncate tabular-nums">{scene.ready ? `${scene.duration}s` : zh ? "待制作" : "Pending"}</span></span>
          </span>
          {subtitles && <span className="hidden h-5 w-full truncate rounded bg-primary/10 px-1 leading-5 lg:block">{scene.narration}</span>}
          {voice && <span className={`hidden h-4 w-full truncate rounded text-center lg:block ${scene.voiceId ? "bg-success/20" : ""}`}>{scene.voiceId && <Bars peaks={peaks[scene.start]} label={zh ? "旁白" : "Voice"} />}</span>}
        </button>)}
      </div>
      {tracks?.some(item => item.loop) && <div className="mt-1 hidden rounded bg-warning/15 text-xs leading-5 text-secondary-text lg:block"><Bars peaks={peaks.music} label={zh ? "♫ 背景音乐" : "♫ Music"} /></div>}
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary motion-safe:transition-[left] motion-safe:duration-150" style={{ left: `calc(${time / total * 100}% - 1px)` }} />
    </div>
  </div>;
}
