"use client";
import {memo} from "react";
import { previewDocument, sceneDocument } from "@/lib/domain/studio/animation-templates";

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
