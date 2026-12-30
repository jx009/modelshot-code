"use client";

import {useState,useEffect,useMemo,useRef} from "react";
import {animationStudy} from "@/components/animation/animation-study";
import Image from "@/components/studio/AssetImage";
import { sceneImage } from "@/components/discover/hero-wall";
import { Check } from "lucide-react";
import { useVideoMode } from "./VideoDrafts";
import { artCovers } from "./illustration-covers";
import "./video-modes.css";

export const VIDEO_LABELS = {
  html: ["HTML 视频", "HTML video", "多镜头讲解、产品演示", "Explainers & demos"],
  illustration: ["插画视频", "Illustrated", "绘本故事、图文解说", "Illustrated stories"],
  svg: ["SVG 动画", "SVG animation", "矢量插画、循环动效", "Vector art & loops"],
  video: ["单镜头视频", "Single shot", "文生视频、图生视频", "Text or image to video"],
  motion: ["分镜成片", "Storyboard", "分镜规划、剪辑合成", "Plan & edit shots"],
};

// Only local demo frames and artwork are needed to show the choices.
const covers = {
  html: "/video/studies/sound.webp",
  illustration: artCovers.ink,
  svg: "/video/studies/orbit.webp",
  video: sceneImage("midnight-train.6fb4b8359f5b"),
  motion: sceneImage("film-morning-market.4ce00a57e01e"),
};

function ModeClip({kind,zh}) {
  const frame=useRef(null);
  const study=useMemo(()=>animationStudy(kind,"16:9",kind==="svg"?6:12,zh,kind==="svg"?"orbit":"sound"),[kind,zh]);
  useEffect(()=>{
    const node=frame.current;
    const resize=new ResizeObserver(([{contentRect:r}])=>{
      node.style.transform=`translate(-50%,-50%) scale(${Math.max(r.width/study.width,r.height/study.height)})`;
    });
    resize.observe(node.parentElement);
    const send=type=>node.contentWindow?.postMessage({type,time:0},"*");
    const receive=event=>{
      if (event.source===node.contentWindow && event.data?.source==="animation-preview" && (event.data.type==="ready" || event.data.ended) && !document.hidden) send("play");
    };
    const visibility=()=>send(document.hidden?"pause":"play");
    window.addEventListener("message",receive);document.addEventListener("visibilitychange",visibility);send("probe");
    return ()=>{resize.disconnect();window.removeEventListener("message",receive);document.removeEventListener("visibilitychange",visibility);};
  },[study]);
  return <iframe ref={frame} title={kind} sandbox="allow-scripts" tabIndex={-1} referrerPolicy="no-referrer" srcDoc={study.preview} width={study.width} height={study.height}/>;
}

export default function VideoModes({ mode, modes, onMode, disabled, zh }) {
  const [active,preview]=useState("");
  const selection = useVideoMode();
  const choices = modes.flatMap(key => key === "html" && selection ? ["html", "illustration"] : [key]);
  const selected = mode === "html" && selection?.illustrated ? "illustration" : mode;
  function choose(key) {
    if (selected === key) return;
    const next = key === "illustration" ? "html" : key;
    if (next === "html") selection?.setIllustrated(key === "illustration");
    onMode?.(next);
  }
  function start(kind) {
    if (["html","svg"].includes(kind) && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches && !navigator.connection?.saveData && typeof ResizeObserver !== "undefined") preview(kind);
  }
  return <div className="vx-modes" role="group" aria-label={zh ? "视频创作方式" : "Video mode"}>
    <div className="vx-options" data-count={choices.length}>
      {choices.map(key => {
        const [cn, en, desc, detail] = VIDEO_LABELS[key];
        return <button key={key} type="button" onMouseEnter={()=>start(key)} onFocus={()=>start(key)} onMouseLeave={()=>preview("")} onBlur={()=>preview("")} aria-label={zh ? cn : en} title={zh ? desc : detail} disabled={disabled} aria-pressed={selected === key} onClick={() => choose(key)}>
          <span className="vx-art" aria-hidden="true"><Image src={covers[key]} width={336} height={200} unoptimized alt=""/>{active===key && !disabled && <ModeClip kind={key} zh={zh}/>}</span>
          <span className="vx-label"><strong>{zh ? cn : en}</strong><small>{zh ? desc : detail}</small></span>
          {selected === key && <i aria-hidden="true"><Check size={10} strokeWidth={3}/></i>}
        </button>;
      })}
    </div>
  </div>;
}
