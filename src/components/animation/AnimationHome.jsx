"use client";
import dynamic from "next/dynamic";
import {DesignFields} from "./DesignLock";
import { Choice,useDecision } from "./DirectorControls";
import { chooseSpeech, speechReady,rateLabel } from "@/lib/video/speech-selection";
import {uploadImage} from "@/lib/upload-image";
import { sendOnEnter } from "@/lib/video/composer-keys";

import AnimationWorkspace from "./AnimationWorkspace";
import AnimationPreview from "./AnimationPreview";
import { animationStudy } from "./animation-study";
import DirectionPicker from "./DirectionPicker";
import DirectorSound from "./DirectorSound";
import { directBrief, generatedSpeech, soundDefaults } from "@/lib/video/animation-director";
import { animationEstimate,animationStyles, styleBrief } from "@/lib/video/animation-styles";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, ArrowUpRight, AudioLines, FileUp, LoaderCircle, Mic, Palette, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import VideoModes from "@/components/video/VideoModes";
import {useVideoDrafts,useVideoMode} from "@/components/video/VideoDrafts";
import { canvasSize } from "@/lib/domain/studio/animation-templates";
import FrameParameters from "../video/FrameParameters";
import {Inspector,ToolRail} from "./Inspector";
import StudioInspiration from "./StudioInspiration";
import { animationExample } from "@/lib/video/animation-examples";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { api, requestKey } from "@/lib/client-api";
import { animationMessage } from "./messages";

const StudioTemplates=dynamic(()=>import("@/components/discover/FilmGallery").then(m=>m.StudioTemplates));
const field = "w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50";

const Study = memo(function Study({ kind, ratio, seconds, zh, subject, palette, autoSound,obscured }) {
  const demo = animationStudy(kind,ratio,seconds,zh,subject,palette);
  return <AnimationPreview {...demo} obscured={obscured} tracks={autoSound ? demo.tracks : undefined}/>;
});

export default function AnimationHome({ kind, modes, onMode, guest }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [ask,decision]=useDecision(zh);
  const {resume,consume}=useVideoMode();
  const [shelf,showShelf]=useState(()=>resume?.origin==="studio"?resume.template:false);
  useEffect(()=>{if (resume?.origin==="studio") consume("studio");},[consume,resume]);
  const router = useNavigationRouter();
  const request = useRef(null);
  const [mobilePreview, setMobilePreview] = useState(false);
  const editor = useRef(null);
  const auth = useAuth(), drafts = useVideoDrafts();
  const { prompt, ratio, duration: requestedDuration, manualDuration, direction:customDirection = "", autoSound = true, subject:exampleChoice } = drafts.draft(kind);
  const update = patch => drafts.edit(kind, patch);
  const { upload } = drafts.draft("svg");
  const setUpload = upload => drafts.edit("svg", { upload });
  const [account,setAccount]=useState(null);
  const [catalogAttempt,refresh]=useState(0);
  const [backgroundReady,setReady]=useState(false);
  const [models, setModels] = useState(null), [provider, setProvider] = useState("");
  const [library, setLibrary] = useState([]), [processing,setProcessing] = useState(false);
  const { material,design,reference,referenceRole="style",audio = {}, style:preset = "" } = drafts.draft(kind);
  const preferredSound = { ...soundDefaults(prompt, autoSound), ...audio };
  const sound={...preferredSound,voice:chooseSpeech(preferredSound.voice,library,prompt,zh)};
  const setStyle = value => update({ style:value });
  const intent = directBrief(prompt);
  const subject = exampleChoice || (intent.history || ["archive","scroll","atlas"].includes(preset) ? "history" : "sound");
  const demoMusic = kind === "svg" ? autoSound : sound.music === "original";
  const automatic = kind === "html" && !manualDuration;
  const duration = automatic ? intent.seconds : requestedDuration;
  const [autoApprove, setAutoApprove] = useState(false);
  const selected = models?.find(item => item.id === provider) || models?.[0];
  const styles = selected?.styles ?? animationStyles;
  const fallback = animationStyles.find(item => item.id === preset);
  const style = styles.find(item => item.id === preset || styleBrief(item) === customDirection)?.id || "";
  const direction = style ? "" : customDirection || (fallback ? styleBrief(fallback).slice(0,360) : "");
  const voiceUnavailable = kind === "html" && selected && !speechReady(sound.voice,selected,library);
  useEffect(() => {
    if (guest) return;
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setAccount(data.account);setReady(!!data.backgroundReady);setModels(data.models); setLibrary(data.voices || []);
    }).catch(() => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, [guest,catalogAttempt]);
  const [uploading,setUploading]=useState(false);
  async function readMaterial(file) {
    if (!file || uploading) return;
    setError("");setUploading(true);
    try {
      if (file.size>48000 || !/\.(txt|md|srt)$/i.test(file.name)) throw new Error();
      const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()).trim();
      if (!text || text.length>12000 || text.includes("\0")) throw new Error();
      update({material:{text,name:file.name.slice(0,100)}});
    } catch {setError(t("请选择 UTF-8 文本、Markdown 或 SRT，最多 12000 字符和 48 KB。","Use a UTF-8 TXT, Markdown or SRT file up to 12,000 characters and 48 KB."));}
    finally {setUploading(false);}
  }
  async function addReference(file) {
    if (!file || uploading) return;
    if (guest) {auth.open();return;}
    setUploading(true);setError("");
    try {
      const image=await uploadImage(file);
      update({reference:{id:image.assetId,name:file.name.slice(0,120)}});
    } catch {setError(t("参考图上传失败，原有输入已保留。","Upload failed. Your draft is unchanged."));}
    finally {setUploading(false);}
  }
  const [research, setResearch] = useState(false);
  const [background, setBackground] = useState(false);
  const [pauseAt, setPauseAt] = useState("");
  const [panel,setPanel]=useState("");
  const closePanel=useCallback(()=>setPanel(""),[setPanel]);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maxDuration = kind === "html" ? 120 : 60;

  async function create(event) {
    event.preventDefault();
    if (guest) { auth.open(); return; }
    if (submitting.current || busy || uploading || processing || !selected || !prompt.trim()) return;
    if (material && !material.text.trim()) return setError(t("资料内容为空，请补充或移除。","Add content to your notes or remove the empty file."));
    if (reference && !selected.vision) return setError(t("当前导演模型不支持参考图，请更换模型或移除参考图。","Choose a visual director or remove the reference."));
    if (voiceUnavailable) {setPanel("voice");return;}
    if (pauseAt && (!Number.isInteger(Number(pauseAt)) || Number(pauseAt)<1 || Number(pauseAt)>1000000)) {setPanel("settings");return;}
    submitting.current = true; setBusy(true); setError("");
    try {
      const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
      if (kind === "svg" && upload && (upload.size > 100000 || !/\.svg$/i.test(upload.name))) throw new Error("ANIMATION_INVALID_SVG");
      const svg = kind === "svg" && upload ? await upload.text() : undefined;
      if (autoApprove || background || research || reference || material) {
        const count=kind==="svg"?1:Math.max(1,Math.min(12,Math.round(seconds/7)));
        const clips=kind==="html" && generatedSpeech(sound)?count:0;
        const libraryVoice=sound.voice.mode==="library";
        const costs=animationEstimate({animationPricing:selected.pricing,animationMaxOutputTokens:selected.maxOutputTokens},count,libraryVoice?0:clips,!!selected.reviewFrames,selected.maxSteps).map(v=>v+(libraryVoice?clips*sound.voice.cost:0));
        const price=t(`预计制作 ${count} 镜，后续约 ${costs.join("–")} 积分，按实际用量结算，并非上限。`,`Estimated ${count} shots, ${costs.join("–")} credits for production. Billed by actual usage; not a cap.`);
        const details=[`${selected.label} · ${ratio} · ${seconds}s`,price,
          libraryVoice && clips && `${rateLabel(sound.voice,zh)} · ${t("文稿将发送至平台配置的语音服务。","Copy goes to the studio’s voice service.")}`,
          material && t(`把「${material.name}」的 ${material.text.length} 字符作为参考资料发给 ${selected.label}，按输入用量计费。不向联网搜索发送原文件；生成的讲稿可能包含资料内容。`,`Send ${material.text.length} characters of ${material.name} to ${selected.label} as billed context. Search does not receive the original. The script can contain this information.`),
          reference && t(`将参考图的缩略图发送给 ${selected.label} 用于本次视觉设计，不发送给调研和配音服务。`,`Send a reduced image to ${selected.label} for visual direction only, not to search or speech providers.`),
          autoApprove && t("不再等待审稿，自动继续计费。","Continue billing without a script review."),
          research && t("将创作需求交给搜索服务核实。","The search service will receive the brief."),
          background && t("关页后仍会继续制作和计费。","Production and billing continue after leaving.")].filter(Boolean).join("\n");
        if (!await ask(details,t("本次制作授权","Production permissions"),t("开始制作","Start"))) {submitting.current=false;setBusy(false);return;}
      }
      const body = { kind, ratio,design,recommended:kind==="html" && preferredSound.voice.mode==="auto" && sound.voice.mode==="library",material:material?{...material,consent:true}:undefined,reference:reference?{id:reference.id,role:referenceRole,consent:true}:undefined, flexible:automatic, direction: direction.trim() || undefined, sound: kind === "html" ? sound : undefined, autoSound: autoSound && !intent.silent, duration: seconds, prompt: prompt.trim(), model: selected.id, terms: selected.terms, research: Boolean(kind === "html" && selected.webSearch && research), style: kind === "html" ? style : undefined, autoApprove: kind === "html" && autoApprove, background, svg, pauseAt: pauseAt ? Number(pauseAt) : undefined };
      const digest = JSON.stringify(body);
      if (request.current?.digest !== digest) request.current = { digest, key: requestKey() };
      const { sessionId } = await api("/api/animation/agent?action=create", { method: "POST", key: request.current.key, body });
      drafts.clear(kind);
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      if (failure.code==="ANIMATION_BACKGROUND_OFFLINE") {setReady(false);setBackground(false);}
      setError(animationMessage(failure.code || failure.message, zh));
      submitting.current = false; setBusy(false);
    }
  }

  const seconds = Math.max(1, Math.min(maxDuration, Math.round(Number(duration) || 1)));
  const svg = kind === "svg";
  const palette = svg ? null : (selected?.styles ?? animationStyles).find(item => item.id === style);
  const example = animationExample(kind, subject, zh);
  function useExample() {
    update({ prompt: prompt ? `${prompt}\n${example}`.slice(0,4000) : example });
    setMobilePreview(false);closePanel();
    requestAnimationFrame(() => editor.current?.focus());
  }
  const advanced = [!svg && autoApprove && t("自动确认", "Auto-approve"), !svg && research && t("联网", "Research"), background && t("后台计费", "Background billing"), pauseAt && t(`${pauseAt} 积分暂停`, `Pause at ${pauseAt}`)].filter(Boolean);
  const speaker=library.find(o=>o.provider===sound.voice.provider)?.voices.find(v=>v.id===sound.voice.id);
  const label=speaker?.label || (sound.voice.mode==="off"?t("无人声","No speech"):sound.voice.mode==="upload"?t("已上传","Uploaded"):t("默认旁白","Narration"));
  const studyId=`${kind}-${ratio}-${seconds}-${subject}-${palette?.id}-${demoMusic}`;
  const tools=svg?["assets","style","settings"]:["assets","voice","music","effects","captions","style","settings"];
  return <AnimationWorkspace creating tool={panel} canvasId={mobilePreview?studyId:null} {...{zh,kind,mobilePreview,setMobilePreview}} title={t("视频工作台","Video workspace")}>
    {decision}
    {shelf && (guest || account) && <StudioTemplates {...{kind,zh,guest,modes}} initial={typeof shelf==="string"?shelf:null} key={guest?"guest":account} account={guest?null:account} close={()=>showShelf(false)} applyStyle={value=>{
      update({style:"",direction:value});showShelf(false);setMobilePreview(false);closePanel();
    }}/>}
    <ToolRail zh={zh} tools={tools} active={panel} choose={setPanel} locked={busy}/>
    <Inspector zh={zh} active={panel} close={closePanel}>
      <div hidden={panel!=="assets"} className="vs-fields">
        <p>{t("上传参考图或文字资料，作为这次创作的依据。","Add a reference image or notes for this film.")}</p>
        <div className="an-upload">
          <label><FileUp size={14}/>{uploading?t("上传中…","Uploading…"):t("参考图","Reference image")}<input type="file" className="sr-only" disabled={busy || uploading} accept="image/jpeg,image/png,image/webp" onChange={e=>{addReference(e.target.files?.[0]);e.target.value="";}}/></label>
          {reference && <><span className="an-ref-thumb" role="img" aria-label={reference.name} style={{backgroundImage:`url(/api/assets/${encodeURIComponent(reference.id)}?preview=320)`}}/>
            <Choice zh={zh} disabled={busy} value={referenceRole} aria-label={t("参考方式","Reference use")} onChange={e=>update({referenceRole:e.target.value})}>
              <option value="style">{t("只参考风格","Style only")}</option><option value="subject">{t("保持主体特征","Keep subject")}</option>
            </Choice><button type="button" disabled={busy} aria-label={t("移除参考图","Remove reference")} onClick={()=>update({reference:null})}><X size={14}/></button></>}
        </div>
        <div className="an-upload">
          <label><FileUp size={14}/>{t("参考资料","Source notes")}<input className="sr-only" type="file" disabled={busy || uploading} accept=".txt,.md,.srt" onChange={e=>{readMaterial(e.target.files?.[0]);e.target.value="";}}/></label>
          {material && <><details><summary>{material.name} · {material.text.length}</summary><textarea aria-label={t("资料内容","Source text")} rows={4} maxLength={12000} value={material.text} onChange={e=>update({material:{...material,text:e.target.value}})}/></details><button type="button" aria-label={t("移除资料","Remove source")} onClick={()=>update({material:null})}><X size={14}/></button></>}
        </div>
        {svg && <div className="an-upload">
          <label><FileUp size={14}/><span>{upload?.name || t("导入 SVG · 最大 100 KB", "Import SVG · max 100 KB")}</span>
            <input type="file" className="sr-only" accept=".svg,image/svg+xml" disabled={busy} onChange={event => { setUpload(event.target.files?.[0] || null); event.target.value = ""; }} />
          </label>
          {upload && <button type="button" aria-label={t("移除文件", "Remove file")} disabled={busy} onClick={() => setUpload(null)}><X size={14}/></button>}
        </div>}
      </div>
      <div hidden={panel!=="style"} className="vs-fields">
        {svg?<>
          <label>{t("矢量风格", "Vector style")}<input className={field} maxLength={360} value={direction} onChange={e=>update({style:"",direction:e.target.value})}/></label>
          <h2>{t("从一个想法开始", "Start from an idea")}</h2>
          <div className="an-suggestions">{[["描边 Logo","Draw a logo"],["加载动画","Loading loop"],["文字动效","Kinetic type"],["线条描绘","Line tracing"],["手绘风","Sketch"],["流程图","Flowchart"],["数据可视化","Data story"],["地图路线","Route map"],["火柴人","Stick figure"],["产品演示","Product demo"],["科普图解","Illustration"]].map(([cn,en]) => <button key={cn} type="button" disabled={busy} onClick={() => { update({ prompt: `${t(cn,en)} · ${prompt}`.slice(0,4000) }); closePanel();setMobilePreview(false);requestAnimationFrame(()=>editor.current?.focus()); }}>{t(cn,en)}<ArrowUpRight size={13}/></button>)}</div>
        </>:<>
          <div className="flex items-center justify-between gap-2"><h2>{t("视觉风格", "Visual style")}</h2><button type="button" className="text-xs text-primary" disabled={busy || processing} onClick={()=>showShelf(true)}>{t("从动态模板选择 →","Browse films →")}</button></div>
          <DirectionPicker expanded disabled={busy} zh={zh} styles={styles} value={style} onChange={setStyle} direction={direction} setDirection={value => update({ direction: value })} history={intent.history} />
        </>}
      </div>
      {!svg && <div hidden={!["voice","music","effects","captions"].includes(panel)} className="vs-fields">
        {panel==="voice" && voiceUnavailable && <p role="alert">{t("暂无匹配的可用旁白。可重新选择、上传 MP3，或明确选择无人声。文稿已保留。","Choose a voice, upload an MP3 or select No speech. Your draft is safe.")}</p>}
        {panel==="voice" && guest && <button type="button" onClick={()=>auth.open()}>{t("登录后可试听已审核的音色 →","Sign in to preview voices →")}</button>}
          <DirectorSound panel={panel || "closed"} prompt={prompt} duration={seconds} extend={duration=>update({duration,manualDuration:true})} automatic={preferredSound.voice.mode==="auto"} intent={intent} model={selected} {...{ zh,library,sound,guest }} disabled={busy} onBusy={setProcessing} patch={patch => update({ audio:{ ...audio, ...patch } })}/>
        {panel==="voice" && !guest && <button type="button" className="text-primary" disabled={busy || processing} onClick={()=>refresh(n=>n+1)}>{t("刷新音色和价格","Refresh voices & prices")}</button>}
      </div>}
      <div hidden={panel!=="settings"} className="vs-fields">
            <details><summary>{t("视觉约束","Visual constraints")} {design?.color}</summary><DesignFields value={design} patch={design=>update({design})} zh={zh} disabled={busy}/></details>
        {!svg && <>
          <div className="an-direct-mode" role="group" aria-label={t("导演模式","Director mode")}>
            <button type="button" disabled={busy} aria-pressed={!autoApprove} onClick={() => {
              setAutoApprove(false);
            }}>{t("先审脚本","Review script")}</button>
            <button type="button" disabled={busy} aria-pressed={autoApprove} onClick={() => setAutoApprove(true)}>{t("本次全自动 · 持续计费","Auto · keep billing")}</button>
          </div>
          {selected?.webSearch && <label className="an-research"><input type="checkbox" disabled={busy} checked={research} onChange={event => setResearch(event.target.checked)}/>{t("联网核实资料 · 将需求交给搜索服务，按 token 计费", "Research online · share brief with search, token billed")}</label>}
        </>}
            <h2>{t("模型与计费", "Model and pricing")}</h2>
      {selected && <div className="space-y-2">
        <Choice zh={zh} aria-label={t("动画模型", "Animation model")} value={selected.id} className={field} disabled={busy} onChange={event => { setProvider(event.target.value); setResearch(false); }}>
          {models.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Choice>
        <p className="text-xs text-secondary-text">{t("每百万 token 积分 · 输入 / 缓存 / 输出", "Credits per million tokens · input / cached / output")} {selected.pricing.inputTokensPer1M} / {selected.pricing.cachedInputTokensPer1M} / {selected.pricing.outputTokensPer1M} · {t("最低余额", "Minimum balance")} {selected.minBalance} · {t("每版最多", "Per version: up to")} {selected.maxSteps} {t("步", "steps")} · {t("自查最多", "Review up to")} {selected.reviewFrames} {t("帧", "frames")}</p>
      </div>}
      <label className="block space-y-1 text-xs text-secondary-text"><span>{t("本版累计使用多少积分后暂停（可选）", "Pause after spending this many credits (optional)")}</span>
        <input type="number" className={field} min="1" max="1000000" value={pauseAt} onChange={event => setPauseAt(event.target.value)} placeholder={t("不设置", "No threshold")} />
        {pauseAt && (!Number.isInteger(Number(pauseAt)) || Number(pauseAt)<1 || Number(pauseAt)>1000000) && <span role="alert">{t("请输入 1 到 1000000 之间的整数。","Enter a whole number from 1 to 1000000.")}</span>}
        <span>{t("每步结算后检查，最后一步可能超过阈值。", "Checked after each step. The last step can exceed the threshold.")}</span>
      </label>
      <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" disabled={!backgroundReady && !background} checked={background} onChange={event => setBackground(event.target.checked)} />{backgroundReady?t("允许关页后继续生成并计费，直到等待确认、暂停或完成。","Continue generating and billing after leaving until approval, pause or completion."):t("后台制作暂不可用，请保持页面打开。","Background worker unavailable. Keep this page open.")}</label>
      </div>
    </Inspector>
    <section className="vs-start" hidden={mobilePreview}>
      <div className="vs-brief">
        <h1>{t("想做一部怎样的","What will your next ")}<em>{svg?t("动画","animation"):t("视频","film")}</em>{t("？"," be?")}</h1>
        <VideoModes {...{ mode: kind, modes, zh }} disabled={busy || processing} onMode={next => { closePanel();setError(""); setBackground(false); setAutoApprove(false); setResearch(false); onMode(next); }} />
        <form className="an-composer" onSubmit={create}>
        <textarea aria-label={t("创作需求", "What to make")} ref={editor} onKeyDown={sendOnEnter} rows={4} maxLength={4000} required={!guest} value={prompt} disabled={busy} onChange={event => update({ prompt: event.target.value })} placeholder={svg ? t("描述图形、运动方式和循环节奏…", "Describe the artwork, motion and loop…") : t("想做什么动画？输入一个想法，或粘贴完整脚本…", "Describe the animation or paste your script…")} />
          <div className="vs-pills">
            <button type="button" aria-label={t("素材","Media")} onClick={()=>setPanel("assets")}><FileUp size={15}/>{[material,reference,svg && upload].filter(Boolean).length || ""}</button>
            <FrameParameters {...{zh,ratio,seconds,automatic,svg}} disabled={busy} edit={update}/>
            {!svg && <button type="button" onClick={()=>setPanel("voice")}><Mic size={15}/>{label}</button>}
          {svg && <label><AudioLines size={14}/><Choice zh={zh} aria-label={t("声音设计", "Sound design")} disabled={busy} value={autoSound ? "auto" : "off"} onChange={event => update({ autoSound: event.target.value === "auto" })}>
            <option value="auto">{t("自动配乐", "AI score")}</option><option value="off">{t("仅画面", "Silent")}</option>
          </Choice></label>}
            <button type="button" onClick={()=>setPanel("style")}><Palette size={15}/>{palette?t(palette.zh,palette.en):direction?t("自定义","Custom"):t("风格","Style")}</button>
            <button type="button" onClick={()=>setPanel("settings")}><SlidersHorizontal size={15}/>{selected?.label || t("高级","Settings")}</button>
            <span className="an-submit">
          <button disabled={processing || uploading || busy || (!guest && (!selected || !prompt.trim()))} type="submit">{busy ? <LoaderCircle size={15} className="animate-spin"/> : <ArrowUp size={16}/>}{guest ? t("登录后创作", "Sign in to create") : t("开始创作", "Create")}</button>
            </span>
          </div>
        </form>
        <div className="vs-meta">
          {!svg && <button type="button" onClick={()=>setPanel("settings")}>{autoApprove?t("自动制作 · 持续计费","Auto · keep billing"):t("先审脚本","Review first")} · {sound.voice.mode==="library"?rateLabel(sound.voice,zh):t("按实际用量扣积分","Usage billing")}</button>}
          <button type="button" onClick={()=>setMobilePreview(true)}>{t("查看示例时间轴","Example timeline")} ↗</button>
          <button type="button" onClick={useExample}>{t("试试示例","Use example")}</button>
        </div>
        {voiceUnavailable && <button type="button" className="text-primary" onClick={()=>setPanel("voice")}>{t("请设置旁白，或选择无人声 →","Choose narration or No speech →")}</button>}
        {advanced.length > 0 && <p className="text-xs text-primary">{advanced.join(" · ")}</p>}
        {!guest && (voiceUnavailable || error || models?.length===0) && <button className="text-xs text-primary" type="button" disabled={busy || processing} onClick={()=>{setError("");refresh(n=>n+1);}}>{t("刷新导演、音色和价格","Refresh directors, voices & prices")}</button>}
        {models?.length === 0 && <p role="alert">{animationMessage("ANIMATION_NOT_CONFIGURED", zh)}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <StudioInspiration key={kind} {...{zh,kind}} open={showShelf} disabled={busy || processing || (!guest && !account)}/>
    </section>
    {mobilePreview && <section className="an-output">
      <button type="button" className="vs-back" onClick={()=>setMobilePreview(false)}>← {t("返回创作","Back to brief")}</button>
      <div className="an-toolbar"><button type="button" disabled={busy || processing} onClick={()=>showShelf(true)}>{t("模板库","Templates")}</button><strong>{palette ? t("示例配色", "Palette preview") : t("示例预览", "Example preview")}</strong>
        {!svg && <Choice zh={zh} className="an-study" aria-label={t("选择示例", "Example")} disabled={busy} value={subject} onChange={event => update({ subject: event.target.value })}>
          <option value="history">{t("秦汉更替 · 水墨长卷", "Qin to Han · Ink scroll")}</option>
          <option value="sound">{t("主动降噪", "Noise cancellation")}</option>
          <option value="orbit">{t("卫星轨道", "Satellite orbit")}</option>
        </Choice>}
        <span className="an-wide">{ratio} · {canvasSize(ratio).join(" × ")}</span>
        <button type="button" className="an-end" onClick={useExample} disabled={busy}>{t("做同款", "Use prompt")}<ArrowUpRight size={14}/></button>
      </div>
      <Study key={studyId} {...{ kind, ratio, seconds, zh, subject, palette }} autoSound={demoMusic} obscured={shelf}/>
    </section>}
  </AnimationWorkspace>;
}
