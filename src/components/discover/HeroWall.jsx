"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { animationStyles } from "@/lib/video/animation-styles";
import { StyleStudy } from "@/components/animation/AnimationStyles";
import { orderedStudies, studyDesign } from "@/components/animation/style-studies";
import Image from "next/image";
import { WALL_COLUMNS, WALL_FIRST_PAINT, sceneImage } from "./hero-wall";
import { artCovers } from "@/components/video/illustration-covers";

// 首屏作品墙（32 张）：先只加载每列可见的前两张，页面空闲后再补齐其余作品并开始滚动。
// 首屏只发 8 个图片请求，不和标题、输入框抢带宽。用 next/image 以保留部署版本参数（?dpl=），
// 香港 Nginx 据此命中对应发布目录。
function useWallReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let idle = 0, timer = 0;
    const start = () => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(() => setReady(true), { timeout: 4000 }) : 0;
      if (!window.requestIdleCallback) timer = window.setTimeout(() => setReady(true), 1200);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      if (idle) window.cancelIdleCallback?.(idle);
      window.clearTimeout(timer);
    };
  }, []);
  return ready;
}

// The video wall uses still frames from the active template catalog. Only
// the columns move. Recompose at the tile ratio rather than cropping a film.
const shapes = ["4:3", "1:1", "16:9", "4:3", "1:1", "4:3", "16:9", "1:1"];
export function templateColumns(styles) {
  const ordered = orderedStudies(styles);
  const samples = ordered.filter(item => studyDesign(item.id));
  const pool = samples.length ? samples : ordered;
  if (!pool.length) return [];
  return Array.from({ length: 4 }, (_, column) => shapes.map((_, row) => ({
    item: pool[(row * 4 + column) % pool.length],
    ratio: shapes[(row + column * 3) % shapes.length],
  })));
}

const covers = Object.keys(artCovers);
const artColumns = Array.from({ length: 4 }, (_, column) => shapes.map((ratio, row) => ({
  art: covers[(column * 3 + row) % covers.length], ratio,
})));

export default memo(function HeroWall({ video, illustrated, paused, styles = animationStyles }) {
  const ready = useWallReady();
  const wall = useRef(null);
  const [onScreen, setOnScreen] = useState(true);
  const columns = useMemo(() => !video ? WALL_COLUMNS : illustrated ? artColumns : templateColumns(styles), [video, illustrated, styles]);
  useEffect(() => {
    if (!video || !ready || !wall.current || typeof IntersectionObserver !== "function") return;
    // The rotated wall extends past the clipped hero. Observe the hero so a
    // zero-height intersection at the first gallery row stops the animation.
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.intersectionRatio >= .01), {threshold:.01});
    observer.observe(wall.current.parentElement);
    return () => observer.disconnect();
  }, [video, ready]);
  return <div ref={wall} className="lh-wall" data-templates={video || undefined} data-paused={video && (paused || !onScreen) || undefined} data-ready={ready || undefined} aria-hidden="true">
    {columns.map((tiles, column) => {
      // 两份副本配合 -50% 的位移形成无缝循环；副本复用同一 URL，不增加请求。
      const shown = ready ? [...tiles, ...tiles] : video ? tiles : tiles.slice(0, WALL_FIRST_PAINT);
      return <div className="lh-wall-col" key={column} style={{ "--lh-speed": `${[78, 104, 88, 118][column % 4]}s`, "--lh-dir": column % 2 ? "reverse" : "normal" }}>
        {video ? shown.map(({ item, ratio, art }, index) =>
          <div className="lh-wall-img" key={`template-${art || item.id}-${index}`}>
            {art ? <Image unoptimized src={artCovers[art]} alt="" data-art={art} width={480} height={300}
              style={{width:"100%",height:"auto",aspectRatio:ratio.replace(":", "/"),objectFit:"cover"}} /> :
              <StyleStudy item={item} wallRatio={ratio} />}
          </div>
        ) : shown.map((tile, index) => <Image unoptimized key={`${tile[0]}-${index}`} src={sceneImage(tile[0])} alt="" width={tile[1]} height={tile[2]}
          loading={index < WALL_FIRST_PAINT ? "eager" : "lazy"} decoding="async" fetchPriority={ready ? "low" : "auto"} className="lh-wall-img" />)}
      </div>;
    })}
  </div>;
});
