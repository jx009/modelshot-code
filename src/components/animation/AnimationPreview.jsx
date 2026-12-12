"use client";

import { useEffect, useRef, useState } from "react";
import { downloadBlob, recordStage, recordingType } from "@/lib/video/export";
import AnimationTimeline from "./AnimationTimeline";
import { soundtrack } from "@/lib/video/animation-media";
import { Pause, Play, RotateCcw } from "lucide-react";

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
// 沙箱 iframe 没有同源身份，只能用 "*" 作为目标源；消息里只有播放指令，不含任何用户数据。
const post = (frame, message) => frame.current?.contentWindow?.postMessage(message, "*");

/**
 * 作品预览与播放控制。
 * preview 是服务端拼好运行时脚本的完整文档，放进只允许脚本、不带 allow-same-origin 的沙箱 iframe；
 * 时间以 iframe 回报的为准，父页面不自己计时。更换文件时由父组件用 key 重建本组件。
 */
export default function AnimationPreview({ preview, width, height, duration, zh, scenes = [], sources, pictures, captions, svg, onEdit, selectedScene, onSelectScene, exportName, tracks }) {
  const t = (cn, en) => zh ? cn : en;
  const frame = useRef(null), stage = useRef(null);
  const canvas = useRef(null), capture = useRef(null);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(Boolean(svg)), [background, setBackground] = useState("white");
  const [recording, setRecording] = useState(false), [captureError, setCaptureError] = useState(false);
  const [scale, setScale] = useState(1);
  const [state, setState] = useState({ ready: false, controllable: false, total: 0, time: 0, playing: false });
  const total = state.total > 0 ? state.total : duration;
  const time = Math.min(state.time, total);
  const audio = useRef(null);
  const type = state.ready && recordingType(Boolean(tracks?.length));
  const enableAudio = () => {
    if (!tracks?.length) return;
    audio.current ??= soundtrack(tracks);
    void audio.current.unlock().catch(() => setCaptureError(true));
  };
  useEffect(() => () => { audio.current?.close(); audio.current = null; }, [tracks]);
  useEffect(() => { audio.current?.sync(time, state.playing && time < total); }, [time, state.playing, total]);
  const active = scenes.find(scene => scene.start <= time && time < scene.start + scene.duration) || scenes.at(-1);

  useEffect(() => {
    const cancel = () => { if (document.hidden) capture.current?.abort(); };
    document.addEventListener("visibilitychange", cancel);
    return () => { document.removeEventListener("visibilitychange", cancel); capture.current?.abort(); };
  }, []);

  async function record(format) {
    if (capture.current) { capture.current.abort(); return; }
    const controller = new AbortController();
    capture.current = controller;
    setCaptureError(false); setRecording(true);
    post(frame, { type: "speed", value: 1 });
    post(frame, { type: "seek", time: 0 });
    try {
      enableAudio();
      const blob = await recordStage({ audio: audio.current?.stream, stage: canvas.current, type: format, duration: total, signal: controller.signal, play: () => post(frame, { type: "play", time: 0 }) });
      downloadBlob(blob, `${exportName}.${format.split("/")[1].split(";")[0]}`);
    } catch { if (!controller.signal.aborted) setCaptureError(true); }
    finally { audio.current?.sync(0, false); post(frame, { type: "pause" }); post(frame, { type: "speed", value: speed }); capture.current = null; setRecording(false); }
  }

  useEffect(() => {
    const timer = setTimeout(() => setState(current => current.ready ? current : { ...current, ready: true }), 10000);
    let autoplay = svg && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onMessage = event => {
      const data = event.data;
      if (event.source !== frame.current?.contentWindow || data?.source !== "animation-preview") return;
      if (autoplay && data.type === "ready" && data.controllable) {
        autoplay = false;
        post(frame, { type: "play", time: 0 });
      }
      if (data.type === "ready") setState(current => ({ ...current, ready: true, overflow: Array.isArray(data.overflow) ? data.overflow.filter(n => Number.isInteger(n) && n >= 1 && n <= 12).slice(0, 12) : [], controllable: Boolean(data.controllable), total: Number.isFinite(data.duration) && data.duration > 0 && data.duration <= 120 ? data.duration : 0 }));
      else if (data.type === "time") setState(current => ({ ...current, time: Number.isFinite(data.time) ? Math.max(0, data.time) : 0, playing: Boolean(data.playing) }));
    };
    window.addEventListener("message", onMessage);
    post(frame, { type: "probe" });
    return () => { clearTimeout(timer); window.removeEventListener("message", onMessage); };
  }, [svg]);

  // SVG 的 SMIL 时钟不会自己停：到达总时长后停在最后一帧。
  useEffect(() => {
    if (state.time < total) return;
    if (loop && !recording) post(frame, { type: "play", time: 0 });
    else if (state.playing) post(frame, { type: "seek", time: total });
  }, [state.playing, state.time, total, loop, recording]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(entry.contentRect.width / width, entry.contentRect.height / height, 1)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  const toggle = () => { enableAudio(); post(frame, state.playing ? { type: "pause" } : { type: "play", time: time >= total ? 0 : time }); };
  const seek = value => { setState(current => ({ ...current, time: value, playing: false })); post(frame, { type: "seek", time: value }); };

  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div ref={stage} className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-hidden rounded-[12px] bg-bg-canvas">
      <div ref={canvas} style={{ width: width * scale, height: height * scale, background: background === "grid" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 / 20px 20px" : background }} className="relative overflow-hidden shadow-lg">
        <iframe ref={frame} title={t("动画预览", "Animation preview")} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} width={width} height={height} style={{ pointerEvents: "none", border: 0, position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      </div>
    </div>

    <div className="flex items-center gap-3">
      <button type="button" onClick={toggle} disabled={recording || !state.controllable} aria-label={state.playing ? t("暂停", "Pause") : t("播放", "Play")} className="grid h-10 w-10 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{state.playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <button type="button" onClick={() => seek(0)} disabled={recording || !state.controllable} aria-label={t("回到开头", "Back to start")} className="grid h-9 w-9 place-items-center rounded-full border border-divider text-primary-text disabled:opacity-40"><RotateCcw size={14} /></button>
      <input type="range" min="0" max={total} step="0.01" value={time} disabled={recording || !state.controllable} onChange={event => seek(Number(event.target.value))} aria-label={t("播放进度", "Playback position")} className="min-w-0 flex-1" />
      <span className="text-xs tabular-nums text-secondary-text">{clock(time)} / {clock(total)}</span>
    </div>
    {scenes.length > 0 && <AnimationTimeline {...{ scenes, total, time, active, recording, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, onSelectScene }} />}
    <div className="flex flex-wrap items-center gap-3 text-xs text-secondary-text">
      {!tracks?.length && <select value={speed} aria-label={t("播放速度", "Playback speed")} disabled={recording} className="rounded-lg border border-divider bg-bg-card p-1.5" onChange={event => { const value = Number(event.target.value); setSpeed(value); post(frame, { type: "speed", value }); }}>{[0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}</select>}
      <label className="inline-flex items-center gap-1"><input type="checkbox" disabled={recording} checked={loop} onChange={event => setLoop(event.target.checked)} />{t("循环播放", "Loop")}</label>
      {svg && <select aria-label={t("预览背景", "Preview background")} disabled={recording} value={background} onChange={event => setBackground(event.target.value)} className="rounded-lg border border-divider bg-bg-card p-1.5"><option value="white">{t("浅色", "Light")}</option><option value="#15171c">{t("深色", "Dark")}</option><option value="grid">{t("透明网格", "Grid")}</option></select>}
      {active && onEdit && <button type="button" disabled={recording} className="text-primary" onClick={() => onEdit(active.index)}>{t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)}</button>}
      {exportName && state.controllable && type && total <= 15 && !recording && <button type="button" onClick={() => record("image/gif")} className="rounded-lg border border-divider px-3 py-2">{t("录制 GIF", "Record GIF")}</button>}
      {exportName && state.controllable && (type ? <button type="button" onClick={() => record(type)} className="ml-auto rounded-lg bg-primary px-3 py-2 text-primary-btn-text">{recording ? t("取消录制", "Cancel") : `${t("录制", "Record")} ${type.includes("mp4") ? "MP4" : "WebM"}`}</button> : <span>{t("当前浏览器不支持区域录制", "Region recording unavailable")}</span>)}
    </div>
    {exportName && type && <p className="text-xs text-secondary-text">{t("录制时请选择当前标签页，保持画面无遮挡。按预览尺寸录制，视频包含工程音轨。GIF 支持 15 秒内，最长边 480px。", "Share this tab and keep the stage unobstructed. Preview-size video includes project audio. GIF up to 15s, 480px.")}</p>}
    {captureError && <p role="alert" className="text-xs text-secondary-text">{t("未完成录制，请确认已授权共享当前标签页。", "Recording failed. Share the current tab and try again.")}</p>}
    {state.overflow?.length > 0 && <div role="status" className="flex flex-wrap gap-2 text-xs text-secondary-text">
      <span>{t(`画面检查发现第 ${state.overflow.join("、")} 镜的文字可能超出画布。`, `Text may be clipped in scenes ${state.overflow.join(", ")}.`)}</span>
      {onEdit && <button type="button" disabled={recording} className="text-primary" onClick={() => onEdit(state.overflow[0], true)}>{t("填写修复要求", "Draft a repair request")}</button>}
    </div>}
    {state.ready && !state.controllable && <p className="text-xs text-secondary-text">{t("这个版本没有可控制的时间轴（可能是脚本出错或动画库未加载），播放控制不可用。可以让 Agent 检查并修复。", "This version exposes no controllable timeline (a script error or the animation library failed to load), so playback controls are unavailable. Ask the agent to fix it.")}</p>}
  </div>;
}
