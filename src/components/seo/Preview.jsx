"use client";

import { useState, lazy, Suspense } from "react";
import { Play, Pause } from "lucide-react";
import s from "./library.module.css";

// Defer the full motion engine until someone plays the first example.
const Study = lazy(() => import("@/components/animation/AnimationStyles").then(m => ({ default: m.StyleStudy })));

export default function Preview({ item, zh, children }) {
  const [state, setState] = useState("poster");
  const playing = state === "play";
  return <button className={s.preview} type="button" onClick={() => setState(playing ? "pause" : "play")}
    aria-label={playing ? (zh ? "暂停示例" : "Pause sample") : (zh ? "播放示例" : "Play sample")}>
    {state === "poster" ? children : <Suspense fallback={children}><Study item={item} expanded playing={playing}/></Suspense>}
    <span className={s.play}>{playing ? <Pause size={16}/> : <Play size={16} fill="currentColor"/>}
      {playing ? (zh ? "暂停" : "Pause") : (zh ? "播放示例" : "Play example")}</span>
  </button>;
}
