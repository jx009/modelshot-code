"use client";

import AnimationWorkspace, { Flyout } from "./AnimationWorkspace";
import AnimationPreview from "./AnimationPreview";
import { animationStudy } from "./animation-study";
import AnimationStyles from "./AnimationStyles";
import { animationStyles } from "@/lib/video/animation-styles";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, ArrowUpRight, AudioLines, FileUp, LoaderCircle, Monitor, SlidersHorizontal, Timer, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import VideoModes from "@/components/video/VideoModes";
import { useVideoDrafts } from "@/components/video/VideoDrafts";
import { ANIMATION_RATIOS } from "@/lib/video/entry-modes";
import { animationExample } from "@/lib/video/animation-examples";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { api, requestKey } from "@/lib/client-api";
import { animationMessage } from "./messages";

const field = "w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50";

export default function AnimationHome({ kind, modes, onMode, guest }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const router = useNavigationRouter();
  const request = useRef(null);
  const [mobilePreview, setMobilePreview] = useState(false);
  const editor = useRef(null);
  const [preference, setPreference] = useState(null);
  const auth = useAuth(), drafts = useVideoDrafts();
  const { prompt, ratio, duration, autoSound = true, subject = "sound" } = drafts.draft(kind);
  const update = patch => drafts.edit(kind, patch);
  const { upload } = drafts.draft("svg");
  const setUpload = upload => drafts.edit("svg", { upload });
  const [models, setModels] = useState(null), [provider, setProvider] = useState("");
  const [narrate, setNarrate] = useState(true);
  const [style, setStyle] = useState(""), [autoApprove, setAutoApprove] = useState(false);
  const selected = models?.find(item => item.id === provider) || models?.[0];
  const canNarrate = Boolean(kind === "html" && autoSound && selected?.nativeVoice);
  useEffect(() => {
    if (guest) return;
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setModels(data.models);
      const key = `animation-auto-approve:${data.account}`;
      setPreference(key);
      try { setAutoApprove(localStorage.getItem(key) === "1"); } catch { /* Restricted storage. */ }
    }).catch(() => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, [guest]);
  const [research, setResearch] = useState(false);
  const [background, setBackground] = useState(false);
  const [pauseAt, setPauseAt] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maxDuration = kind === "html" ? 120 : 60;

  async function create(event) {
    event.preventDefault();
    if (guest) { auth.open(); return; }
    if (busy || !selected || !prompt.trim()) return;
    setBusy(true); setError("");
    try {
      const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
      if (kind === "svg" && upload && (upload.size > 100000 || !/\.svg$/i.test(upload.name))) throw new Error("ANIMATION_INVALID_SVG");
      const svg = kind === "svg" && upload ? await upload.text() : undefined;
      const body = { kind, ratio, autoSound, nativeVoice: canNarrate && narrate, duration: seconds, prompt: prompt.trim(), model: selected.id, terms: selected.terms, research: Boolean(kind === "html" && selected.webSearch && research), style: kind === "html" ? style : undefined, autoApprove: kind === "html" && autoApprove, background, svg, pauseAt: pauseAt ? Number(pauseAt) : undefined };
      const digest = JSON.stringify(body);
      if (request.current?.digest !== digest) request.current = { digest, key: requestKey() };
      const { sessionId } = await api("/api/animation/agent?action=create", { method: "POST", key: request.current.key, body });
      drafts.clear(kind);
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      setError(animationMessage(failure.code || failure.message, zh));
      setBusy(false);
    }
  }

  const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
  const svg = kind === "svg";
  const palette = svg ? null : (selected?.styles ?? animationStyles).find(item => item.id === style);
  const demo = useMemo(() => animationStudy(kind, ratio, seconds, zh, subject, palette), [kind, ratio, seconds, zh, subject, palette]);
  const example = animationExample(kind, subject, zh);
  function useExample() {
    update({ prompt: prompt ? `${prompt}\n${example}`.slice(0,4000) : example });
    setCollapsed(false); setMobilePreview(false);
    requestAnimationFrame(() => editor.current?.focus());
  }
  const advanced = [!svg && autoApprove && t("自动确认", "Auto-approve"), !svg && research && t("联网", "Research"), background && t("后台计费", "Background billing"), pauseAt && t(`${pauseAt} 积分暂停`, `Pause at ${pauseAt}`)].filter(Boolean);
  return <AnimationWorkspace {...{ zh, kind, mobilePreview, setMobilePreview, collapsed, setCollapsed }} title={t("视频工作台", "Video workspace")}>
    <section className="an-chat">
      <h1 className="an-heading">{t("创作对话", "Creative chat")}</h1>
      <div className="an-intro">
        <VideoModes {...{ mode: kind, modes, zh }} disabled={busy} onMode={next => { setError(""); onMode(next); }} />
        <p>{svg ? t("从描述或已有 SVG 开始。HTML 和视频可带声音，SVG 源文件保持无声。", "Start with a prompt or an SVG. HTML and video can include sound; raw SVG stays silent.") : autoApprove ? t("自动确认已开启，脚本完成后会继续逐镜制作。", "Auto-approval is on. Scenes will follow the script automatically.") : t("先确认脚本，再逐镜制作。可在「素材与声音」中另加人声或替换配乐。", "Review the script before production. Add voiceover or change music later in Media.")}</p>
        {!svg ? <>
          <h2>{t("视觉风格", "Visual style")}</h2>
          <AnimationStyles disabled={busy} zh={zh} styles={selected?.styles} value={style} onChange={setStyle} />
        </> : <>
          <h2>{t("从一个想法开始", "Start from an idea")}</h2>
          <div className="an-suggestions">{[["描边 Logo","Draw a logo"],["加载动画","Loading loop"],["文字动效","Kinetic type"],["线条描绘","Line tracing"],["手绘风","Sketch"],["流程图","Flowchart"],["数据可视化","Data story"],["地图路线","Route map"],["火柴人","Stick figure"],["产品演示","Product demo"],["科普图解","Illustration"]].map(([cn,en]) => <button key={cn} type="button" disabled={busy} onClick={() => { update({ prompt: `${t(cn,en)} · ${prompt}`.slice(0,4000) }); editor.current?.focus(); }}>{t(cn,en)}<ArrowUpRight size={13}/></button>)}</div>
        </>}
        <button className="an-example" type="button" onClick={useExample} disabled={busy}>{t("使用示例提示词", "Use example prompt")}<ArrowUpRight size={14}/></button>
      </div>
      <form onSubmit={create} onInvalid={event => { const menu = event.target.closest("details"); if (menu) menu.open = true; }} className="an-composer">
        {svg && <div className="an-upload">
          <label><FileUp size={14}/><span>{upload?.name || t("导入 SVG · 最大 100 KB", "Import SVG · max 100 KB")}</span>
            <input type="file" className="sr-only" accept=".svg,image/svg+xml" disabled={busy} onChange={event => { setUpload(event.target.files?.[0] || null); event.target.value = ""; }} />
          </label>
          {upload && <button type="button" aria-label={t("移除文件", "Remove file")} disabled={busy} onClick={() => setUpload(null)}><X size={14}/></button>}
        </div>}
        <textarea aria-label={t("创作需求", "What to make")} ref={editor} rows={4} maxLength={4000} required={!guest} value={prompt} disabled={busy} onChange={event => update({ prompt: event.target.value })} placeholder={svg ? t("描述图形、运动方式和循环节奏…", "Describe the artwork, motion and loop…") : t("想做什么动画？输入一个想法，或粘贴完整脚本…", "Describe the animation or paste your script…")} />
        <div className="an-fields">
          <label><Monitor size={14}/><select aria-label={t("画幅比例", "Aspect ratio")} disabled={busy} value={ratio} onChange={event => update({ ratio: event.target.value })}>{ANIMATION_RATIOS.map(value => <option key={value}>{value}</option>)}</select></label>
          <label><Timer size={14}/><input aria-label={t(`时长（1–${maxDuration} 秒）`, `Duration (1–${maxDuration}s)`)} type="number" min="1" max={maxDuration} required disabled={busy} value={duration} onChange={event => update({ duration: event.target.value })} />s</label>
          <label title={t("模型随画面编排配乐和音效", "Compose music and effects with the visuals.")}>
            <AudioLines size={14}/><select aria-label={t("声音设计", "Sound design")} disabled={busy} value={autoSound ? "auto" : "off"} onChange={event => update({ autoSound: event.target.value === "auto" })}>
              <option value="auto">{t("自动配乐", "AI score")}</option><option value="off">{t("仅画面", "Silent")}</option>
            </select>
          </label>
          <Flyout label={t("生成设置", "Settings")} icon={<SlidersHorizontal size={14}/>} up>
            <h2>{t("模型与计费", "Model and pricing")}</h2>
      {selected && <div className="space-y-2">
        <select aria-label={t("动画模型", "Animation model")} value={selected.id} className={field} disabled={busy} onChange={event => { setProvider(event.target.value); setResearch(false); setStyle(""); }}>
          {models.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <p className="text-xs text-secondary-text">{t("每百万 token 积分 · 输入 / 缓存 / 输出", "Credits per million tokens · input / cached / output")} {selected.pricing.inputTokensPer1M} / {selected.pricing.cachedInputTokensPer1M} / {selected.pricing.outputTokensPer1M} · {t("最低余额", "Minimum balance")} {selected.minBalance} · {t("每版最多", "Per version: up to")} {selected.maxSteps} {t("步", "steps")} · {t("自查最多", "Review up to")} {selected.reviewFrames} {t("帧", "frames")}</p>
      </div>}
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
          </Flyout>
        </div>
        {canNarrate && <label className="mt-2 flex items-start gap-2 text-xs text-secondary-text"><input type="checkbox" className="mt-0.5" disabled={busy} checked={narrate} onChange={event => setNarrate(event.target.checked)} />
          {t("自动旁白与字幕 · 每段旁白由当前模型额外生成一次，按 token 计费。", "Auto voiceover & captions · one additional token-billed call to this model per narrated shot.")}
        </label>}
        {advanced.length > 0 && <p className="text-xs text-primary">{advanced.join(" · ")}</p>}
        {models?.length === 0 && <p role="alert">{animationMessage("ANIMATION_NOT_CONFIGURED", zh)}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="an-submit"><span title={selected?.label}>{t("按实际 token 扣积分", "Billed per token")}</span>
          <button disabled={busy || (!guest && (!selected || !prompt.trim()))} type="submit">{busy ? <LoaderCircle size={15} className="animate-spin"/> : <ArrowUp size={16}/>}{guest ? t("登录后创作", "Sign in to create") : t("开始创作", "Create")}</button>
        </div>
      </form>
    </section>
    <section className="an-output">
      <div className="an-toolbar"><strong>{palette ? t("示例配色", "Palette preview") : t("示例预览", "Example preview")}</strong>
        {!svg && <select className="an-study" aria-label={t("选择示例", "Example")} disabled={busy} value={subject} onChange={event => update({ subject: event.target.value })}>
          <option value="sound">{t("主动降噪", "Noise cancellation")}</option>
          <option value="orbit">{t("卫星轨道", "Satellite orbit")}</option>
        </select>}
        <span className="an-wide">{ratio} · {demo.width} × {demo.height}</span>
        <button type="button" className="an-end" onClick={useExample} disabled={busy}>{t("做同款", "Use prompt")}<ArrowUpRight size={14}/></button>
      </div>
      <AnimationPreview key={`${kind}-${ratio}-${seconds}-${subject}-${palette?.id}-${autoSound}`} {...demo} tracks={autoSound ? demo.tracks : undefined} />
    </section>
  </AnimationWorkspace>;
}
