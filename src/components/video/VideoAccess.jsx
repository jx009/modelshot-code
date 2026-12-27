"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";
import { api } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import BrandLoader from "@/components/ui/BrandLoader";
import { usePublicCatalog } from "@/components/seo/SearchLinks";
import Link from "@/components/ui/NavigationLink";

const Access = createContext(null);
export const useVideoVisible = () => useContext(Access) === true;
// Distinguish a confirmed restriction from the initial pending check. This
// lets retained pages refresh their catalog when the rollout is lifted.
export const useVideoRestricted = () => useContext(Access) === false;
export const isVideoPath = path => /^\/(video|animation)(\/|$)/.test(path);

// CreativePages swaps views with pushState, without necessarily requesting
// the server layout. Recheck on entry, account changes and tab reactivation.
export function VideoAccessProvider({ path, children }) {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const account = userId ? `user:${userId}:${session.user.role || "user"}` : status === "loading" ? null : "guest";
  const workspace = isVideoPath(path) ? path : "";
  const [snapshot, setSnapshot] = useState(null);
  const lastResult = useRef(null);
  const current = snapshot?.account === account && (!workspace || workspace === snapshot.workspace);
  const visible = current ? snapshot.visible : null;
  const locale = useLocale();
  useEffect(() => {
    if (!account) return;
    let pending;
    async function refresh() {
      if (pending) return;
      const controller = new AbortController();
      pending = controller;
      try {
        const data = await api("/api/creation/video-access", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (typeof data.visible !== "boolean") throw new Error("INVALID_VIDEO_ACCESS");
        const previous = lastResult.current;
        if (userId && (previous?.userId === userId ? previous.visible !== data.visible : !data.visible)) invalidateProjectLists(userId);
        lastResult.current = { userId, visible: data.visible };
        setSnapshot({ account, workspace, visible: data.visible });
      } catch {
        if (!controller.signal.aborted) setSnapshot(previous =>
          previous?.account === account && previous.workspace === workspace && previous.visible !== "error"
            ? previous : { account, workspace, visible: "error" });
      } finally { pending = null; }
    }
    const foreground = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const timer = setInterval(foreground, 60000);
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("pageshow", foreground);
    return () => {
      pending?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("pageshow", foreground);
    };
  }, [account, userId, workspace]);
  useEffect(() => {
    if (workspace && visible === false) window.location.replace(`/${locale}`);
  }, [workspace, visible, locale]);
  return <Access.Provider value={visible}>{children}</Access.Provider>;
}

export function VideoRoute({ children, entry }) {
  const visible = useContext(Access), zh = useLocale() === "zh";
  const catalog = usePublicCatalog();
  if (visible === "error") return <div role="alert" className="m-auto p-6 text-sm text-secondary-text">
    {zh ? "暂时无法确认访问权限。" : "Could not verify access. "}
    <button type="button" className="text-primary" onClick={() => window.location.reload()}>{zh ? "重新加载" : "Reload"}</button>
  </div>;
  if (entry && catalog.animation && visible == null) return <section className="m-auto max-w-2xl px-6 py-12 text-center">
    <h1 className="text-3xl font-bold">{zh ? "AI 视频制作" : "AI video maker"}</h1>
    <p className="mt-4 leading-7 text-secondary-text">{zh ? "写一个想法，或上传 PDF、Word 和 Markdown 原稿。确认旁白后，继续调整分镜、语音和字幕。" : "Start with an idea or import a PDF, Word or Markdown file. Review the script, then edit scenes, voice and captions."}</p>
    <nav className="my-5 flex flex-wrap justify-center gap-5 text-primary">
      <Link href="/tools/article-to-video">{zh?"文章转视频":"Article to video"}</Link>
      <Link href="/tools/script-to-video">{zh?"逐字稿生成视频":"Script to video"}</Link>
      {catalog.templates && <Link href="/templates">{zh?"浏览动画模板":"Browse templates"}</Link>}
    </nav>
    <p role="status" className="text-sm text-secondary-text">{zh?"正在打开工作台…":"Opening editor…"}</p>
  </section>;
  return visible === true ? children : <><h1 className="sr-only">{zh ? "AI 视频制作" : "AI video maker"}</h1><BrandLoader label={zh ? "正在打开页面" : "Opening page"} /></>;
}
