"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";
import { api } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import BrandLoader from "@/components/ui/BrandLoader";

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

export function VideoRoute({ children }) {
  const visible = useContext(Access), zh = useLocale() === "zh";
  if (visible === "error") return <div role="alert" className="m-auto p-6 text-sm text-secondary-text">
    {zh ? "暂时无法确认访问权限。" : "Could not verify access. "}
    <button type="button" className="text-primary" onClick={() => window.location.reload()}>{zh ? "重新加载" : "Reload"}</button>
  </div>;
  // 权限确认前服务端只能输出加载状态，主标题一并输出，供搜索引擎识别页面。
  return visible === true ? children : <><h1 className="sr-only">{zh ? "AI 视频制作" : "AI video maker"}</h1><BrandLoader label={zh ? "正在打开页面" : "Opening page"} /></>;
}
