"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client-api";
import { isAnimationMode, videoDestination, videoModes } from "@/lib/video/entry-modes";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import BrandLoader from "@/components/ui/BrandLoader";
import Link from "@/components/ui/NavigationLink";
import GuestGate from "@/components/ui/GuestGate";
import { useAuth } from "@/components/auth/AuthProvider";
import { useVideoMode } from "./VideoDrafts";

const AnimationHome = lazy(() => import("@/components/animation/AnimationHome"));
const ModelWorkspace = lazy(() => import("./VideoWorkspace"));

function Entry({ legacyKind, loading }) {
  const query = useSearchParams(), zh = useLocale() === "zh";
  const { data: session, status } = useSession(), userId = session?.user?.id;
  const auth = useAuth(), router = useNavigationRouter();
  const { mode: preferred, setMode } = useVideoMode();
  const documentId = query.get("document"), requested = legacyKind || query.get("mode");
  const [caps, setCaps] = useState(null), [revision, retry] = useState(0);
  const needsCatalog = Boolean(userId && !documentId);
  useEffect(() => {
    if (!needsCatalog) return;
    const controller = new AbortController();
    api("/api/creation/capabilities", { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setCaps(data);
    }).catch(() => { if (!controller.signal.aborted) setCaps(false); });
    return () => controller.abort();
  }, [needsCatalog, userId, revision]);
  // Sync only after the URL change has committed (a model draft can veto navigation).
  const modes = videoModes(userId ? caps : { animation: true });
  const { mode, error } = videoDestination({ documentId, requested, preferred, modes });
  useEffect(() => {
    if (mode && !documentId && requested) setMode(mode);
  }, [mode, documentId, requested, setMode]);
  if (status === "loading" || (needsCatalog && caps === null)) return loading;
  if (!userId && (documentId || requested === "video" || requested === "motion")) return <GuestGate
    images={["film-morning-market.4ce00a57e01e", "midnight-train.6fb4b8359f5b", "little-astronaut.9e7403880999"]}
    title={zh ? "视频工作台" : "Video workspace"} description={zh ? "登录后打开视频项目，继续编辑。" : "Sign in to open your video project."}
    action={zh ? "登录" : "Sign in"} onAction={() => auth.open()} />;
  if (error) return <main className="mx-auto flex max-w-prose flex-col items-center gap-5 px-5 py-20 text-sm text-secondary-text" role="alert">
    {error === "invalid" ? (zh ? "视频项目链接无效" : "Invalid video project link") : caps === false ? (zh ? "无法加载视频创作方式" : "Could not load video modes") : (zh ? "当前账号暂未开放这种创作方式" : "This mode is not available for your account")}
    {caps === false && <button type="button" className="text-primary" onClick={() => { setCaps(null); retry(n => n + 1); }}>{zh ? "重新加载" : "Retry"}</button>}
    {modes.length > 0 && <Link className="text-primary" href="/video">{zh ? "打开视频工作台" : "Open video workspace"}</Link>}
    <Link href="/projects">{zh ? "查看已有项目" : "My projects"}</Link>
  </main>;
  function onMode(next) {
    if (!modes.includes(next) || next === mode) return;
    router.replace(`/video?mode=${next}`, { scroll: false });
  }
  if (isAnimationMode(mode)) return <AnimationHome key={`${userId || "guest"}:${mode}`} kind={mode} modes={modes} onMode={onMode} guest={!userId} />;
  return <ModelWorkspace key={documentId ? `document:${documentId}` : `create:${mode}:${query.get("new") || ""}`} userId={userId} documentId={documentId} initialMode={mode} modes={modes} onMode={onMode} zh={zh} />;
}

export default function VideoEntry({ legacyKind }) {
  const loading = <BrandLoader label={useLocale() === "zh" ? "正在打开视频工作台" : "Opening video workspace"} />;
  return <Suspense fallback={loading}><Entry legacyKind={legacyKind} loading={loading} /></Suspense>;
}
