"use client";
import {memo} from "react";
import Image from "next/image";
import { previewDocument, sceneDocument } from "@/lib/domain/studio/animation-templates";

// No parent DOM injection, full-project reload or GSAP bundle per thumbnail.
export const Poster = memo(function Poster({ source, scene, width, height, captions, pictures, large = false }) {
  if (!source) return null;
  const shot = { ...scene, ...JSON.parse(source), start: 0, ready: false };
  const panel=scene.panels?.find(p=>p.illustration && p.imageId);
  if(panel) return <Image unoptimized width={width} height={height} alt="" loading="lazy" className="h-full w-full object-cover" src={"/api/assets/"+encodeURIComponent(panel.imageId)+"?delivery=proxy&preview=320"}/>;
  const doc = sceneDocument([shot], width, height, scene.duration, captions, pictures);
  const srcDoc = previewDocument("html", doc, false, "", scene.duration, scene.duration * 0.65);
  // Fit the *whole* source to both the board and timeline. A fixed 36px
  // transform used to crop the right side as soon as a clip got narrower.
  return <svg aria-hidden="true" className={large?"an-large-poster":"vs-clip-poster"} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
    <foreignObject width={width} height={height}>
      <iframe tabIndex={-1} loading="lazy" sandbox="allow-scripts" referrerPolicy="no-referrer" title={scene.title} srcDoc={srcDoc} width={width} height={height} style={{ display:"block",border:0,maxWidth:"none" }}/>
    </foreignObject>
  </svg>;
});
