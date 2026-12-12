"use client";

import Image from "@/components/studio/AssetImage";
import { sceneImage } from "@/components/discover/hero-wall";
import { Check } from "lucide-react";
import "./video-modes.css";

export const VIDEO_LABELS = {
  html: ["HTML 视频", "HTML video", "多镜头讲解、产品演示", "Explainers & demos"],
  svg: ["SVG 动画", "SVG animation", "矢量插画、循环动效", "Vector art & loops"],
  video: ["单镜头视频", "Single shot", "文生视频、图生视频", "Text or image to video"],
  motion: ["分镜成片", "Storyboard", "分镜规划、剪辑合成", "Plan & edit shots"],
};

// Cropped from the original local demo frames, not a remote gallery or model call.
const covers = {
  html: "/video/studies/sound.webp",
  svg: "/video/studies/orbit.webp",
  video: sceneImage("midnight-train.6fb4b8359f5b"),
  motion: sceneImage("film-morning-market.4ce00a57e01e"),
};

export default function VideoModes({ mode, modes, onMode, disabled, zh }) {
  return <div className="vx-modes" role="group" aria-label={zh ? "视频创作方式" : "Video mode"}>
    <div className="vx-options" data-count={modes.length}>
      {modes.map(key => {
        const [cn, en, desc, detail] = VIDEO_LABELS[key];
        return <button key={key} type="button" aria-label={zh ? cn : en} title={zh ? desc : detail} disabled={disabled} aria-pressed={mode === key} onClick={() => { if (mode !== key) onMode?.(key); }}>
          <span className="vx-art" aria-hidden="true"><Image src={covers[key]} width={336} height={200} unoptimized alt=""/></span>
          <span className="vx-label"><strong>{zh ? cn : en}</strong><small>{zh ? desc : detail}</small></span>
          {mode === key && <i aria-hidden="true"><Check size={10} strokeWidth={3}/></i>}
        </button>;
      })}
    </div>
  </div>;
}
