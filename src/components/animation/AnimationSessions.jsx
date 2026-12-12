"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { LoaderCircle } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { api } from "@/lib/client-api";
import { animationMessage } from "./messages";

export default function AnimationSessions() {
  const locale = useLocale(), zh = locale.startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [savedOnly, setSavedOnly] = useState(false);
  const [state, setState] = useState({ loading: true, sessions: [], error: "" });

  useEffect(() => {
    const controller = new AbortController();
    api("/api/animation/agent", { signal: controller.signal })
      .then(data => setState({ loading: false, sessions: data.sessions || [], error: "" }))
      .catch(failure => { if (!controller.signal.aborted) setState({ loading: false, sessions: [], error: failure.code || "REQUEST_FAILED" }); });
    return () => controller.abort();
  }, []);

  return <main className="mx-auto w-full max-w-content px-4 py-10 space-y-6">
    <header className="flex items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold text-primary-text">{t("我的动画", "My animations")}</h1>
      <button className="ml-auto rounded-lg border border-divider px-3 py-2 text-xs aria-pressed:text-primary" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>{t("只看收藏", "Favorites")}</button>
      <Link href="/animation" className="h-9 px-4 rounded-[10px] bg-primary text-primary-btn-text text-sm font-medium inline-flex items-center">{t("新建动画", "New animation")}</Link>
    </header>

    {state.loading && <p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p>}
    {state.error && <p role="alert" className="text-sm text-primary-text">{animationMessage(state.error, zh)}</p>}
    {!state.loading && !state.error && !state.sessions.length && <p className="text-sm text-secondary-text">{t("还没有动画工程。", "No animation projects yet.")}</p>}

    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {state.sessions.filter(session => !savedOnly || session.favorite).map(session => <li key={session.id}>
        <Link href={`/animation/${session.id}`} className="block rounded-[16px] border border-divider bg-bg-card p-5 space-y-3 hover:border-primary/50">
          <span className="inline-block rounded px-2 py-0.5 text-xs text-primary bg-primary-muted">{session.kind === "html" ? t("HTML 视频", "HTML video") : t("SVG 动画", "SVG animation")}</span>
          {session.favorite && <span className="ml-2 text-primary">★</span>}
          <span className="ml-2 text-xs text-secondary-text">{({ running: t("生成中", "Running"), paused: t("暂停", "Paused"), waiting_input: t("待确认", "Pending approval"), cancelled: t("已结束", "Ended"), failed: t("生成失败", "Failed"), completed: t("已完成", "Complete") })[session.status]}</span>
          <span className="block text-sm font-medium text-primary-text break-words">{session.name}</span>
          <span className="flex justify-between text-xs text-secondary-text"><span>{session.promptRatio} · {session.promptDuration}s · {t(`第 ${session.currentVersion} 版`, `v${session.currentVersion}`)}</span><span>{new Date(session.updatedAt).toLocaleDateString(locale)}</span></span>
        </Link>
      </li>)}
    </ul>
  </main>;
}
