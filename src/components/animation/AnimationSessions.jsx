"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, Clapperboard, PenTool, Plus, Star, LoaderCircle } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useSession } from "next-auth/react";
import { VIDEO_LABELS } from "@/components/video/VideoModes";
import "@/components/discover/projects.css";
import Link from "@/components/ui/NavigationLink";
import { api } from "@/lib/client-api";
import { animationMessage } from "./messages";

export default function AnimationSessions() {
  const locale = useLocale(), zh = locale.startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const { status } = useSession(), auth = useAuth();
  const [filter, setFilter] = useState("all");
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, sessions: [], error: "" });

  useEffect(() => {
    if (status !== "authenticated") return;
    const controller = new AbortController();
    api("/api/animation/agent", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setState({ loading: false, sessions: data.sessions || [], error: "" }); })
      .catch(failure => { if (!controller.signal.aborted) setState({ loading: false, sessions: [], error: failure.code || "REQUEST_FAILED" }); });
    return () => controller.abort();
  }, [status, revision]);

  const rows = state.sessions.filter(item => filter === "all" || (filter === "saved" ? item.favorite : item.kind === filter));
  const labels = { running: t("生成中", "Running"), paused: t("暂停", "Paused"), waiting_input: t("待确认", "Needs approval"), cancelled: t("已结束", "Ended"), failed: t("生成失败", "Failed"), completed: t("已完成", "Complete") };
  return <main className="mp-library">
    <Link href="/projects" className="inline-flex items-center gap-2 text-xs text-secondary-text mb-5"><ArrowLeft size={14}/>{t("全部项目", "All projects")}</Link>
    <header className="mp-heading mp-animation-heading">
      <h1>{t("我的动画", "My animations")}</h1>
      <div className="mp-animation-actions">{["html","svg"].map(kind => <Link href={`/video?mode=${kind}`} key={kind}><Plus size={15}/>{VIDEO_LABELS[kind][zh ? 0 : 1]}</Link>)}</div>
    </header>
    <div className="mp-filters">{[["all",t("最近项目", "Recent")],["html","HTML"],["svg","SVG"],["saved",t("我的收藏", "Favorites")]].map(([id,label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
    {status === "unauthenticated" ? <button className="mp-more" onClick={() => auth.open()}>{t("登录查看动画项目", "Sign in to view projects")}</button>
      : state.loading ? <p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin"/>{t("加载中…", "Loading…")}</p>
      : state.error ? <p role="alert" className="mp-empty">{animationMessage(state.error, zh)}<button type="button" className="text-primary" onClick={() => { setState({ loading: true, sessions: [], error: "" }); setRevision(n => n+1); }}>{t("重试", "Retry")}</button></p>
      : !rows.length ? <p className="mp-empty">{filter === "saved" ? t("还没有收藏的动画。", "No favorites yet.") : t("这里还没有动画项目。", "No animation projects here yet.")}</p>
      : <ul className="mp-history">{rows.map(item => <li key={item.id}>
        <Link href={`/animation/${item.id}`}>
          <span className="mp-format" data-kind={item.kind}>{item.kind === "html" ? <Clapperboard size={21}/> : <PenTool size={21}/>}</span>
          <span>
            <small><b>{VIDEO_LABELS[item.kind][zh ? 0 : 1]}</b> · <span data-status={item.status}>{labels[item.status] || item.status}</span>{item.favorite && <Star size={13} fill="currentColor" aria-label={t("已收藏", "Favorite")}/>}</small>
            <strong title={item.name}>{item.name}</strong>
            <small>{item.promptRatio} · {item.promptDuration}s · V{item.currentVersion}<time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString(locale)}</time></small>
          </span>
        </Link>
      </li>)}</ul>}
    {state.sessions.length >= 50 && <p className="mt-5 text-xs text-secondary-text">{t("显示最近更新的 50 个项目", "Showing the 50 most recently updated projects")}</p>}
  </main>;
}
