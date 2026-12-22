"use client";
import { Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { INSPIRATION_CATEGORIES } from "@/lib/inspiration/presentation";
import { mixInspirationItems } from "@/lib/inspiration/display-order";
import { GalleryCards, GalleryFilters, GalleryHeading } from "./InspirationCards";
import { GalleryPreviewContext } from "./GalleryPreview";
import { galleryRefreshDelay, readGalleryCache, writeGalleryCache } from "@/lib/inspiration/client-cache";
import { usePageVisible } from "@/components/ui/LocalNavigation";
import { api } from "@/lib/client-api";

export default function InspirationGallery(props) {
  const preview = useContext(GalleryPreviewContext);
  // 静态页面里 useSearchParams 只在浏览器执行，服务端输出的是这里的 fallback。
  return <Suspense fallback={props.hidden ? null : preview}><Gallery {...props} preview={preview} /></Suspense>;
}
function Gallery({ zh, hidden, preview }) {
  const pageVisible = usePageVisible() && !hidden;
  const params = useSearchParams();
  const [gallery, setGallery] = useState(null), [error, setError] = useState(false), [reload, setReload] = useState(0), [category, setCategory] = useState(() => INSPIRATION_CATEGORIES.some(c => c[0] === params.get("category")) ? params.get("category") : "all"), [query, setQuery] = useState("");
  const mixedItems = useMemo(() => mixInspirationItems(gallery?.items || []), [gallery?.items]);
  const galleryReady = Boolean(gallery);
  useEffect(() => {
    if (!pageVisible || !galleryReady || window.location.hash !== "#inspiration") return;
    // Returning from a detail can reveal a retained, previously hidden home.
    const frame = requestAnimationFrame(() => document.getElementById("inspiration")?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [pageVisible, galleryReady]);
  useEffect(() => {
    if (!pageVisible) return;
    const abort = new AbortController();
    let timer, refreshing = false;
    async function refresh() {
      if (refreshing || abort.signal.aborted) return;
      if (document.visibilityState === "hidden") return;
      refreshing = true;
      clearTimeout(timer);
      const remaining = galleryRefreshDelay();
      if (remaining > 0) {
        setGallery(readGalleryCache());
        setError(false);
        refreshing = false;
        timer = setTimeout(refresh, remaining);
        return;
      }
      let delay = 60000;
      try {
        const next = await api("/api/inspiration", { signal: abort.signal });
        if (abort.signal.aborted) return;
        writeGalleryCache(next);
        setGallery(next); setError(false);
        // Adopt newly mirrored images without a page reload; refresh signatures
        // before expiry for cards that have not scrolled into view yet.
        delay = next.deliveryPending ? 15000 : next.deliveryExpiresAt ? Math.max(10000, Math.min(60000, next.deliveryExpiresAt - Date.now() - 30000)) : 60000;
      } catch { if (!abort.signal.aborted) setError(true); }
      finally { refreshing = false; if (!abort.signal.aborted) timer = setTimeout(refresh, delay); }
    }
    // Restore public metadata after hydration, then revalidate in the background.
    // A refresh/navigation needn't blank the gallery during an overseas request.
    void Promise.resolve().then(() => {
      if (abort.signal.aborted) return;
      const cached = readGalleryCache();
      if (cached) setGallery(cached);
      void refresh();
    });
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { abort.abort(); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); clearTimeout(timer); };
  }, [reload, pageVisible]);
  const requestedCategory = params.get("category");
  const previousCategory = useRef(requestedCategory);
  useEffect(() => {
    if (!pageVisible || previousCategory.current === requestedCategory) return;
    previousCategory.current = requestedCategory;
    setCategory(INSPIRATION_CATEGORIES.some(category => category[0] === requestedCategory) ? requestedCategory : "all");
  }, [pageVisible, requestedCategory]);
  if (hidden) return null;
  if (!gallery && preview) return preview;
  if (!gallery) return <section id="inspiration" className="ig-section"><p role={error ? "alert" : "status"}>{zh ? (error ? "灵感库暂时无法加载。" : "正在加载灵感作品…") : (error ? "The gallery is unavailable." : "Loading inspiration…")}</p>{error && <button onClick={() => setReload(v => v + 1)}>{zh ? "重试" : "Try again"}</button>}</section>;
  const visible = (category === "all" ? mixedItems : gallery.items).filter(i => (category === "all" || i.category === category) && `${i.title} ${i.titleEn} ${i.description} ${i.prompt}`.toLowerCase().includes(query.toLowerCase().trim()));
  const { layout } = gallery;
  return <section id="inspiration" className="cr-inspiration ig-section">
    {error && <p role="status">{zh ? "刷新暂时失败，仍显示上次内容。" : "Refresh failed. Showing the previous content."}<button onClick={() => setReload(value => value + 1)}>{zh ? "重试" : "Try again"}</button></p>}
    <GalleryHeading zh={zh} />
    <GalleryFilters zh={zh} category={category} query={query} onCategory={setCategory} onQuery={setQuery} />
    <GalleryCards items={visible} layout={layout} zh={zh} />
    {!visible.length && <div className="cr-no-results">{zh ? "暂时没有匹配的作品。" : "No matching works."}<button onClick={() => { setCategory("all"); setQuery(""); }}>{zh ? "查看全部" : "Show all"}</button></div>}
    <p className="cr-source-note">{zh ? "精选生成作品 · 完整提示词与来源见作品详情，带走灵感，创作自己的版本。" : "Generated artwork · Discover prompts and source credits in each case, and make it your own."}</p>
  </section>;
}
