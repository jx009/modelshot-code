"use client";
import { createContext } from "react";
import { GalleryCards, GalleryFilters, GalleryHeading } from "./InspirationCards";

// 首页路由直出的作品列表。CreativePages 常驻渲染首页，不使用路由的 children，
// 因此通过这个 context 交给 InspirationGallery，作为作品加载完成前的内容。
export const GalleryPreviewContext = createContext(null);

export default function GalleryPreview({ items, layout, zh }) {
  return <section id="inspiration" className="cr-inspiration ig-section">
    <GalleryHeading zh={zh} />
    <GalleryFilters zh={zh} />
    <GalleryCards items={items} layout={layout} zh={zh} />
  </section>;
}
