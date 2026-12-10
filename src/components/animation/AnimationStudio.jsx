"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, Download, LoaderCircle } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { api } from "@/lib/client-api";
import AnimationPreview from "./AnimationPreview";
import { animationMessage } from "./messages";

const TOOL_LABELS = {
  write_file: ["写入文件", "Wrote file"], write_svg: ["写入 SVG", "Wrote SVG"], read_file: ["读取文件", "Read file"], read_svg: ["读取 SVG", "Read SVG"],
  set_duration: ["调整时长", "Set duration"], ask_user_question: ["提问", "Question"], complete: ["完成", "Done"], report_error: ["报告错误", "Reported an error"],
};
const MAX_AUTO_RETRIES = 3;
// 请求中断（网络错误、网关超时）或提示占用时，服务端可能仍在执行这一步：等它结束再继续，不立刻重发。
const transient = failure => failure.code === "ANIMATION_RUN_BUSY" || !failure.status || failure.status === 504;
const snapshotUrl = sessionId => `/api/animation/agent?sessionId=${encodeURIComponent(sessionId)}`;

export default function AnimationStudio({ sessionId }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [snapshot, setSnapshot] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [file, setFile] = useState(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  // hold 非空时暂停自动推进：wait 为 true 表示正在等服务端把上一步做完，否则是需要用户处理的错误。
  const [hold, setHold] = useState(null);
  const [retries, setRetries] = useState(0);
  const end = useRef(null);
  const session = snapshot?.session, run = snapshot?.run, fileId = snapshot?.fileId;
  const running = run?.status === "running", steps = run?.steps, messageCount = session?.messages.length;

  useEffect(() => {
    const controller = new AbortController();
    api(snapshotUrl(sessionId), { signal: controller.signal })
      .then(setSnapshot)
      .catch(failure => { if (!controller.signal.aborted) setLoadError(failure.code || "REQUEST_FAILED"); });
    return () => controller.abort();
  }, [sessionId]);

  // 文件有新版本时重新取预览文档。
  useEffect(() => {
    if (!fileId) return;
    const controller = new AbortController();
    api(`/api/animation/files?sessionId=${encodeURIComponent(sessionId)}`, { signal: controller.signal }).then(setFile).catch(() => {});
    return () => controller.abort();
  }, [fileId, sessionId]);

  // Agent 循环：版本在运行中且没有被暂停时，一步一步推进。
  useEffect(() => {
    if (!running || hold) return;
    const controller = new AbortController();
    api("/api/animation/agent?action=step", { method: "POST", body: { sessionId }, signal: controller.signal })
      .then(next => { setSnapshot(next); setRetries(0); })
      .catch(failure => {
        if (controller.signal.aborted) return;
        const wait = transient(failure) && retries < MAX_AUTO_RETRIES;
        if (wait) setRetries(count => count + 1);
        setHold({ code: failure.code || "REQUEST_FAILED", wait });
      });
    return () => controller.abort();
  }, [running, steps, hold, retries, sessionId]);

  useEffect(() => {
    if (!hold?.wait) return;
    const timer = setTimeout(() => {
      api(snapshotUrl(sessionId))
        .then(next => { setSnapshot(next); setHold(next.run?.busy ? { ...hold } : null); })
        .catch(() => setHold({ ...hold }));
    }, 3000);
    return () => clearTimeout(timer);
  }, [hold, sessionId]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messageCount]);

  async function send(text) {
    const value = text.trim();
    if (!value || sending || running || !run) return;
    setSending(true); setHold(null); setRetries(0);
    try {
      setSnapshot(await api("/api/animation/agent?action=message", { method: "POST", body: { sessionId, text: value } }));
      setInput("");
    } catch (failure) { setHold({ code: failure.code || "REQUEST_FAILED", wait: false }); }
    finally { setSending(false); }
  }

  function download() {
    if (!file || !session) return;
    const url = URL.createObjectURL(new Blob([file.content], { type: `${file.mimeType};charset=utf-8` })), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${session.name || "animation"}.${session.kind === "html" ? "html" : "svg"}`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (loadError) return <main className="mx-auto max-w-3xl px-4 py-10 space-y-3" role="alert"><p className="text-sm text-primary-text">{animationMessage(loadError, zh)}</p><Link href="/animation" className="text-sm text-primary">{t("返回动画首页", "Back to animations")}</Link></main>;
  if (!session) return <main className="mx-auto max-w-3xl px-4 py-10"><p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p></main>;

  const last = session.messages.at(-1);
  const options = run?.status === "waiting_input" && last?.kind === "question" ? last.options || [] : [];
  const status = !run ? "" : running ? (hold?.wait ? t("等待上一步完成…", "Waiting for the previous step…") : t(`正在生成 · 第 ${run.steps + 1} 步`, `Working · step ${run.steps + 1}`))
    : run.status === "waiting_input" ? t("等待你的回复", "Waiting for your reply")
    : run.status === "completed" ? t("已完成", "Completed") : animationMessage(run.errorCode, zh);

  return <main className="flex flex-col gap-4 p-4 lg:h-[calc(100dvh-5rem)] lg:flex-row">
    <section className="flex min-h-[360px] flex-col rounded-[16px] border border-divider bg-bg-card lg:w-[400px] lg:shrink-0">
      <header className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3">
        <div className="min-w-0"><h1 className="truncate text-sm font-medium text-primary-text">{session.name}</h1><p className="text-xs text-secondary-text">{session.kind === "html" ? t("HTML 视频", "HTML video") : t("SVG 动画", "SVG animation")} · {session.ratio} · {session.duration}s{run ? ` · ${t(`第 ${run.version} 版`, `v${run.version}`)}` : ""}</p></div>
        <Link href="/animation/sessions" className="shrink-0 text-xs text-primary">{t("我的动画", "My animations")}</Link>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {session.messages.map(message => <article key={message.id} className={`rounded-[12px] px-3 py-2 text-sm ${message.role === "user" ? "ml-8 bg-primary-muted text-primary-text" : "mr-8 border border-divider text-primary-text"}`}>
          {message.text && <p className="whitespace-pre-wrap break-words">{message.text}</p>}
          {message.tools?.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{message.tools.map((name, index) => <span key={`${name}-${index}`} className="rounded border border-divider px-1.5 py-0.5 text-xs text-secondary-text">{TOOL_LABELS[name] ? t(...TOOL_LABELS[name]) : name}</span>)}</p>}
        </article>)}
        {options.length > 0 && <div className="flex flex-wrap gap-2">{options.map(option => <button key={option} type="button" disabled={sending} onClick={() => send(option)} className="rounded-[10px] border border-divider px-3 py-1.5 text-xs text-primary-text hover:border-primary/50">{option}</button>)}</div>}
        <div ref={end} />
      </div>

      <footer className="space-y-2 border-t border-divider px-4 py-3">
        <p className="flex items-center justify-between gap-2 text-xs text-secondary-text"><span className="flex items-center gap-1.5">{running && <LoaderCircle size={12} className="animate-spin" />}{status}</span>{run && <span>{t(`本版已用 ${run.usage.credits} 积分`, `${run.usage.credits} credits this version`)}</span>}</p>
        {hold && !hold.wait && <p role="alert" className="flex items-center justify-between gap-2 rounded-[10px] border border-divider px-3 py-2 text-xs text-primary-text"><span>{animationMessage(hold.code, zh)}</span>{running && <button type="button" className="shrink-0 text-primary" onClick={() => { setRetries(0); setHold(null); }}>{t("重试", "Retry")}</button>}</p>}
        <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void send(input); }}>
          <textarea rows={2} maxLength={2000} value={input} disabled={running || sending} onChange={event => setInput(event.target.value)} aria-label={t("修改要求", "Your request")} placeholder={running ? t("Agent 正在工作…", "The agent is working…") : run?.status === "waiting_input" ? t("回复 Agent 的问题…", "Answer the agent…") : t("继续说说想怎么改…", "Describe the changes you want…")} className="min-w-0 flex-1 resize-none rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50" />
          <button type="submit" disabled={running || sending || !input.trim()} aria-label={t("发送", "Send")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{sending ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUp size={16} />}</button>
        </form>
      </footer>
    </section>

    <section className="flex min-h-[420px] min-w-0 flex-1 flex-col gap-3 rounded-[16px] border border-divider bg-bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-primary-text">{t("预览", "Preview")}</h2>
        <button type="button" onClick={download} disabled={!file} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-divider px-3 text-xs text-primary-text disabled:opacity-40"><Download size={14} />{session.kind === "html" ? t("下载 HTML", "Download HTML") : t("下载 SVG", "Download SVG")}</button>
      </div>
      {file
        ? <AnimationPreview key={file.id} preview={file.preview} width={session.width} height={session.height} duration={session.duration} zh={zh} />
        : <p role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("正在准备预览…", "Preparing the preview…")}</p>}
    </section>
  </main>;
}
