"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
// 沙箱 iframe 没有同源身份，只能用 "*" 作为目标源；消息里只有播放指令，不含任何用户数据。
const post = (frame, message) => frame.current?.contentWindow?.postMessage(message, "*");

/**
 * 作品预览与播放控制。
 * preview 是服务端拼好运行时脚本的完整文档，放进只允许脚本、不带 allow-same-origin 的沙箱 iframe；
 * 时间以 iframe 回报的为准，父页面不自己计时。更换文件时由父组件用 key 重建本组件。
 */
export default function AnimationPreview({ preview, width, height, duration, zh }) {
  const t = (cn, en) => zh ? cn : en;
  const frame = useRef(null), stage = useRef(null);
  const [scale, setScale] = useState(1);
  const [state, setState] = useState({ ready: false, controllable: false, total: 0, time: 0, playing: false });
  const total = state.total > 0 ? state.total : duration;
  const time = Math.min(state.time, total);

  useEffect(() => {
    const onMessage = event => {
      const data = event.data;
      if (event.source !== frame.current?.contentWindow || data?.source !== "animation-preview") return;
      if (data.type === "ready") setState(current => ({ ...current, ready: true, controllable: Boolean(data.controllable), total: Number(data.duration) || 0 }));
      else if (data.type === "time") setState(current => ({ ...current, time: Number(data.time) || 0, playing: Boolean(data.playing) }));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // SVG 的 SMIL 时钟不会自己停：到达总时长后停在最后一帧。
  useEffect(() => {
    if (state.playing && state.time >= total) post(frame, { type: "seek", time: total });
  }, [state.playing, state.time, total]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(entry.contentRect.width / width, entry.contentRect.height / height, 1)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  const toggle = () => post(frame, state.playing ? { type: "pause" } : { type: "play", time: time >= total ? 0 : time });
  const seek = value => { setState(current => ({ ...current, time: value, playing: false })); post(frame, { type: "seek", time: value }); };

  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div ref={stage} className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-hidden rounded-[12px] bg-bg-page">
      <div style={{ width: width * scale, height: height * scale }} className="relative overflow-hidden rounded-[6px] bg-white shadow-lg">
        <iframe ref={frame} title={t("动画预览", "Animation preview")} sandbox="allow-scripts" srcDoc={preview} width={width} height={height} style={{ border: 0, position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      </div>
    </div>

    <div className="flex items-center gap-3">
      <button type="button" onClick={toggle} disabled={!state.controllable} aria-label={state.playing ? t("暂停", "Pause") : t("播放", "Play")} className="grid h-10 w-10 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{state.playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <button type="button" onClick={() => seek(0)} disabled={!state.controllable} aria-label={t("回到开头", "Back to start")} className="grid h-9 w-9 place-items-center rounded-full border border-divider text-primary-text disabled:opacity-40"><RotateCcw size={14} /></button>
      <input type="range" min="0" max={total} step="0.01" value={time} disabled={!state.controllable} onChange={event => seek(Number(event.target.value))} aria-label={t("播放进度", "Playback position")} className="min-w-0 flex-1" />
      <span className="text-xs tabular-nums text-secondary-text">{clock(time)} / {clock(total)}</span>
    </div>
    {state.ready && !state.controllable && <p className="text-xs text-secondary-text">{t("这个版本没有可控制的时间轴（可能是脚本出错或动画库未加载），播放控制不可用。可以让 Agent 检查并修复。", "This version exposes no controllable timeline (a script error or the animation library failed to load), so playback controls are unavailable. Ask the agent to fix it.")}</p>}
  </div>;
}
