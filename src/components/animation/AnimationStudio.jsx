"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, Download, LoaderCircle } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { downloadBlob } from "@/lib/video/export";
import { api } from "@/lib/client-api";
import { standaloneDocument } from "@/lib/domain/studio/animation-templates";
import { prepareAnimation, sceneRequest } from "@/lib/video/animation-media";
import AnimationMixer, { AnimationSource } from "./AnimationMixer";
import AnimationPreview from "./AnimationPreview";
import AnimationStyles from "./AnimationStyles";
import { animationMessage } from "./messages";

const TOOL_LABELS = {
  web_research: ["联网调研", "Web research"],
  search_icon: ["查找图标", "Find icons"],
  search_photos: ["搜索图片", "Search photos"],
  review_frames: ["关键帧自查", "Visual review"],
  confirm_script: ["脚本待确认", "Script review"], read_scene: ["读取分镜", "Read scene"], write_scene: ["制作分镜", "Compose scene"],
  edit_file: ["局部编辑", "Edit"], contract_check: ["结构检查", "Check structure"],
  write_file: ["写入文件", "Wrote file"], write_svg: ["写入 SVG", "Wrote SVG"], read_file: ["读取文件", "Read file"], read_svg: ["读取 SVG", "Read SVG"],
  set_duration: ["调整时长", "Set duration"], ask_user_question: ["提问", "Question"], complete: ["完成", "Done"], report_error: ["报告错误", "Reported an error"],
};
const MAX_AUTO_RETRIES = 3;
// 请求中断（网络错误、网关超时）或提示占用时，服务端可能仍在执行这一步：等它结束再继续，不立刻重发。
const transient = failure => failure.code === "ANIMATION_RUN_BUSY" || !failure.status || failure.status === 504;
const snapshotUrl = sessionId => `/api/animation/agent?sessionId=${encodeURIComponent(sessionId)}`;

function ScriptApproval({ question, send, sending, zh }) {
  const [style, setStyle] = useState("");
  const chosen = question.styles?.find(item => item.id === style);
  const label = zh ? "确认脚本，开始制作" : "Approve script and produce";
  const text = chosen ? `${label} · ${zh ? chosen.zh : chosen.en}` : label;
  return <div className="space-y-2">
    {question.styles?.length > 0 && <>
      <p className="text-xs text-secondary-text">{zh ? "保留脚本风格，或选择一种视觉风格" : "Keep the proposed style or choose a visual direction"}</p>
      <AnimationStyles zh={zh} value={style} onChange={setStyle} styles={question.styles} disabled={sending} />
    </>}
    <button type="button" disabled={sending} className="rounded-xl bg-primary px-4 py-2 text-sm text-primary-btn-text" onClick={() => send(text, { approve: true, style: chosen?.id })}>{label}</button>
  </div>;
}

function AnimationStatement({ sessionId, run, zh }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(run.version);
  const [data, setData] = useState(null);
  const query = `${snapshotUrl(sessionId)}&statement=${version}`;
  const cursor = `${query}:${run.steps}`;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api(query, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData({ ...result, cursor }); })
      .catch(error => { if (!controller.signal.aborted) setData({ error: error.code || "REQUEST_FAILED", cursor }); });
    return () => controller.abort();
  }, [open, query, cursor]);
  const statement = data?.cursor === cursor ? data : null;
  return <details className="text-xs text-secondary-text" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-primary">{zh ? "项目用量与扣费明细" : "Project usage and charges"}</summary>
    <div className="mt-2 flex items-center justify-between gap-2">
      <button disabled={version <= 1} type="button" className="disabled:opacity-40" onClick={() => setVersion(version - 1)}>{zh ? "上一版" : "Previous"}</button>
      <span>v{version} / {run.version}</span>
      <button disabled={version >= run.version} type="button" className="disabled:opacity-40" onClick={() => setVersion(version + 1)}>{zh ? "下一版" : "Next"}</button>
    </div>
    {!statement ? <p role="status">{zh ? "加载中…" : "Loading…"}</p> : statement.error ? <p role="alert">{animationMessage(statement.error, zh)}</p> : <>
      <p className="my-2">{zh ? `项目累计 ${statement.projectCredits} 积分，仅计已结算的模型调用。` : `Project total: ${statement.projectCredits} credits for settled model calls only.`}</p>
      <div className="max-h-32 overflow-auto tabular-nums">
        {statement.charges.length ? <table className="w-full text-right">
          <thead className="sticky top-0 bg-bg-card"><tr>{(zh ? ["步骤", "输入", "缓存", "输出", "积分"] : ["Step", "Input", "Cached", "Output", "Credits"]).map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{statement.charges.map((charge, i) => <tr key={i}><th scope="row">{i+1}</th><td>{charge.inputTokens}</td><td>{charge.cachedInputTokens}</td><td>{charge.outputTokens}</td><td>{charge.creditsCharged}</td></tr>)}</tbody>
        </table> : <p>{zh ? "本版暂无扣费记录" : "No charges for this version"}</p>}
      </div>
    </>}
  </details>;
}

export default function AnimationStudio({ sessionId }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [mixState, setMixState] = useState(null);
  const [mixOpen, setMixOpen] = useState(null);
  const [background, setBackground] = useState(false);
  const [sharedLink, setSharedLink] = useState(null);
  const [rendering, setRendering] = useState(false);
  const renderController = useRef(null);
  useEffect(() => () => renderController.current?.abort(), []);
  const [tab, setTab] = useState("preview"), [mobilePreview, setMobilePreview] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loaded, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [reload, setReload] = useState(0);
  const [input, setInput] = useState("");
  const [editIndex, setEditIndex] = useState(null);
  const editor = useRef(null);
  const [sending, setSending] = useState(false);
  // hold 非空时暂停自动推进：wait 为 true 表示正在等服务端把上一步做完，否则是需要用户处理的错误。
  const [hold, setHold] = useState(null);
  const [retries, setRetries] = useState(0);
  const end = useRef(null);
  const session = snapshot?.session, run = snapshot?.run, fileId = snapshot?.fileId;
  const runId = run?.id, paused = run?.status === "paused", completed = run?.status === "completed";
  const pendingCost = run?.usage?.pendingCost || 0;
  const file = loaded?.id === fileId ? loaded : null;
  const dirty = mixState?.id === fileId && mixState?.dirty;
  const mediaBusy = mixState?.id === fileId && mixState?.busy;
  useEffect(() => {
    if (!dirty && !mediaBusy) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, mediaBusy]);
  const running = run?.status === "running", steps = run?.steps, messageCount = session?.messages.length;

  useEffect(() => {
    const controller = new AbortController();
    api(snapshotUrl(sessionId), { signal: controller.signal })
      .then(setSnapshot)
      .catch(failure => { if (!controller.signal.aborted) setLoadError(failure.code || "REQUEST_FAILED"); });
    return () => controller.abort();
  }, [sessionId]);

  const width = session?.width, height = session?.height, duration = session?.duration;
  // 文件有新版本时重新取预览文档。
  useEffect(() => {
    if (!fileId) return;
    const controller = new AbortController();
    api(`/api/animation/files?sessionId=${encodeURIComponent(sessionId)}&fileId=${encodeURIComponent(fileId)}`, { signal: controller.signal })
      .then(next => prepareAnimation(next, { width, height, duration }, controller.signal).catch(error => {
        if (controller.signal.aborted) throw error;
        return { ...next, content: null, mediaError: error.code || "ANIMATION_MEDIA_MISSING" };
      }))
      .then(next => { if (controller.signal.aborted) return; setFile(next); setFileError(null); })
      .catch(failure => { if (!controller.signal.aborted) setFileError({ id: fileId, code: failure.code }); });
    return () => controller.abort();
  }, [fileId, sessionId, completed, reload, width, height, duration]);

  // Agent 循环：版本在运行中且没有被暂停时，一步一步推进。
  useEffect(() => {
    if (!running || hold || sending) return;
    const controller = new AbortController();
    api("/api/animation/agent?action=step", { method: "POST", timeoutMs: 245000, body: { sessionId, runId, steps }, signal: controller.signal })
      .then(next => { if (!controller.signal.aborted) { setSnapshot(next); setRetries(0); } })
      .catch(failure => {
        if (controller.signal.aborted) return;
        const wait = transient(failure) && retries < MAX_AUTO_RETRIES;
        if (wait) setRetries(count => count + 1);
        setHold({ code: failure.code || "REQUEST_FAILED", wait });
      });
    return () => controller.abort();
  }, [running, runId, steps, hold, retries, sessionId, sending]);

  useEffect(() => {
    if (sending || !hold?.wait && !(paused && run?.busy)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api(snapshotUrl(sessionId), { signal: controller.signal })
        .then(next => { if (controller.signal.aborted) return; setSnapshot(next); if (next.run?.steps !== steps) setRetries(0); setHold(next.run?.busy ? { ...hold, wait: true } : null); })
        .catch(failure => { if (!controller.signal.aborted) setHold({ code: failure.code, wait: false }); });
    }, 3000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [hold, sessionId, paused, run?.busy, sending, steps]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messageCount]);

  async function command(action, args = {}) {
    if (sending || !run) return;
    if (action === "message" && (mediaBusy || dirty && !window.confirm(t("将放弃未保存的素材编辑，继续吗？", "Discard unsaved media edits and continue?")))) return;
    setSending(true);
    try {
      if (["resume", "cancel", "settle"].includes(action)) args = { ...args, revision: run.revision };
      if (action === "resume" && run.errorCode === "ANIMATION_TERMS_CHANGED") {
        const { models } = await api("/api/animation/agent?catalog=1");
        const model = run.channel ? models.find(item => item.id === run.channel) : models[0];
        if (!model) throw Object.assign(new Error(), { status: 503, code: "ANIMATION_NOT_CONFIGURED" });
        const { inputTokensPer1M, cachedInputTokensPer1M, outputTokensPer1M } = model.pricing;
        const rates = `${inputTokensPer1M} / ${cachedInputTokensPer1M} / ${outputTokensPer1M}`;
        const limits = t(`最低余额 ${model.minBalance} 积分 · 每版最多 ${model.maxSteps} 步 · 自查最多 ${model.reviewFrames} 帧`,
          `Minimum balance: ${model.minBalance} credits · Up to ${model.maxSteps} steps per version · Up to ${model.reviewFrames} review frames`);
        if (!window.confirm(`${model.label} · ${t("每百万 token 积分（输入 / 缓存 / 输出）", "Credits per million tokens (input / cached / output)")}: ${rates}\n${limits}\n${t("确认继续计费？", "Resume billing?")}`)) return;
        args = { ...args, terms: model.terms };
      }
      const next = await api(`/api/animation/agent?action=${action}`, { method: "POST", body: { sessionId, runId, steps, ...args } });
      setSnapshot(next); setHold(null); setRetries(0);
      if (action === "feedback" && args.share !== undefined) {
        if (next.link) {
          const url = new URL(next.link, window.location.origin).href;
          setSharedLink({ runId, url });
          try { await navigator.clipboard.writeText(url); } catch { /* Manual copy stays available. */ }
        } else if (sharedLink?.runId === (args.runId || runId)) setSharedLink(null);
      }
      if (action === "mix") setTab("preview");
      if (action === "message") { setInput(""); setEditIndex(null); setBackground(false); setTab("preview"); }
    } catch (failure) {
      if (action !== "pause" && transient(failure)) setHold({ code: failure.code, wait: true });
      else setHold({ code: failure.code || "REQUEST_FAILED", wait: false });
    } finally { setSending(false); }
  }
  function send(text, args) {
    if (!text.trim() || running || paused) return;
    // A missing preview must not turn a scoped instruction into a project-wide edit.
    const request = !args && run?.status !== "waiting_input"
      ? sceneRequest(text, completed && file?.mode === "scenes" ? file.scenes : null, editIndex)
      : { text: text.trim() };
    if (!request) return setHold({ code: "ANIMATION_SCENE_REFERENCE" });
    return command("message", { ...request, background, ...args });
  }

  function editScene(index, repair = false) {
    setMobilePreview(false); setEditIndex(index);
    if (repair) setInput(t("调整字号、换行和留白，确保画面内文字完整可见。", "Fix type size, wrapping and margins to keep all text inside the frame."));
    editor.current?.focus();
  }

  async function renderVideo() {
    if (renderController.current) { renderController.current.abort(); return; }
    const controller = new AbortController();
    renderController.current = controller; setRendering(true); setHold(null);
    const timer = setTimeout(() => controller.abort(new Error("REQUEST_TIMEOUT")), 660000);
    try {
      const result = await fetch("/api/animation/export", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, runId, steps }), signal: controller.signal });
      if (!result.ok || !result.headers.get("content-type")?.startsWith("video/mp4")) throw new Error();
      const blob = await result.blob();
      const length = Number(result.headers.get("content-length"));
      if (!blob.size || length && blob.size !== length) throw new Error("INCOMPLETE_VIDEO");
      controller.signal.throwIfAborted();
      downloadBlob(blob, `${session.name}.mp4`);
    } catch {
      if (!controller.signal.aborted || controller.signal.reason?.message === "REQUEST_TIMEOUT") setHold({ code: "ANIMATION_RENDER_UNAVAILABLE" });
    } finally { clearTimeout(timer); renderController.current = null; setRendering(false); }
  }

  function download() {
    if (!file?.content || !session || !completed) return;
    downloadBlob(new Blob([file.content], { type: `${file.mimeType};charset=utf-8` }), `${session.name || "animation"}.${session.kind}`);
  }

  if (loadError) return <main className="mx-auto max-w-prose px-4 py-10 space-y-3" role="alert"><p className="text-sm text-primary-text">{animationMessage(loadError, zh)}</p><Link href="/animation" className="text-sm text-primary">{t("返回动画首页", "Back to animations")}</Link></main>;
  if (!session) return <main className="mx-auto max-w-prose px-4 py-10"><p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p></main>;

  const last = session.messages.at(-1);
  const options = run?.status === "waiting_input" && last?.kind === "question" ? last.options || [] : [];
  const status = !run ? "" : running ? (hold?.wait ? t("等待上一步完成…", "Waiting for the previous step…") : t(`正在生成 · 第 ${run.steps + 1} 步`, `Working · step ${run.steps + 1}`))
    : paused ? (run.errorCode ? animationMessage(run.errorCode, zh) : run.busy ? t("当前步骤结束后暂停", "Pausing after this step") : t("已暂停", "Paused"))
    : run.status === "waiting_input" ? t("等待你的回复", "Waiting for your reply")
    : run.status === "completed" ? t("已完成", "Completed") : animationMessage(run.errorCode, zh);

  return <main className="flex flex-col gap-4 p-4 lg:h-[calc(100dvh-5rem)] lg:flex-row">
    <nav className="flex gap-2 rounded-xl bg-bg-card p-1 text-sm lg:hidden">{[false, true].map(preview => <button type="button" key={String(preview)} className="flex-1 rounded-lg p-2 aria-pressed:bg-primary-muted aria-pressed:text-primary" aria-pressed={mobilePreview === preview} onClick={() => setMobilePreview(preview)}>{preview ? t("预览", "Preview") : t("对话", "Chat")}</button>)}</nav>
    <section className={`${mobilePreview ? "hidden" : "flex"} min-h-[360px] flex-col rounded-[16px] border border-divider bg-bg-card lg:flex lg:w-[400px] lg:shrink-0`}>
      <header className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3">
        <div className="min-w-0"><h1 className="truncate text-sm font-medium text-primary-text">{session.name}</h1><p className="text-xs text-secondary-text">{session.kind === "html" ? t("HTML 视频", "HTML video") : t("SVG 动画", "SVG animation")} · {session.ratio} · {session.duration}s{run ? ` · ${t(`第 ${run.version} 版`, `v${run.version}`)}` : ""}</p></div>
        <Link href="/animation/sessions" onClick={event => { if (mediaBusy || dirty && !window.confirm(t("素材尚未保存，确定离开？", "Discard unsaved media edits and leave?"))) event.preventDefault(); }} className="shrink-0 text-xs text-primary">{t("我的动画", "My animations")}</Link>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {session.messages.map(message => <article key={message.id} className={`rounded-[12px] px-3 py-2 text-sm ${message.role === "user" ? "ml-8 bg-primary-muted text-primary-text" : "mr-8 border border-divider text-primary-text"}`}>
          {message.scene && <p className="mb-1 text-xs text-secondary-text">{t(`第 ${message.scene} 镜`, `Scene ${message.scene}`)}{message.imageFrom && t(` · 使用第 ${message.imageFrom} 镜配图`, ` · Image from scene ${message.imageFrom}`)}</p>}
          {message.text && <p className="whitespace-pre-wrap break-words">{message.text}</p>}
          {message.sources && (message.sources.length ? <ul className="mt-2 text-xs text-primary">{message.sources.map(source => <li key={source.url}><a target="_blank" rel="noopener noreferrer" className="break-words underline" href={source.url}>{source.title}</a></li>)}</ul> : <p className="text-xs text-secondary-text">{t("没有可核对的来源，未采用本次调研内容。", "Research discarded: no verifiable sources returned.")}</p>)}
          {message.plan?.scenes && <ol className="mt-3 space-y-2">{message.plan.scenes.map((scene, i) => <li key={i} className="border-l-2 border-primary/40 pl-2"><strong className="text-xs">{i + 1}. {scene.title} · {scene.duration}s</strong><p className="text-xs text-secondary-text">{scene.description}</p>{scene.narration && <p className="mt-1 text-xs">“{scene.narration}”</p>}</li>)}</ol>}
          {message.estimate && <p className="mt-2 text-xs text-secondary-text">{t(`预计制作消耗 ${message.estimate.join("–")} 积分，仅供参考，不含配图和配音。`, `Estimated production: ${message.estimate.join("–")} credits, excluding images and audio.`)} {message.autoApproved && t("已自动确认", "Auto-approved")}</p>}
          {message.threshold && <p className="mt-2 text-xs text-secondary-text">{t(`本版已达到 ${message.threshold} 积分暂停线，继续后不再自动暂停。`, `Reached ${message.threshold} credits. Resuming clears the threshold.`)}</p>}
          {message.problem && <p className="mt-2 break-words text-xs text-secondary-text">{t("检查未通过", "Check failed")} · {message.problem}</p>}
          {message.tools?.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{message.tools.map((name, index) => <span key={`${name}-${index}`} className="rounded border border-divider px-1.5 py-0.5 text-xs text-secondary-text">{TOOL_LABELS[name] ? t(...TOOL_LABELS[name]) : name}</span>)}</p>}
        </article>)}
        {run?.status === "waiting_input" && last?.kind === "script" && <ScriptApproval key={last.id} question={last} send={send} sending={sending} zh={zh} />}
        {options.length > 0 && <div className="flex flex-wrap gap-2">{options.map(option => <button key={option} type="button" disabled={sending} onClick={() => send(option)} className="rounded-[10px] border border-divider px-3 py-1.5 text-xs text-primary-text hover:border-primary/50">{option}</button>)}</div>}
        <div ref={end} />
      </div>

      <footer className="space-y-2 border-t border-divider px-4 py-3">
        <p className="flex items-center justify-between gap-2 text-xs text-secondary-text"><span className="flex items-center gap-1.5">{running && <LoaderCircle size={12} className="animate-spin" />}{status}</span>{run && <span>{t(`本版已用 ${run.usage.credits} 积分`, `${run.usage.credits} credits this version`)}</span>}</p>
        {run && <AnimationStatement key={run.id} sessionId={sessionId} run={run} zh={zh} />}
        {run?.usage.background && running && <p className="text-xs text-secondary-text">{t("已允许后台续跑，离开后仍可能产生费用。", "Background processing enabled. Usage may accrue after leaving.")}</p>}
        {(paused || run?.status === "waiting_input") && !run.busy && <button type="button" className="text-xs text-secondary-text underline" disabled={sending} onClick={() => { if (window.confirm(pendingCost ? t("放弃尚未结算的结果并结束本轮？", "Discard the unsettled result and end this run?") : t("结束本轮生成并保留已完成的步骤？", "End this run and keep completed steps?"))) command("cancel"); }}>{t("结束本轮", "End run")}</button>}
        {paused && !pendingCost && !run.busy && run.usage.researchPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipResearch: true })}>{t("跳过联网调研，继续制作", "Skip research and continue")}</button>}
        {paused && !pendingCost && !run.busy && run.usage.reviewPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipReview: true })}>{t("跳过自查，继续生成并计费", "Skip visual review and resume billing")}</button>}
        {!running && !paused && run?.status !== "waiting_input" && <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" checked={background} onChange={e => setBackground(e.target.checked)} />{t("允许下一版关页后继续生成并计费", "Allow background generation and billing for the next version")}</label>}
        {paused && pendingCost > 0 && <div className="space-y-2 rounded-lg bg-primary-muted p-3 text-xs text-primary-text">
          <p>{t("模型已返回，结果暂存。充值后按原价结算本步，不会再次调用模型或自动开始下一步。", "The result is on hold. Top up and settle at the original rate, without repeating the request or starting the next step.")}</p>
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-primary-btn-text" disabled={sending} onClick={() => command("settle")}>{t(`结算并取回结果 · ${pendingCost} 积分`, `Release result · ${pendingCost} credits`)}</button>
        </div>}
        {(running || paused && !pendingCost) && <div className="flex items-center justify-between gap-3 text-xs text-secondary-text">
          <span>{run.usage.pauseAt > 0 ? t(`达到 ${run.usage.pauseAt} 积分后暂停`, `Pause at ${run.usage.pauseAt} credits`) : t("已发出的调用仍会结算", "In-flight calls are billed")}</span>
          <button type="button" disabled={sending || (paused && run.busy)} className="rounded-lg border border-divider px-3 py-1 text-primary disabled:opacity-40" onClick={() => command(paused ? "resume" : "pause")}>{paused ? t("继续生成", "Resume") : t("暂停", "Pause")}</button>
        </div>}
        {hold && !hold.wait && <p role="alert" className="flex items-center justify-between gap-2 rounded-[10px] border border-divider px-3 py-2 text-xs text-primary-text"><span>{animationMessage(hold.code, zh)}</span>{running && <button type="button" className="shrink-0 text-primary" onClick={() => { setRetries(0); setHold(null); }}>{t("重试", "Retry")}</button>}</p>}
        {editIndex && <button type="button" className="rounded-full bg-primary-muted px-3 py-1 text-xs text-primary" onClick={() => setEditIndex(null)}>{t(`仅修改第 ${editIndex} 镜`, `Scene ${editIndex} only`)} ×</button>}
        {editIndex && file?.scenes?.some(scene => scene.imageId) && <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-text">
          <span>{t("复用已保存配图", "Reuse a saved image")}</span>
          {file.scenes.filter(scene => scene.imageId).map(scene => <button type="button" disabled={sending} key={scene.index} title={scene.title} className="text-primary" onClick={() => {
            const tag = zh ? `@素材${scene.index}` : `@image${scene.index}`;
            setInput(value => `${tag} ${value.replace(/^@(?:素材|image)\d+\s*/i, "")}`.slice(0, 2000));
            editor.current?.focus();
          }}>{zh ? `@素材${scene.index}` : `@image${scene.index}`}</button>)}
        </div>}
        <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void send(input); }}>
          <textarea ref={editor} rows={2} maxLength={2000} value={input} disabled={running || paused || sending} onChange={event => setInput(event.target.value)} aria-label={t("修改要求", "Your request")} placeholder={running ? t("Agent 正在工作…", "The agent is working…") : run?.status === "waiting_input" ? t("回复 Agent 的问题…", "Answer the agent…") : completed && file?.mode === "scenes" ? t("输入修改要求，或 @分镜2 只修改一镜…", "Describe changes or use @scene2 for a single scene…") : t("继续说说想怎么改…", "Describe the changes you want…")} className="min-w-0 flex-1 resize-none rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50" />
          <button type="submit" disabled={running || paused || sending || !input.trim()} aria-label={t("发送", "Send")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{sending ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUp size={16} />}</button>
        </form>
      </footer>
    </section>

    <section className={`${mobilePreview ? "flex" : "hidden"} min-h-[420px] min-w-0 flex-1 flex-col gap-3 rounded-[16px] border border-divider bg-bg-card p-3 lg:flex lg:p-4`}>
      <div className="flex flex-wrap items-center gap-2">
        {[["preview", t("预览", "Preview")], ["mix", t("素材与声音", "Media & audio")], ["code", t("代码", "Code")]].map(([id, label]) => {
          if (id === "mix" && (!completed || file?.mode !== "scenes") || id === "code" && !file?.sources) return null;
          return <button type="button" key={id} aria-pressed={tab === id} className={`${id === "code" ? "hidden lg:block" : ""} rounded-lg px-3 py-2 text-xs font-medium text-secondary-text aria-pressed:bg-primary-muted aria-pressed:text-primary`} onClick={() => { if (id === "mix") setMixOpen(file.id); setTab(id); }}>{label}</button>;
        })}
        {snapshot.versions?.some(v => v !== run?.version) && <select aria-label={t("恢复版本", "Restore version")} value="" disabled={running || paused || sending || run?.status === "waiting_input"} className="ml-auto rounded-lg border border-divider bg-bg-card p-2 text-xs" onChange={event => {
          const version = Number(event.target.value);
          if (version && window.confirm(t(`以第 ${version} 版新建一个副本？当前版本将保留。`, `Restore v${version} as a new copy? Your current version will be preserved.`))) send(t(`恢复第 ${version} 版`, `Restored v${version}`), { restore: version });
        }}><option value="">{t("恢复版本", "Restore version")}</option>{snapshot.versions.filter(v => v !== run?.version).map(v => <option key={v} value={v}>V{v}</option>)}</select>}
        {snapshot.serverExport && completed && file && file.mode !== "legacy" && <button type="button" onClick={renderVideo} className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-xs text-primary-btn-text">{rendering ? t("取消导出", "Cancel export") : t("导出 MP4", "Export MP4")}</button>}
        {session.kind === "svg" && completed && file?.preview && <button type="button" className="rounded-lg border border-divider px-3 py-2 text-xs text-primary-text" onClick={() => downloadBlob(new Blob([standaloneDocument(file.preview, width, height)], { type: "text/html;charset=utf-8" }), `${session.name}.html`)}>{t("下载 HTML", "Download HTML")}</button>}
        <button type="button" onClick={download} disabled={!completed || !file?.content} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-divider px-3 text-xs text-primary-text disabled:opacity-40"><Download size={14} />{session.kind === "html" ? t("下载 HTML", "Download HTML") : t("下载 SVG", "Download SVG")}</button>
      </div>
      {snapshot.shared?.length > 0 && <div className="flex flex-wrap gap-2 text-xs text-primary">{snapshot.shared.map(item => <button type="button" key={item.runId} disabled={sending} onClick={() => command("feedback", { runId: item.runId, share: false })}>{t(`取消分享 V${item.version}`, `Revoke V${item.version}`)}</button>)}</div>}
      {completed && file && <div className="flex flex-wrap items-center gap-3 text-xs text-secondary-text">
        <button type="button" disabled={sending} aria-pressed={Boolean(run.usage.favorite)} onClick={() => command("feedback", { favorite: !run.usage.favorite })} className="aria-pressed:text-primary">{run.usage.favorite ? t("★ 已收藏", "★ Saved") : t("☆ 收藏", "☆ Save")}</button>
        <span>{t("本版评分", "Rate version")} {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={`px-1 text-base ${run.usage.rating >= n ? "text-primary" : "opacity-50"}`} aria-label={`${n}/5`} disabled={sending} onClick={() => command("feedback", { rating: n })}>★</button>)}</span>
        {file.mode !== "legacy" && !file.mediaError && <button type="button" className="text-primary" disabled={sending} onClick={() => {
          if (window.confirm(t("持有链接的任何人都可以查看并保存本版画面和音轨。链接 7 天后过期，重新分享会使之前的链接失效。", "Anyone with the link can view and save this version including audio for 7 days. Creating a new link revokes the previous link."))) command("feedback", { share: true });
        }}>{t("分享此版", "Share version")}</button>}
        {sharedLink?.runId === runId && <input className="w-full rounded-lg border border-divider px-2 py-1" readOnly aria-label={t("分享链接", "Share link")} value={sharedLink.url} onFocus={event => event.target.select()} />}
      </div>}
      {completed && file?.mode === "scenes" && mixOpen === file.id && <div className={tab === "mix" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <AnimationMixer key={file.id} sessionId={sessionId} runId={runId} usage={run.usage} file={file} zh={zh} save={mix => command("mix", mix)} disabled={sending} onState={setMixState} active={tab === "mix"} />
      </div>}
      {dirty && tab !== "mix" && <button className="text-xs text-primary" onClick={() => setTab("mix")}>{t("素材修改尚未保存，预览和导出仍使用上一版。返回编辑", "Unsaved media edits are not in preview or exports. Return to editor")}</button>}
      {file?.mediaError && <p role="alert" className="text-xs text-secondary-text">{animationMessage(file.mediaError, zh)} <button className="text-primary" onClick={() => setReload(value => value+1)}>{t("重试", "Retry")}</button></p>}
      {fileError?.id === fileId && fileId ? <p role="alert" className="m-auto text-sm text-secondary-text">{animationMessage(fileError.code, zh)} <button className="text-primary" type="button" onClick={() => setReload(value => value + 1)}>{t("重试", "Retry")}</button></p>
        : file?.sources && tab === "code" ? <AnimationSource key={file.id} sources={file.sources} zh={zh} />
        : completed && file?.mode === "scenes" && tab === "mix" && mixOpen === file.id ? null
        : file?.preview ? <AnimationPreview key={file.id} selectedScene={editIndex} onSelectScene={completed && !sending ? setEditIndex : null} tracks={file.tracks} sources={file.sources} pictures={file.pictures} captions={file.captions} preview={file.preview} width={session.width} height={session.height} duration={session.duration} zh={zh} scenes={file.scenes} svg={session.kind === "svg"} exportName={completed && file.content ? session.name : null} onEdit={completed ? editScene : null} />
        : <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-bg-page px-5 text-center text-sm text-secondary-text">
          {running && <LoaderCircle size={20} className="animate-spin" />}
          {file?.mode === "plan" ? t("确认脚本后，将在这里逐镜预览。", "Approve the script to preview each scene here.") : t("等待动画画面", "Waiting for artwork")}
          {file?.scenes?.map(scene => <p key={scene.index}>{scene.index}. {scene.title} · {scene.duration}s</p>)}
        </div>}
    </section>
  </main>;
}
