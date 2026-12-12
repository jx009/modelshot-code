"use client";

import { useImperativeHandle, useEffect, useEffectEvent, useRef, useState } from "react";
import { downloadBlob, recordStage, recordingType } from "@/lib/video/export";
import { Flyout } from "./AnimationWorkspace";
import AnimationTimeline from "./AnimationTimeline";
import { soundtrack } from "@/lib/video/animation-media";
import { Volume2, VolumeX, Pause, Play, RotateCcw, Repeat, Maximize, Minimize, Video, PencilLine } from "lucide-react";

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
// 沙箱 iframe 没有同源身份，只能用 "*" 作为目标源；消息里只有播放指令，不含任何用户数据。
const post = (frame, message) => frame.current?.contentWindow?.postMessage(message, "*");

/**
 * 作品预览与播放控制。
 * preview 是服务端拼好运行时脚本的完整文档，放进只允许脚本、不带 allow-same-origin 的沙箱 iframe；
 * 时间以 iframe 回报的为准，父页面不自己计时。更换文件时由父组件用 key 重建本组件。
 */
export default function AnimationPreview({ ref, initialTime = 0, preview, width, height, duration, zh, scenes = [], sources, pictures, captions, svg, demo = false, onEdit, selectedScene, onSelectScene, exportName, tracks, onMix, onRecording, obscured = false }) {
  const t = (cn, en) => zh ? cn : en;
  const frame = useRef(null), stage = useRef(null);
  const jump = useRef(initialTime);
  const canvas = useRef(null), capture = useRef(null);
  const player = useRef(null);
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [muted, setMuted] = useState(demo);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(Boolean(svg)), [background, setBackground] = useState("white");
  const [recording, setRecording] = useState(false), [captureError, setCaptureError] = useState(false);
  const [scale, setScale] = useState(1);
  const [state, setState] = useState({ ready: false, controllable: false, total: 0, time: 0, playing: false });
  const total = state.total > 0 ? state.total : duration;
  const time = Math.min(state.time, total);
  const audio = useRef(null);
  const type = state.ready && recordingType(Boolean(tracks?.length));
  const enableAudio = (silent = muted) => {
    if (!tracks?.length || (demo && silent && !audio.current)) return;
    const failed = () => { setAudioError(true); capture.current?.abort(); };
    try {
      setAudioError(false);
      audio.current ??= soundtrack(tracks, failed);
      audio.current.mute(silent);
      void audio.current.unlock().catch(failed);
    } catch { failed(); }
  };
  useEffect(() => () => { audio.current?.close(); audio.current = null; }, [tracks]);
  useEffect(() => { audio.current?.sync(time, state.playing && time < total, recording ? 1 : speed); }, [time, state.playing, total, recording, speed, muted]);
  const active = scenes.find(scene => scene.start <= time && time < scene.start + scene.duration) || scenes.at(-1);

  useEffect(() => {
    const cancel = () => { if (document.hidden) { capture.current?.abort(); post(frame, { type: "pause" }); } };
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
      controller.signal.throwIfAborted();
      const blob = await recordStage({ audio: audio.current?.stream, stage: canvas.current, type: format, duration: total, signal: controller.signal, play: () => post(frame, { type: "play", time: 0 }) });
      downloadBlob(blob, `${exportName}.${format.split("/")[1].split(";")[0]}`);
    } catch { if (!controller.signal.aborted) setCaptureError(true); }
    finally { audio.current?.sync(0, false); post(frame, { type: "pause" }); post(frame, { type: "speed", value: speed }); capture.current = null; setRecording(false); }
  }

  // Only restart on a natural end. Scrubbing to the last frame should hold it.
  const onEnded = useEffectEvent(() => {
    if (loop && !capture.current && !document.hidden && !obscured && stage.current?.clientWidth) {
      post(frame, { type: "play", time: 0 });
    }
  });
  useEffect(() => {
    const timer = setTimeout(() => setState(current => current.ready ? current : { ...current, ready: true }), 10000);
    let autoplay = (demo || (svg && !tracks?.length)) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onMessage = event => {
      const data = event.data;
      if (event.source !== frame.current?.contentWindow || data?.source !== "animation-preview") return;
      if (jump.current > 0 && data.type === "ready" && data.controllable) {
        post(frame, { type:"seek", time:jump.current });
        jump.current = 0;
      }
      if (autoplay && !document.hidden && stage.current?.clientWidth && data.type === "ready" && data.controllable) {
        autoplay = false;
        post(frame, { type: "play", time: 0 });
      }
      if (data.type === "ready") setState(current => ({ ...current, ready: true, overflow: Array.isArray(data.overflow) ? data.overflow.filter(n => Number.isInteger(n) && n >= 1 && n <= 12).slice(0, 12) : [], controllable: Boolean(data.controllable), total: Number.isFinite(data.duration) && data.duration > 0 && data.duration <= 120 ? data.duration : 0 }));
      else if (data.type === "time") {
        const time = Number.isFinite(data.time) ? Math.max(0, data.time) : 0;
        const playing = Boolean(data.playing);
        setState(current => current.playing === playing && current.time === time ? current : { ...current, time, playing });
        if (data.ended) onEnded();
      }
    };
    window.addEventListener("message", onMessage);
    post(frame, { type: "probe" });
    return () => { clearTimeout(timer); window.removeEventListener("message", onMessage); };
  }, [svg, demo, tracks]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let hidden = !node.clientWidth;
    const observer = new ResizeObserver(([{ contentRect: rect }]) => {
      if (!rect.width || !rect.height) {
        post(frame, { type: "pause" });
        capture.current?.abort();
        hidden = true;
      } else {
        setScale(Math.min(rect.width / width, rect.height / height));
        // Mobile starts on the chat tab. A ready event may have arrived offscreen.
        if (hidden) post(frame, { type: "probe" });
        hidden = false;
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  const toggle = () => { enableAudio(); post(frame, state.playing ? { type: "pause" } : { type: "play", time: time >= total ? 0 : time }); };
  const seek = value => { setState(current => ({ ...current, time: value, playing: false })); post(frame, { type: "seek", time: value }); };

  useEffect(() => {
    if (obscured) post(frame, { type: "pause" });
  }, [obscured]);
  useEffect(() => {
    onRecording?.(recording);
    return () => { if (recording) onRecording?.(false); };
  }, [onRecording, recording]);
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === player.current);
    const escape = e => { if (e.key === "Escape") setExpanded(false); };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  async function toggleFull() {
    if (expanded) return setExpanded(false);
    try {
      if (full) await document.exitFullscreen();
      else await player.current.requestFullscreen();
    } catch { setExpanded(!full); }
  }
  useImperativeHandle(ref, () => ({ record() {
    if (type && exportName && state.controllable && !recording && !obscured) void record(type);
  } }));
  const disabled = recording || !state.controllable;
  return <div ref={player} className="an-player" data-expanded={expanded}>
    <div ref={stage} className="an-stage">
      <div ref={canvas} style={{ width: width * scale, height: height * scale, background: background === "grid" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 / 20px 20px" : background }} className="relative overflow-hidden shadow-lg">
        <iframe ref={frame} title={t("动画预览", "Animation preview")} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} width={width} height={height} style={{ maxWidth: "none", pointerEvents: "none", border: 0, position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      </div>
    </div>

    <div className="an-transport">
      <button type="button" onClick={() => seek(0)} disabled={disabled} aria-label={t("回到开头", "Back to start")}><RotateCcw size={15}/></button>
      <button type="button" className="an-play" onClick={toggle} disabled={disabled} aria-label={state.playing ? t("暂停", "Pause") : t("播放", "Play")}>{state.playing ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}</button>
      <time>{clock(time)}<span> / {clock(total)}</span></time>
      <button type="button" aria-label={t("循环播放", "Loop")} title={t("循环播放", "Loop")} disabled={recording} aria-pressed={loop} onClick={() => setLoop(!loop)}><Repeat size={15}/></button>
      {tracks?.length > 0 && <button type="button" aria-label={muted ? t("开启预览声音", "Unmute preview") : t("预览静音", "Mute preview")} title={t("仅影响试听，不影响导出", "Preview only, exports keep the mix")} disabled={disabled} onClick={() => {
        enableAudio(!muted); setMuted(!muted);
        if (muted && !state.playing) post(frame, { type: "play", time: time >= total ? 0 : time });
      }}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}{muted && <span className="an-wide">{t("开启声音", "Sound on")}</span>}</button>}
      <select value={speed} aria-label={t("播放速度", "Playback speed")} disabled={recording} onChange={event => { const value = Number(event.target.value); setSpeed(value); post(frame, { type: "speed", value }); }}>{[0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}</select>
      <div className="an-end" />
      {svg && <select aria-label={t("预览背景", "Preview background")} disabled={recording} value={background} onChange={event => setBackground(event.target.value)}><option value="white">{t("浅色", "Light")}</option><option value="#15171c">{t("深色", "Dark")}</option><option value="grid">{t("透明网格", "Grid")}</option></select>}
      {active && onEdit && !full && !expanded && <button type="button" disabled={recording} aria-label={t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)} onClick={() => onEdit(active.index)}><PencilLine size={14}/><span className="an-wide">{t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)}</span></button>}
      {recording ? <button type="button" onClick={() => capture.current?.abort()}>{t("取消录制", "Cancel")}</button> : exportName && state.controllable && !obscured && <Flyout label={t("录制", "Record")} icon={<Video size={15}/>} up>
        {type ? <>
          <button type="button" data-dismiss onClick={() => record(type)}>{t("录制", "Record")} {type.includes("mp4") ? "MP4" : "WebM"}</button>
          {total <= 15 && <button type="button" data-dismiss onClick={() => record("image/gif")}>{t("录制 GIF", "Record GIF")}</button>}
          <p>{t("请选择当前标签页并保持画面无遮挡。视频按预览尺寸录制并包含工程音轨。GIF 最长 15 秒，长边 480px。", "Share this tab and keep it clear. Video uses preview size and project audio. GIF up to 15s, 480px.")}</p>
        </> : t("当前浏览器不支持区域录制", "Region recording unavailable")}
      </Flyout>}
      <button type="button" disabled={recording} aria-label={full || expanded ? t("退出全屏", "Exit fullscreen") : t("全屏", "Fullscreen")} onClick={toggleFull}>{full || expanded ? <Minimize size={16}/> : <Maximize size={16}/>}</button>
    </div>
    <AnimationTimeline {...{ scenes, total, time, active, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, onSelectScene, svg }} disabled={disabled} onMix={full || expanded || recording ? null : onMix} />
    {audioError && <p role="alert" className="text-xs text-secondary-text">{t("无法播放工程声音，请检查浏览器声音权限后重新播放。", "Project audio unavailable. Check browser audio permissions and play again.")}</p>}
    {captureError && <p role="alert" className="text-xs text-secondary-text">{t("未完成录制，请确认已授权共享当前标签页。", "Recording failed. Share the current tab and try again.")}</p>}
    {state.overflow?.length > 0 && <div role="status" className="flex flex-wrap gap-2 text-xs text-secondary-text">
      <span>{t(`画面检查发现第 ${state.overflow.join("、")} 镜的文字可能超出画布。`, `Text may be clipped in scenes ${state.overflow.join(", ")}.`)}</span>
      {onEdit && <button type="button" disabled={recording} className="text-primary" onClick={() => onEdit(state.overflow[0], true)}>{t("填写修复要求", "Draft a repair request")}</button>}
    </div>}
    {state.ready && !state.controllable && <p className="text-xs text-secondary-text">{t("这个版本没有可控制的时间轴（可能是脚本出错或动画库未加载），播放控制不可用。可以让 Agent 检查并修复。", "This version exposes no controllable timeline (a script error or the animation library failed to load), so playback controls are unavailable. Ask the agent to fix it.")}</p>}
  </div>;
}
