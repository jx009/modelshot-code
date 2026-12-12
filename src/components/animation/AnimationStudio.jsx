"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, Download, LoaderCircle, Ellipsis, CodeXml, Layers, X, Clapperboard } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import AnimationWorkspace, { Flyout } from "./AnimationWorkspace";
import { downloadBlob, recordingType } from "@/lib/video/export";
import { registerNavigationGuard } from "@/lib/navigation-guard";
import { api } from "@/lib/client-api";
import { standaloneDocument } from "@/lib/domain/studio/animation-templates";
import { prepareAnimation, sceneRequest } from "@/lib/video/animation-media";
import AnimationMixer, { AnimationSource } from "./AnimationMixer";
import AnimationPreview from "./AnimationPreview";
import DirectionPicker from "./DirectionPicker";
import DirectorBoard, { groupProduction, productionPhase, ProductionLog } from "./DirectorBoard";
import DirectorSound from "./DirectorSound";
import { directBrief, generatedSpeech, narrationFits, soundDefaults, subtitleFile } from "@/lib/video/animation-director";
import { animationEstimate } from "@/lib/video/animation-styles";
import { animationMessage } from "./messages";

const TOOL_LABELS = {
  write_score: ["编排声音", "Score"],
  library_voice: ["定制配音", "Library voice"],
  native_voice: ["原生旁白", "Native voiceover"],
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

function ScriptApproval({ question, channel, send, sending, zh, narration, intent }) {
  const [catalog,setCatalog] = useState(null), [processing,setProcessing] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [sound,setSound] = useState(() => question.sound || { ...soundDefaults(""), voice:{ mode:question.voiceSteps ? "auto" : "off" }, captions:question.plan.captions || "outline" });
  const model = catalog?.models.find(item => item.id === channel);
  useEffect(() => {
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1",{ signal:controller.signal }).then(setCatalog).catch(() => { if (!controller.signal.aborted) setCatalog({ models:[] }); });
    return () => controller.abort();
  },[attempt]);
  const [style, setStyle] = useState(""), [direction, setDirection] = useState("");
  const chosen = question.styles?.find(item => item.id === style);
  const clips = generatedSpeech(sound) ? narration.filter(line => line.trim()).length : 0;
  const library = sound.voice.mode === "library";
  const tooLong = generatedSpeech(sound) ? narration.findIndex((line,i) => !narrationFits(line,question.plan.scenes[i].duration)) : -1;
  const incomplete = generatedSpeech(sound) && (!clips || (intent.lesson && clips !== narration.length));
  const estimate = model && animationEstimate({ animationPricing:model.pricing, animationMaxOutputTokens:model.maxOutputTokens }, narration.length,
    library ? 0 : clips, model.reviewFrames > 0, question.remaining ?? model.maxSteps).map(cost => cost + (library ? clips * sound.voice.cost : 0));
  const range = estimate && [...new Set(estimate)].join("–");
  const label = zh ? "确认脚本，开始制作" : "Approve script and produce";
  const text = direction.trim() ? `${label} · ${direction.trim()}` : chosen ? `${label} · ${zh ? chosen.zh : chosen.en}` : label;
  return <div className="space-y-2">
    <DirectionPicker approval zh={zh} styles={question.styles || []} value={style} onChange={setStyle} direction={direction} setDirection={setDirection} disabled={sending} history={intent.history}/>
    <DirectorSound {...{ zh,sound,model,intent }} clipCount={clips} library={catalog?.voices} disabled={sending} plan={question.plan} patch={changes => setSound(prev => ({ ...prev,...changes }))} onBusy={setProcessing}/>
    {catalog && !model && <button type="button" className="text-xs text-primary" onClick={() => setAttempt(value => value+1)}>{zh ? "模型设置不可用，点击重新加载" : "Model unavailable. Reload settings"}</button>}
    {incomplete && <p role="alert" className="text-xs text-primary">{zh ? "请在分镜板补齐解说词，或选择无人声。" : "Complete narration on the board or select No speech."}</p>}
    {tooLong >= 0 && <p role="alert" className="text-xs text-primary">{zh ? `第 ${tooLong+1} 镜解说词太长，请精简。` : `Shorten the narration in shot ${tooLong+1}.`}</p>}
    {range && <p className="an-estimate">{zh ? `后续制作约 ${range} 积分，按实际用量结算，非上限。` : `Est. ${range} more credits, billed by usage. Not a cap.`}
      {!!clips && (zh ? " 先录第一段，成功后直接用于成片。" : " The first line is recorded first and reused in the film.")}</p>}
    <button type="button" disabled={sending || processing || incomplete || tooLong >= 0 || (generatedSpeech(sound) && !model?.nativeVoice)} className="an-primary-action" onClick={() => send(text, { approve:true, sound, narration, direction:direction.trim() || undefined, style:chosen?.id })}>{label}</button>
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
  const [scriptEdits,setScriptEdits] = useState(null);
  const [view, setView] = useState(null);
  const player = useRef(null);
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
  const messages = useRef(null);
  const [collapsed, setCollapsed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [mixIndex, setMixIndex] = useState(0);
  const [mixTarget, setMixTarget] = useState(null);
  const session = snapshot?.session, run = snapshot?.run, fileId = snapshot?.fileId;
  const runId = run?.id, paused = run?.status === "paused", completed = run?.status === "completed";
  const pendingCost = run?.usage?.pendingCost || 0;
  const file = loaded?.id === fileId ? loaded : null;
  const dirty = mixState?.id === fileId && mixState?.dirty;
  const mediaBusy = mixState?.id === fileId && mixState?.busy;
  useEffect(() => {
    if (!dirty && !mediaBusy && !recording) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    const unregister = registerNavigationGuard({
      prepare() {
        const prompt = recording ? (zh ? "离开将中止录制，确定离开？" : "Stop recording and leave?")
          : (zh ? "素材尚未保存，确定离开？" : "Discard unsaved media edits and leave?");
        if (mediaBusy || !window.confirm(prompt)) throw new Error("NAVIGATION_CANCELLED");
      },
    });
    return () => { unregister(); window.removeEventListener("beforeunload", warn); };
  }, [dirty, mediaBusy, recording, zh]);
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
      .then(next => { if (controller.signal.aborted) return; setFile({ ...next, runId }); setFileError(null); })
      .catch(failure => { if (!controller.signal.aborted) setFileError({ id: fileId, code: failure.code }); });
    return () => controller.abort();
  }, [fileId, sessionId, runId, completed, reload, width, height, duration]);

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

  useEffect(() => { const node = messages.current; if (node) node.scrollTop = node.scrollHeight; }, [messageCount, mobilePreview]);

  async function command(action, args = {}) {
    if (sending || !run) return;
    if (["message", "narrate"].includes(action) && (mediaBusy || dirty && !window.confirm(t("将放弃未保存的素材编辑，继续吗？", "Discard unsaved media edits and continue?")))) return;
    setSending(true);
    try {
      if (action === "narrate") {
        const { models } = await api("/api/animation/agent?catalog=1");
        const model = models.find(item => item.id === run.channel);
        if (!model?.nativeVoice) throw Object.assign(new Error(), { status: 503, code: "ANIMATION_NOT_CONFIGURED" });
        const rates = [model.pricing.inputTokensPer1M, model.pricing.cachedInputTokensPer1M, model.pricing.outputTokensPer1M].join(" / ");
        if (!window.confirm(t(`由 ${model.label} 补录 ${missing} 段人声，保留原版和现有配音。每段调用一次，每百万 token 输入 / 缓存 / 输出 ${rates} 积分。确认继续？`, `Record ${missing} missing clips with ${model.label} in a new version? One call per clip; ${rates} credits per million input / cached / output tokens.`))) return;
        args = { terms: model.terms };
      }
      if (["resume", "cancel", "settle"].includes(action)) args = { ...args, revision: run.revision };
      if (action === "resume" && (!args.skipVoice || run.usage.voiceLead) && run.errorCode === "ANIMATION_TERMS_CHANGED") {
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
      if (["mix", "narrate"].includes(action)) setTab("preview");
      if (action === "message") { setInput(""); setEditIndex(null); setBackground(false); setTab("preview"); }
    } catch (failure) {
      if (action !== "pause" && transient(failure)) setHold({ code: failure.code, wait: true });
      else setHold({ code: failure.code || "REQUEST_FAILED", wait: false });
    } finally { setSending(false); }
  }
  function send(text, args) {
    if (recording || !text.trim() || running || paused) return;
    // A missing preview must not turn a scoped instruction into a project-wide edit.
    const request = !args && run?.status !== "waiting_input"
      ? sceneRequest(text, completed && file?.mode === "scenes" ? file.scenes : null, editIndex)
      : { text: text.trim() };
    if (!request) return setHold({ code: "ANIMATION_SCENE_REFERENCE" });
    return command("message", { ...request, background, ...args });
  }

  function editScene(index, repair = false) {
    setCollapsed(false); setMobilePreview(false); setEditIndex(index);
    if (repair) setInput(t("调整字号、换行和留白，确保画面内文字完整可见。", "Fix type size, wrapping and margins to keep all text inside the frame."));
    requestAnimationFrame(() => editor.current?.focus());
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

  if (loadError) return <main className="mx-auto max-w-prose px-4 py-10 space-y-3" role="alert"><p className="text-sm text-primary-text">{animationMessage(loadError, zh)}</p><Link href="/video" className="text-sm text-primary">{t("返回视频工作台", "Back to video workspace")}</Link></main>;
  if (!session) return <main className="mx-auto max-w-prose px-4 py-10"><p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p></main>;

  const last = session.messages.at(-1);
  const options = run?.status === "waiting_input" && last?.kind === "question" ? last.options || [] : [];
  const plan = session.messages.findLast(message => message.plan?.scenes)?.plan;
  const pendingScript = run?.status === "waiting_input" && last?.kind === "script";
  const boardFile = pendingScript ? null : file || (loaded?.runId === runId ? loaded : null);
  const narration = pendingScript && scriptEdits?.id === last.id ? scriptEdits.lines : plan?.scenes.map(item => item.narration || "") || [];
  const scenes = boardFile?.scenes?.length ? boardFile.scenes : plan?.scenes.map((item,i) => ({ ...item,narration:narration[i] })) || [];
  const editCopy = pendingScript && !sending ? (i,value) => setScriptEdits({ id:last.id,lines:narration.map((line,j) => i === j ? value : line) }) : null;
  const missing = file?.speechAsset ? 0 : file?.scenes?.filter(scene => scene.narration && !scene.voiceId).length || 0;
  const board = pendingScript || !file?.preview || (session.kind === "svg" && running && !run.steps) || (session.kind === "html" && scenes.length > 0 && (view?.id === runId ? view.board : !completed));
  const recordType = file?.content && !file.mediaError && recordingType(Boolean(file.tracks?.length));
  const status = !run ? "" : running ? (hold?.wait ? t("等待上一步完成…", "Waiting for the previous step…") : productionPhase(run, scenes, session, zh))
    : paused ? (run.errorCode ? animationMessage(run.errorCode, zh) : run.busy ? t("当前步骤结束后暂停", "Pausing after this step") : t("已暂停", "Paused"))
    : run.status === "waiting_input" ? t("等待你的回复", "Waiting for your reply")
    : run.status === "completed" ? t("已完成", "Completed") : animationMessage(run.errorCode, zh);


  const canMix = completed && file?.mode === "scenes";
  const openMixer = (index, lane) => {
    if (!canMix || recording) return;
    if (index && !mediaBusy) setMixIndex(index - 1);
    setMixTarget(lane ? { lane } : null);
    setMixOpen(file.id); setTab("mix");
  };
  return <AnimationWorkspace {...{ zh, mobilePreview, setMobilePreview }} kind={session.kind} title={session.name} version={run?.version} collapsed={collapsed} setCollapsed={setCollapsed} locked={recording}>
    <section className="an-chat">
      <h1 className="an-heading">{t("创作对话", "Creative chat")}<small>{session.kind.toUpperCase()} · {session.ratio} · {duration}s</small></h1>
      <div className="an-messages" ref={messages} aria-live="polite">
        {groupProduction(session.messages).map(message => message.events ? <ProductionLog key={message.id} events={message.events} zh={zh} labels={TOOL_LABELS} status={status} active={message.events.at(-1) === last && !completed}/> : <article key={message.id} data-user={message.role === "user"}>
          {message.scene && <p className="mb-1 text-xs text-secondary-text">{t(`第 ${message.scene} 镜`, `Scene ${message.scene}`)}{message.imageFrom && t(` · 使用第 ${message.imageFrom} 镜配图`, ` · Image from scene ${message.imageFrom}`)}</p>}
          {message.text && !message.plan && <p className="whitespace-pre-wrap break-words">{message.text}</p>}
          {message.sources && (message.sources.length ? <ul className="mt-2 text-xs text-primary">{message.sources.map(source => <li key={source.url}><a target="_blank" rel="noopener noreferrer" className="break-words underline" href={source.url}>{source.title}</a></li>)}</ul> : <p className="text-xs text-secondary-text">{t("没有可核对的来源，未采用本次调研内容。", "Research discarded: no verifiable sources returned.")}</p>)}
          {message.plan && <div className="an-script-note"><strong><Clapperboard size={15}/>{message.plan.title || t("分镜脚本", "Storyboard")}</strong>
            <p>{message.plan.scenes.length} {t("镜", "shots")} · {message.plan.scenes.reduce((n,s) => n+s.duration,0)}s · {message.plan.captions === "off" || !message.plan.scenes.some(s => s.narration) ? t("无字幕", "No captions") : t("同步字幕", "Captions")}</p>
            <details><summary>{t("内容提纲", "Outline")}</summary>{message.plan.scenes.map((scene,i) => <p key={i}>{i+1}. {scene.title} · {scene.duration}s</p>)}</details>
            {message.plan === plan && <button type="button" disabled={recording} onClick={() => { setView({ id:runId, board:true }); setTab("preview"); setMobilePreview(true); }}>{t("查看分镜板 ↗", "View storyboard ↗")}</button>}
          </div>}
          {message.estimate && !(pendingScript && message === last) && <p className="mt-2 text-xs text-secondary-text">{t(`后续制作约 ${[...new Set(message.estimate)].join("–")} 积分，按实际用量结算，非上限。`, `Est. ${[...new Set(message.estimate)].join("–")} more credits. Not a cap.`)} {message.autoApproved && t("已自动确认", "Auto-approved")}</p>}
          {message.voiceSteps > 0 && !message.sound && <p className="mt-1 text-xs text-secondary-text">{t(`含当前模型朗读 ${message.voiceSteps} 段解说，每段单独按 token 计费。`, `Includes ${message.voiceSteps} token-billed narration calls on this model.`)}</p>}
          {message.threshold && <p className="mt-2 text-xs text-secondary-text">{t(`本版已达到 ${message.threshold} 积分暂停线，继续后不再自动暂停。`, `Reached ${message.threshold} credits. Resuming clears the threshold.`)}</p>}
          {message.problem && <details><summary>{t("查看检查详情", "Check details")}</summary>{message.problem}</details>}
        </article>)}
        {run?.status === "waiting_input" && last?.kind === "script" && <ScriptApproval key={last.id} question={last} intent={directBrief(session.messages[0]?.text)} channel={run.channel} narration={narration} send={send} sending={sending} zh={zh} />}
        {canMix && missing > 0 && <div className="an-script-note">
          <p>{t(`有 ${missing} 段解说词尚未配音`, `${missing} narration clips missing`)}</p>
          <button type="button" disabled={sending || recording || mediaBusy} onClick={() => command("narrate")}>{t("用当前模型补录人声 →", "Record missing narration →")}</button>
        </div>}
        {options.length > 0 && <div className="flex flex-wrap gap-2">{options.map(option => <button key={option} type="button" disabled={sending} onClick={() => send(option)} className="rounded-[10px] border border-divider px-3 py-1.5 text-xs text-primary-text hover:border-primary/50">{option}</button>)}</div>}
      </div>
      <footer className="an-footer space-y-2">
        <div className="an-billing space-y-2">
        <p className="flex items-center justify-between gap-2 text-xs text-secondary-text"><span className="flex items-center gap-1.5">{running && <LoaderCircle size={12} className="animate-spin" />}{status}</span>{run && <span>{t(`本版已用 ${run.usage.credits} 积分`, `${run.usage.credits} credits this version`)}</span>}</p>
        {run && <AnimationStatement key={run.id} sessionId={sessionId} run={run} zh={zh} />}
        {run?.usage.background && running && <p className="text-xs text-secondary-text">{t("已允许后台续跑，离开后仍可能产生费用。", "Background processing enabled. Usage may accrue after leaving.")}</p>}
        {(paused || run?.status === "waiting_input") && !run.busy && <button type="button" className="text-xs text-secondary-text underline" disabled={sending} onClick={() => { if (window.confirm(pendingCost ? t("放弃尚未结算的结果并结束本轮？", "Discard the unsettled result and end this run?") : t("结束本轮生成并保留已完成的步骤？", "End this run and keep completed steps?"))) command("cancel"); }}>{t("结束本轮", "End run")}</button>}
        {paused && !pendingCost && !run.busy && run.usage.voicePending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipVoice: true })}>{run.usage.voiceLead ? t("跳过人声，继续制作画面并计费", "Skip speech and resume billed visuals") : t("保留已有声音，跳过剩余旁白并完成", "Keep existing audio and finish without remaining narration")}</button>}
        {paused && !pendingCost && !run.busy && run.usage.researchPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipResearch: true })}>{t("跳过联网调研，继续制作", "Skip research and continue")}</button>}
        {paused && !pendingCost && !run.busy && run.usage.reviewPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipReview: true })}>{t("跳过自查，继续生成并计费", "Skip visual review and resume billing")}</button>}
        {!running && !paused && run?.status !== "waiting_input" && <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" checked={background} onChange={e => setBackground(e.target.checked)} />{t("允许下一版关页后继续生成并计费", "Allow background generation and billing for the next version")}</label>}
        {paused && pendingCost > 0 && <div className="space-y-2 rounded-lg bg-primary-muted p-3 text-xs text-primary-text">
          <p>{t("模型已返回，结果暂存。充值后按原价结算本步，不会再次调用模型或自动开始下一步。", "The result is on hold. Top up and settle at the original rate, without repeating the request or starting the next step.")}</p>
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-primary-btn-text" disabled={sending} onClick={() => command("settle")}>{t(`结算并取回结果 · ${pendingCost} 积分`, `Release result · ${pendingCost} credits`)}</button>
        </div>}
        {(running || paused && !pendingCost) && <div className="flex items-center justify-between gap-3 text-xs text-secondary-text">
          <span>{run.usage.pauseAt > 0 ? t(`达到 ${run.usage.pauseAt} 积分后暂停`, `Pause at ${run.usage.pauseAt} credits`) : t("已发出的调用仍会结算", "In-flight calls are billed")}</span>
          <button type="button" disabled={sending || (paused && (run.busy || run.errorCode === "ANIMATION_VOICE_LIMIT"))} className="rounded-lg border border-divider px-3 py-1 text-primary disabled:opacity-40" onClick={() => command(paused ? "resume" : "pause")}>{paused ? t("继续生成", "Resume") : t("暂停", "Pause")}</button>
        </div>}
        {hold && !hold.wait && <p role="alert" className="flex items-center justify-between gap-2 rounded-[10px] border border-divider px-3 py-2 text-xs text-primary-text"><span>{animationMessage(hold.code, zh)}</span>{running && <button type="button" className="shrink-0 text-primary" onClick={() => { setRetries(0); setHold(null); }}>{t("重试", "Retry")}</button>}</p>}
        </div>
        <form className="an-composer" onSubmit={event => { event.preventDefault(); void send(input); }}>
        {editIndex && <button type="button" className="rounded-full bg-primary-muted px-3 py-1 text-xs text-primary" onClick={() => setEditIndex(null)}>{t(`仅修改第 ${editIndex} 镜`, `Scene ${editIndex} only`)} ×</button>}
        {editIndex && file?.scenes?.some(scene => scene.imageId) && <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-text">
          <span>{t("复用已保存配图", "Reuse a saved image")}</span>
          {file.scenes.filter(scene => scene.imageId).map(scene => <button type="button" disabled={sending} key={scene.index} title={scene.title} className="text-primary" onClick={() => {
            const tag = zh ? `@素材${scene.index}` : `@image${scene.index}`;
            setInput(value => `${tag} ${value.replace(/^@(?:素材|image)\d+\s*/i, "")}`.slice(0, 2000));
            editor.current?.focus();
          }}>{zh ? `@素材${scene.index}` : `@image${scene.index}`}</button>)}
        </div>}
          <div className="an-reply">
          <textarea ref={editor} rows={2} maxLength={2000} value={input} disabled={recording || running || paused || sending} onChange={event => setInput(event.target.value)} aria-label={t("修改要求", "Your request")} placeholder={running ? t("Agent 正在工作…", "The agent is working…") : run?.status === "waiting_input" ? t("回复 Agent 的问题…", "Answer the agent…") : completed && file?.mode === "scenes" ? t("输入修改要求，或 @分镜2 只修改一镜…", "Describe changes or use @scene2 for a single scene…") : t("继续说说想怎么改…", "Describe the changes you want…")} className="min-w-0 flex-1 resize-none rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50" />
          <button type="submit" disabled={recording || running || paused || sending || !input.trim()} aria-label={t("发送", "Send")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{sending ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUp size={16} />}</button>
          </div>
        </form>
      </footer>
    </section>
    <section className="an-output">
      <div className="an-toolbar">
        {scenes.length ? <>
          <button type="button" disabled={recording} aria-pressed={board} onClick={() => { setView({ id:runId, board:true }); setTab("preview"); }}>{t("分镜", "Board")}</button>
          <button type="button" disabled={pendingScript || !file?.preview || recording} aria-pressed={!board} onClick={() => { setView({ id:runId, board:false }); setTab("preview"); }}>{t("预览", "Play")}</button>
        </> : <strong>{t("预览", "Preview")}</strong>}<span className="an-wide">{width} × {height}</span>
        <div className="an-end" />
        {canMix && <button type="button" disabled={recording} aria-pressed={tab === "mix"} onClick={() => tab === "mix" ? setTab("preview") : openMixer(editIndex)}><Layers size={15}/>{t("素材与声音", "Media")}{dirty && " •"}</button>}
        {file?.sources && <button type="button" disabled={recording} aria-label={t("代码", "Code")} aria-pressed={tab === "code"} onClick={() => setTab(tab === "code" ? "preview" : "code")}><CodeXml size={16}/><span className="an-wide">{t("代码", "Code")}</span></button>}
        {(completed || snapshot.shared?.length > 0 || snapshot.versions?.some(v => v !== run?.version)) && <Flyout label={t("更多", "More")} icon={<Ellipsis size={16}/>}>
        {snapshot.versions?.some(v => v !== run?.version) && <select aria-label={t("恢复版本", "Restore version")} value="" disabled={recording || running || paused || sending || run?.status === "waiting_input"} className="ml-auto rounded-lg border border-divider bg-bg-card p-2 text-xs" onChange={event => {
          const version = Number(event.target.value);
          if (version && window.confirm(t(`以第 ${version} 版新建一个副本？当前版本将保留。`, `Restore v${version} as a new copy? Your current version will be preserved.`))) send(t(`恢复第 ${version} 版`, `Restored v${version}`), { restore: version });
        }}><option value="">{t("恢复版本", "Restore version")}</option>{snapshot.versions.filter(v => v !== run?.version).map(v => <option key={v} value={v}>V{v}</option>)}</select>}
      {snapshot.shared?.length > 0 && <div className="flex flex-wrap gap-2 text-xs text-primary">{snapshot.shared.map(item => <button type="button" key={item.runId} disabled={sending} onClick={() => command("feedback", { runId: item.runId, share: false })}>{t(`取消分享 V${item.version}`, `Revoke V${item.version}`)}</button>)}</div>}
      {completed && file && <div className="flex flex-wrap items-center gap-3 text-xs text-secondary-text">
        <button type="button" disabled={sending} aria-pressed={Boolean(run.usage.favorite)} onClick={() => command("feedback", { favorite: !run.usage.favorite })} className="aria-pressed:text-primary">{run.usage.favorite ? t("★ 已收藏", "★ Saved") : t("☆ 收藏", "☆ Save")}</button>
        <span>{t("本版评分", "Rate version")} {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={`px-1 text-base ${run.usage.rating >= n ? "text-primary" : "opacity-50"}`} aria-label={`${n}/5`} disabled={sending} onClick={() => command("feedback", { rating: n })}>★</button>)}</span>
        {file.mode !== "legacy" && !file.mediaError && <button type="button" className="text-primary" disabled={sending} onClick={() => {
          if (window.confirm(t("持有链接的任何人都可以查看并保存本版画面和音轨。链接 7 天后过期，重新分享会使之前的链接失效。", "Anyone with the link can view and save this version including audio for 7 days. Creating a new link revokes the previous link."))) command("feedback", { share: true });
        }}>{t("分享此版", "Share version")}</button>}
        {sharedLink?.runId === runId && <input className="w-full rounded-lg border border-divider px-2 py-1" readOnly aria-label={t("分享链接", "Share link")} value={sharedLink.url} onFocus={event => event.target.select()} />}
      </div>}
        </Flyout>}
        {completed && file && <Flyout primary label={rendering ? t("导出中", "Exporting") : t("导出", "Export")} icon={<Download size={14}/>}>
        {snapshot.serverExport && completed && file && file.mode !== "legacy" && <button type="button" onClick={renderVideo} className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-xs text-primary-btn-text">{rendering ? t("取消导出", "Cancel export") : t("导出 MP4", "Export MP4")}</button>}
        {recordType ? <>
          <button type="button" data-dismiss disabled={recording || rendering} onClick={() => {
            if (board || tab !== "preview") { setView({ id:runId, board:false }); setTab("preview"); return; }
            player.current?.record();
          }}>{board || tab !== "preview" ? t("切到预览后录制", "Switch to preview to record") : t("本机录制", "Record locally")} {recordType.includes("mp4") ? "MP4" : "WebM"}</button>
          <p>{t("本机录制需共享当前标签页，保留工程音轨。", "Local recording requires sharing this tab. Project audio is included.")}</p>
        </> : !snapshot.serverExport && <p>{t("未启用云端 MP4，当前浏览器无法录制此预览。", "Cloud MP4 unavailable. This preview cannot be recorded here.")}</p>}
        {session.kind === "svg" && completed && file?.preview && <button type="button" className="rounded-lg border border-divider px-3 py-2 text-xs text-primary-text" onClick={() => downloadBlob(new Blob([standaloneDocument(file.preview, width, height, file.tracks)], { type: "text/html;charset=utf-8" }), `${session.name}.html`)}>{t("下载 HTML", "Download HTML")}</button>}
        {file.scenes?.some(scene => scene.narration) && <>
          <button type="button" onClick={() => downloadBlob(new Blob([subtitleFile(file.scenes,width)], { type:"application/x-subrip;charset=utf-8" }), `${session.name}.srt`)}>{t("下载字幕 SRT", "Download SRT")}</button>
          <button type="button" onClick={() => downloadBlob(new Blob([file.scenes.map(scene => scene.narration).filter(Boolean).join("\n\n")], { type:"text/plain;charset=utf-8" }), `${session.name}.txt`)}>{t("下载逐字稿 TXT", "Download transcript")}</button>
        </>}
        <button type="button" onClick={download} disabled={!completed || !file?.content} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-divider px-3 text-xs text-primary-text disabled:opacity-40"><Download size={14} />{session.kind === "html" ? t("下载 HTML", "Download HTML") : t("下载 SVG（无声）", "Download SVG (silent)")}</button>
        </Flyout>}
      </div>
      {dirty && tab !== "mix" && <button className="text-xs text-primary" disabled={recording} onClick={() => setTab("mix")}>{t("素材修改尚未保存，预览和导出仍使用上一版。返回编辑", "Unsaved media edits are not in preview or exports. Return to editor")}</button>}
      {file?.mediaError && <p role="alert" className="text-xs text-secondary-text">{animationMessage(file.mediaError, zh)} <button className="text-primary" onClick={() => setReload(value => value+1)}>{t("重试", "Retry")}</button></p>}
      <div className="an-desk" onKeyDown={e => { if (e.key === "Escape") setTab("preview"); }}>
      {fileError?.id === fileId && fileId ? <p role="alert" className="m-auto text-sm text-secondary-text">{animationMessage(fileError.code, zh)} <button className="text-primary" type="button" onClick={() => setReload(value => value + 1)}>{t("重试", "Retry")}</button></p>
        : !board ? <AnimationPreview ref={player} key={file.id} initialTime={view?.fileId === file.id ? view.time : 0} onRecording={setRecording} obscured={tab !== "preview"} onMix={canMix ? openMixer : null} selectedScene={editIndex} onSelectScene={completed && !sending ? index => { setEditIndex(index); if (index && !mediaBusy) setMixIndex(index - 1); } : null} tracks={file.tracks} sources={file.sources} pictures={file.pictures} captions={file.captions} preview={file.preview} width={session.width} height={session.height} duration={session.duration} zh={zh} scenes={file.scenes} svg={session.kind === "svg"} exportName={completed && file.content ? session.name : null} onEdit={completed && !sending ? editScene : null} />
        : <DirectorBoard {...{ session, plan, scenes, status, running, zh, editCopy, run }} file={boardFile} onJump={file?.preview && !pendingScript ? time => {
            setView({ id:runId, board:false, fileId:file.id, time }); setTab("preview");
          } : null}/>}
        {canMix && mixOpen === file.id && <aside className="an-drawer" hidden={tab !== "mix"}>
          <header>{t("素材与声音", "Media & audio")}<button aria-label={t("关闭", "Close")} onClick={() => setTab("preview")}><X size={16}/></button></header>
        <AnimationMixer targetLane={mixTarget} index={Math.min(mixIndex, file.scenes.length - 1)} setIndex={setMixIndex} key={file.id} sessionId={sessionId} runId={runId} usage={run.usage} file={file} zh={zh} save={mix => command("mix", mix)} disabled={sending} onState={setMixState} active={tab === "mix"} />
        </aside>}
        {file?.sources && tab === "code" && <aside className="an-drawer an-source">
          <header>{t("工程源码", "Source")}<button aria-label={t("关闭", "Close")} onClick={() => setTab("preview")}><X size={16}/></button></header>
          <AnimationSource key={file.id} sources={file.sources} zh={zh} />
        </aside>}
      </div>
    </section>
  </AnimationWorkspace>;
}
