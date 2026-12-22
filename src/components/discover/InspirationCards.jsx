"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Search, Sparkles } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { INSPIRATION_CATEGORIES } from "@/lib/inspiration/presentation";
import { inspirationColumns } from "@/lib/inspiration/display-order";
import InspirationCover from "./InspirationCover";

const GalleryCard = memo(function GalleryCard({ item, mode, zh }) {
  return <Link href={`/explore/${item.id}`} className="ig-card" aria-label={zh ? item.title : item.titleEn || item.title}>
    <InspirationCover defer item={item} mode={mode} className="ig-cover" alt={zh ? item.title : item.titleEn || item.title}>
      <span className="ig-overlay" aria-hidden="true">
        <span className="ig-overlay-copy"><b>{zh ? item.title : item.titleEn || item.title}</b><small>{zh ? item.promptZh || item.prompt : item.prompt}</small></span>
        <span className="ig-use">{zh ? "做同款" : "Remix"}<ArrowUpRight size={14} /></span>
      </span>
    </InspirationCover>
  </Link>;
});

function MasonryGallery({ items, layout, zh }) {
  const root = useRef(null);
  const [geometry, setGeometry] = useState(null);
  useEffect(() => {
    const node = root.current;
    const measure = () => {
      const style = getComputedStyle(node);
      const columns = Number(style.getPropertyValue("--ig-columns")) || layout.columns;
      const gap = parseFloat(style.getPropertyValue("--ig-gap")) || layout.gap;
      const width = (node.clientWidth - gap * (columns - 1)) / columns;
      const gapRatio = width > 0 ? gap / width : 0.05;
      setGeometry(previous => previous?.columns === columns && previous.gapRatio === gapRatio ? previous : { columns, gapRatio });
    };
    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [layout.columns, layout.gap]);
  const columns = useMemo(() => inspirationColumns(items, geometry?.columns || layout.columns, geometry?.gapRatio), [items, geometry, layout.columns]);
  return <div ref={root} className={`ig-gallery ig-masonry ig-columns-${layout.columns}`} style={{ "--ig-columns": layout.columns, "--ig-gap": `${layout.gap}px` }}>
    {columns.map((column, index) => <div key={index} className="ig-masonry-column">{column.map(item => <GalleryCard key={item.id} item={item} mode="masonry" zh={zh} />)}</div>)}
  </div>;
}

export function GalleryCards({ items, layout, zh }) {
  if (layout.mode === "masonry") return <MasonryGallery items={items} layout={layout} zh={zh} />;
  return <div className={`ig-gallery ig-grid ig-columns-${layout.columns}`} style={{ "--ig-columns": layout.columns, "--ig-gap": `${layout.gap}px` }}>{items.map(item => <GalleryCard key={item.id} item={item} mode={layout.mode} zh={zh} />)}</div>;
}

export function GalleryHeading({ zh }) {
  return <div className="cr-section-heading"><div><h2><Sparkles size={18} />{zh ? "灵感发现" : "Discover"}</h2><p>{zh ? "社区精选作品，点开即可查看提示词并一键做同款" : "Curated works. Open any piece to see its prompt and remix it."}</p></div></div>;
}

// 不传回调时只占位：直出内容还不能筛选，但要与加载完成后的高度一致。
export function GalleryFilters({ zh, category = "all", query = "", onCategory, onQuery }) {
  return <div className="cr-filter-bar" inert={!onCategory || undefined}><div className="cr-categories" role="group" aria-label={zh ? "案例分类" : "Case categories"}>{INSPIRATION_CATEGORIES.map(([id, cn, en]) => <button key={id} className={category === id ? "active" : ""} onClick={() => onCategory?.(id)}>{zh ? cn : en}</button>)}</div><label className="cr-search"><Search size={15} /><input value={query} readOnly={!onQuery} onChange={e => onQuery?.(e.target.value)} aria-label={zh ? "搜索灵感" : "Search inspiration"} placeholder={zh ? "搜索作品或提示词" : "Search images or prompts"} /></label></div>;
}
