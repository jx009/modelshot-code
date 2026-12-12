"use client";

import AnimationStyles from "./AnimationStyles";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { LoaderCircle, WandSparkles } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { api, requestKey } from "@/lib/client-api";
import { animationMessage } from "./messages";

const RATIOS = ["16:9", "9:16", "1:1", "4:3"];
const KINDS = [
  { id: "html", title: ["HTML 视频", "HTML video"], note: ["先确认脚本，再逐镜制作图文、数据与产品演示", "Approve a storyboard, then animate each scene"] },
  { id: "svg", title: ["SVG 动画", "SVG animation"], note: ["矢量原生动画，可直接下载 .svg 使用", "Native vector animation you can download as .svg"] },
];
const field = "w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50";

export default function AnimationHome({ initialKind = "html" }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const router = useNavigationRouter();
  const request = useRef(null);
  const [preference, setPreference] = useState(null);
  const [kind, setKind] = useState(initialKind);
  const [upload, setUpload] = useState(null);
  const [models, setModels] = useState(null), [provider, setProvider] = useState("");
  const [style, setStyle] = useState(""), [autoApprove, setAutoApprove] = useState(false);
  const selected = models?.find(item => item.id === provider) || models?.[0];
  useEffect(() => {
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setModels(data.models);
      const key = `animation-auto-approve:${data.account}`;
      setPreference(key);
      try { setAutoApprove(localStorage.getItem(key) === "1"); } catch { /* Restricted storage. */ }
    }).catch(() => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, []);
  const [research, setResearch] = useState(false);
  const [background, setBackground] = useState(false);
  const [pauseAt, setPauseAt] = useState("");
  const [ratio, setRatio] = useState("16:9");
  const [duration, setDuration] = useState(8);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maxDuration = kind === "html" ? 120 : 60;

  async function create(event) {
    event.preventDefault();
    if (busy || !selected || !prompt.trim()) return;
    setBusy(true); setError("");
    try {
      const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
      if (kind === "svg" && upload && (upload.size > 100000 || !/\.svg$/i.test(upload.name))) throw new Error("ANIMATION_INVALID_SVG");
      const svg = kind === "svg" && upload ? await upload.text() : undefined;
      const body = { kind, ratio, duration: seconds, prompt: prompt.trim(), model: selected.id, terms: selected.terms, research: Boolean(kind === "html" && selected.webSearch && research), style: kind === "html" ? style : undefined, autoApprove: kind === "html" && autoApprove, background, svg, pauseAt: pauseAt ? Number(pauseAt) : undefined };
      const digest = JSON.stringify(body);
      if (request.current?.digest !== digest) request.current = { digest, key: requestKey() };
      const { sessionId } = await api("/api/animation/agent?action=create", { method: "POST", key: request.current.key, body });
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      setError(animationMessage(failure.code || failure.message, zh));
      setBusy(false);
    }
  }

  return <main className="mx-auto w-full max-w-prose px-4 py-10 space-y-6">
    <header className="flex items-end justify-between gap-4 flex-wrap">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-primary-text">{t("AI 动画", "AI animation")}</h1>
        <p className="text-sm text-secondary-text">{t("描述你想要的画面，由 Agent 生成可播放、可继续修改的 HTML 视频或 SVG 动画。", "Describe the scene and the agent builds an HTML video or SVG animation you can play and keep refining.")}</p>
      </div>
      <Link href="/video" className="text-sm text-primary">{t("AI 视频", "AI video")}</Link>
      <Link href="/animation/sessions" className="text-sm text-primary">{t("我的动画", "My animations")}</Link>
    </header>

    <form onSubmit={create} className="rounded-[16px] border border-divider bg-bg-card p-5 space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label={t("动画类型", "Animation type")}>
        {KINDS.map(option => <button key={option.id} type="button" role="radio" aria-checked={kind === option.id} disabled={busy} onClick={() => { setKind(option.id); setError(""); if (option.id === "svg") setDuration(d => Math.min(d, 60)); }} className={`rounded-[12px] border p-4 text-left ${kind === option.id ? "border-primary bg-primary-muted" : "border-divider"}`}>
          <span className="block text-sm font-medium text-primary-text">{t(...option.title)}</span>
          <span className="mt-1 block text-xs text-secondary-text">{t(...option.note)}</span>
        </button>)}
      </div>

      {selected && <div className="space-y-2">
        <select aria-label={t("动画模型", "Animation model")} value={selected.id} className={field} disabled={busy} onChange={event => { setProvider(event.target.value); setResearch(false); setStyle(""); }}>
          {models.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <p className="text-xs text-secondary-text">{t("每百万 token 积分 · 输入 / 缓存 / 输出", "Credits per million tokens · input / cached / output")} {selected.pricing.inputTokensPer1M} / {selected.pricing.cachedInputTokensPer1M} / {selected.pricing.outputTokensPer1M} · {t("最低余额", "Minimum balance")} {selected.minBalance} · {t("每版最多", "Per version: up to")} {selected.maxSteps} {t("步", "steps")} · {t("自查最多", "Review up to")} {selected.reviewFrames} {t("帧", "frames")}</p>
      </div>}
      {models?.length === 0 && <p role="alert" className="text-xs text-secondary-text">{animationMessage("ANIMATION_NOT_CONFIGURED", zh)}</p>}
      {kind === "html" && <AnimationStyles disabled={busy} zh={zh} styles={selected?.styles} value={style} onChange={setStyle} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-xs text-secondary-text"><span>{t("画幅比例", "Aspect ratio")}</span>
          <select className={field} value={ratio} onChange={event => setRatio(event.target.value)}>{RATIOS.map(value => <option key={value} value={value}>{value}</option>)}</select>
        </label>
        <label className="block space-y-1 text-xs text-secondary-text"><span>{t(`时长（1–${maxDuration} 秒）`, `Duration (1–${maxDuration}s)`)}</span>
          <input className={field} type="number" min="1" max={maxDuration} step="1" value={duration} onChange={event => setDuration(event.target.value)} />
        </label>
      </div>

      {kind === "svg" && <label className="block space-y-1 text-xs text-secondary-text"><span>{t("已有 SVG（可选，最大 100 KB）", "Existing SVG (optional, up to 100 KB)")}</span>
        <input className={field} type="file" accept=".svg,image/svg+xml" disabled={busy} onChange={event => setUpload(event.target.files?.[0] || null)} />
        {upload && <span>{upload.name}</span>}
      </label>}
      <div className="flex flex-wrap gap-2">{(kind === "svg" ? [["描边 Logo", "Draw a logo"], ["加载动画", "Loading loop"], ["文字动效", "Kinetic type"], ["线条描绘", "Line tracing"], ["手绘风", "Sketch"], ["流程图", "Flowchart"], ["数据可视化", "Data visualization"], ["地图路线", "Route map"], ["火柴人", "Stick figure"], ["产品演示", "Product demo"], ["科普图解", "Science diagram"]] : [["产品发布", "Launch film"], ["数据故事", "Data story"], ["科普讲解", "Explainer"]]).map(([cn, en]) => <button key={cn} type="button" disabled={busy} className="rounded-full border border-divider px-3 py-1 text-xs text-secondary-text hover:text-primary" onClick={() => setPrompt(value => `${t(cn, en)} · ${value}`.slice(0, 4000))}>{t(cn, en)}</button>)}</div>
      <label className="block space-y-1 text-xs text-secondary-text"><span>{t("创作需求", "What to make")}</span>
        <textarea className={`${field} resize-y`} rows={6} maxLength={4000} required value={prompt} onChange={event => setPrompt(event.target.value)} placeholder={t("例如：新品发布倒计时，深色背景，数字从 3 跳到 1 后出现品牌名", "e.g. a product-launch countdown on a dark background, 3 to 1, then the brand name")} />
      </label>

      <label className="block space-y-1 text-xs text-secondary-text"><span>{t("本版累计使用多少积分后暂停（可选）", "Pause after spending this many credits (optional)")}</span>
        <input type="number" className={field} min="1" max="1000000" value={pauseAt} onChange={event => setPauseAt(event.target.value)} placeholder={t("不设置", "No threshold")} />
        <span>{t("每步结算后检查，最后一步可能超过阈值。", "Checked after each step. The last step can exceed the threshold.")}</span>
      </label>
      {kind === "html" && selected?.webSearch && <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" checked={research} onChange={event => setResearch(event.target.checked)} />{t("脚本前联网调研一次（按 token 计费）。需求会交给搜索服务，请勿输入隐私或机密。", "Research once before writing the script (billed by token). Your brief goes to search; omit private information.")}</label>}
      {kind === "html" && <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" disabled={!selected} checked={autoApprove} onChange={event => {
        setAutoApprove(event.target.checked);
        try { localStorage.setItem(preference, event.target.checked ? "1" : "0"); } catch { /* Session only. */ }
      }} />{t("本次及以后自动确认首版脚本并继续计费（此浏览器）", "Automatically approve initial scripts and continue billing on this browser")}</label>}
      <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" checked={background} onChange={event => setBackground(event.target.checked)} />{t("允许关闭页面后继续生成并计费，直到等待确认、暂停或完成（需后台服务在线）", "Continue generating and billing after leaving until approval, pause or completion (requires a worker).")}</label>
      {error && <p role="alert" className="text-sm text-primary-text rounded-[10px] border border-divider px-3 py-2">{error}</p>}

      <button type="submit" disabled={busy || !selected || !prompt.trim()} className="h-10 px-5 rounded-[10px] bg-primary text-primary-btn-text text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50">
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <WandSparkles size={14} />}{t("开始创作", "Create")}
      </button>
      <p className="text-xs text-secondary-text">{t("生成过程按模型实际消耗的 token 扣积分。", "Credits are charged by the tokens the model actually uses.")}</p>
    </form>
  </main>;
}
