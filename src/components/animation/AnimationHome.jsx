"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { LoaderCircle, WandSparkles } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { api } from "@/lib/client-api";
import { animationMessage } from "./messages";

const RATIOS = ["16:9", "9:16", "1:1", "4:3"];
const KINDS = [
  { id: "html", title: ["HTML 视频", "HTML video"], note: ["GSAP 时间轴动画，适合图文、数据与产品演示", "GSAP timeline animation for explainers, data and product demos"] },
  { id: "svg", title: ["SVG 动画", "SVG animation"], note: ["矢量原生动画，可直接下载 .svg 使用", "Native vector animation you can download as .svg"] },
];
const field = "w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50";

export default function AnimationHome() {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const router = useNavigationRouter();
  const [kind, setKind] = useState("html");
  const [ratio, setRatio] = useState("16:9");
  const [duration, setDuration] = useState(8);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maxDuration = kind === "html" ? 120 : 60;

  async function create(event) {
    event.preventDefault();
    if (busy || !prompt.trim()) return;
    setBusy(true); setError("");
    try {
      const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
      const { sessionId } = await api("/api/animation/agent?action=create", { method: "POST", body: { kind, ratio, duration: seconds, prompt: prompt.trim() } });
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      setError(animationMessage(failure.code, zh));
      setBusy(false);
    }
  }

  return <main className="mx-auto w-full max-w-3xl px-4 py-10 space-y-6">
    <header className="flex items-end justify-between gap-4 flex-wrap">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-primary-text">{t("AI 动画", "AI animation")}</h1>
        <p className="text-sm text-secondary-text">{t("描述你想要的画面，由 Agent 生成可播放、可继续修改的 HTML 视频或 SVG 动画。", "Describe the scene and the agent builds an HTML video or SVG animation you can play and keep refining.")}</p>
      </div>
      <Link href="/animation/sessions" className="text-sm text-primary">{t("我的动画", "My animations")}</Link>
    </header>

    <form onSubmit={create} className="rounded-[16px] border border-divider bg-bg-card p-5 space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label={t("动画类型", "Animation type")}>
        {KINDS.map(option => <button key={option.id} type="button" role="radio" aria-checked={kind === option.id} onClick={() => setKind(option.id)} className={`rounded-[12px] border p-4 text-left ${kind === option.id ? "border-primary bg-primary-muted" : "border-divider"}`}>
          <span className="block text-sm font-medium text-primary-text">{t(...option.title)}</span>
          <span className="mt-1 block text-xs text-secondary-text">{t(...option.note)}</span>
        </button>)}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-xs text-secondary-text"><span>{t("画幅比例", "Aspect ratio")}</span>
          <select className={field} value={ratio} onChange={event => setRatio(event.target.value)}>{RATIOS.map(value => <option key={value} value={value}>{value}</option>)}</select>
        </label>
        <label className="block space-y-1 text-xs text-secondary-text"><span>{t(`时长（1–${maxDuration} 秒）`, `Duration (1–${maxDuration}s)`)}</span>
          <input className={field} type="number" min="1" max={maxDuration} step="1" value={duration} onChange={event => setDuration(event.target.value)} />
        </label>
      </div>

      <label className="block space-y-1 text-xs text-secondary-text"><span>{t("创作需求", "What to make")}</span>
        <textarea className={`${field} resize-y`} rows={6} maxLength={4000} required value={prompt} onChange={event => setPrompt(event.target.value)} placeholder={t("例如：新品发布倒计时，深色背景，数字从 3 跳到 1 后出现品牌名", "e.g. a product-launch countdown on a dark background, 3 to 1, then the brand name")} />
      </label>

      {error && <p role="alert" className="text-sm text-primary-text rounded-[10px] border border-divider px-3 py-2">{error}</p>}

      <button type="submit" disabled={busy || !prompt.trim()} className="h-10 px-5 rounded-[10px] bg-primary text-primary-btn-text text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50">
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <WandSparkles size={14} />}{t("开始创作", "Create")}
      </button>
      <p className="text-xs text-secondary-text">{t("生成过程按模型实际消耗的 token 扣积分。", "Credits are charged by the tokens the model actually uses.")}</p>
    </form>
  </main>;
}
