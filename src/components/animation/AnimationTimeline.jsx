"use client";

import { AudioLines, Film, Captions, Mic, Music, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { memo, useEffect, useState, useRef } from "react";
import { previewDocument, sceneDocument } from "@/lib/domain/studio/animation-templates";
import { waveform } from "@/lib/video/animation-media";

// No parent DOM injection, full-project reload or GSAP bundle per thumbnail.
export const Poster = memo(function Poster({ source, scene, width, height, captions, pictures, large = false }) {
  if (!source) return null;
  const shot = { ...scene, ...JSON.parse(source), start: 0, ready: false };
  const doc = sceneDocument([shot], width, height, scene.duration, captions, pictures);
  const srcDoc = previewDocument("html", doc, false, "", scene.duration, scene.duration * 0.65);
  if (large) return <svg aria-hidden="true" className="an-large-poster" viewBox={`0 0 ${width} ${height}`}>
    <foreignObject width={width} height={height}>
      <iframe tabIndex={-1} loading="lazy" sandbox="allow-scripts" referrerPolicy="no-referrer" title={scene.title} srcDoc={srcDoc} width={width} height={height} style={{ border: 0, maxWidth: "none" }}/>
    </foreignObject>
  </svg>;
  const scale = 36 / height;
  return <span aria-hidden className={large ? "an-large-poster" : "pointer-events-none relative h-9 min-w-0 overflow-hidden rounded"} style={large ? undefined : { width: width * scale, maxWidth: "46%" }}>
    <iframe tabIndex={-1} loading="lazy" sandbox="allow-scripts" referrerPolicy="no-referrer" title={scene.title} srcDoc={srcDoc} width={width} height={height}
      style={{ position: "absolute", top: 0, left: 0, maxWidth: "none", border: 0, transformOrigin: "top left", transform: `scale(${scale})` }} />
  </span>;
});

// Decode serially at low sample rate. Playback and export never depend on this optional visualization.
async function decodeTrack(track, signal) {
  if (!track.src || track.src.length > 12000000) return null;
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
    return waveform(buffer.getChannelData(0), buffer.sampleRate, track.duration, track.loop, track.loop || track.kind === "score" ? 256 : 72);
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
        if (bars && !controller.signal.aborted) setPeaks(current => ({ ...current, [track.kind === "score" ? "score" : track.loop ? "music" : track.start]: bars }));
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

const seconds = value => `${Number(value.toFixed(1))}s`;

export default function AnimationTimeline({ scenes, total, time, active, disabled, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, onSelectScene, onMix, svg }) {
  const peaks = usePeaks(tracks);
  const [zoom, setZoom] = useState(1);
  const strip = useRef(null);
  const t = (cn, en) => zh ? cn : en;
  const music = tracks?.some(item => item.loop);
  const fullVoice = tracks?.some(track => track.kind === "speech");
  const lanes = [
    ["text", Captions, t("字幕", "Captions"), scene => captions !== "off" && scene.narration],
    ["voice", Mic, t("旁白", "Voice"), scene => (scene.voiceId || fullVoice) && <Bars peaks={peaks[scene.start]} label={t("旁白", "Voice")}/>],
    ["music", Music, t("音乐", "Music"), () => music && <Bars peaks={peaks.music} label={t("背景音乐", "Music")}/>],
  ].filter(([, , , content]) => !svg && (onMix || scenes.some(content)));
  if (tracks?.some(track => track.kind === "score")) {
    lanes.unshift(["score", AudioLines, t("原声", "Score"), () => <Bars peaks={peaks.score} label={t("配乐与音效", "Score & effects")}/>]);
  }
  const percent = time / total * 100;
  const count = Math.min(5 * zoom, Math.ceil(total * 5));
  const size = scene => ({ width: `${scene.duration / total * 100}%` });
  useEffect(() => {
    const el = strip.current;
    const x = el.scrollWidth * percent / 100;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, x - el.clientWidth * .2);
  }, [percent, zoom]);
  return <div className="an-timeline" aria-label={t("分镜时间轴", "Scene timeline")}>
    <div className="an-legend">
      <button type="button" aria-label={zoom === 1 ? t("放大时间轴", "Zoom in") : t("适应全片", "Fit timeline")} onClick={() => setZoom(zoom === 1 ? 2 : 1)}>{zoom === 1 ? <ZoomIn size={15}/> : <ZoomOut size={15}/>}</button>
      <span><Film size={14}/><em>{svg ? "SVG" : t("画面", "Video")}</em></span>
      {lanes.map(([key, Icon, label]) => <span key={key} title={label}><Icon size={14}/><em>{label}</em></span>)}
    </div>
    <div className="an-strip" ref={strip}>
      <div className="an-tracks" style={{ width: `${zoom*100}%`, minWidth: scenes.length*84 }}>
        <div className="an-ruler">
          {Array.from({length:count+1}, (_, i) => <span aria-hidden key={i} style={{left:`${100*i/count}%`}}>{seconds(total*i/count)}</span>)}
          <input type="range" min="0" max={total} step="0.01" value={time} disabled={disabled} onChange={event => seek(Number(event.target.value))} aria-label={t("播放进度", "Playback position")} />
        </div>
        <div className="an-clips">
          {scenes.length ? scenes.map(scene => <button type="button" key={scene.index} aria-current={active === scene ? "time" : undefined} aria-pressed={onSelectScene ? selectedScene === scene.index : undefined} disabled={!scene.ready || disabled} onClick={() => {
            seek(scene.start);
            onSelectScene?.(selectedScene === scene.index ? null : scene.index);
          }} title={`${scene.title} · ${scene.description || seconds(scene.duration)}`} style={size(scene)}>
            <Poster source={sources?.[`scenes/${scene.index}.json`]} scene={scene} width={width} height={height} captions={captions} pictures={pictures} />
            <span><strong>{scene.index}. {scene.title}</strong>{scene.ready ? seconds(scene.duration) : t("待制作", "Pending")}</span>
          </button>) : <button type="button" disabled={disabled} onClick={() => seek(0)}>{svg ? "SVG" : "HTML"} · {seconds(total)}</button>}
        </div>
        {lanes.map(([key, , label, content]) => <div className="an-lane" data-kind={key} key={key}>
          {(key === "music" || key === "score" || key === "voice" && fullVoice ? [{index:active?.index, start:0, duration:total}] : scenes).map(scene => {
            const item = content(scene);
            return <button type="button" key={scene.index ?? key} style={size(scene)} disabled={!onMix} data-empty={!item} onClick={() => onMix?.(scene.index, key)} title={typeof item === "string" ? item : label} aria-label={`${label} ${scene.index || ""}`}>
              {item || <Plus size={12}/>}
            </button>;
          })}
        </div>)}
        <div aria-hidden className="an-needle" style={{left:`clamp(1px, ${percent}%, 100% - 2px)`}} />
      </div>
    </div>
  </div>;
}
