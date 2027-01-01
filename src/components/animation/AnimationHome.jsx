"use client";
import {ArtSettings} from "@/components/video/IllustrationStyles";
import {artName,densities} from "@/lib/video/illustrations";
import {styleName} from "@/lib/video/style-catalog";
import {DesignFields} from "./DesignLock";
import { confirmProduction, DesignEntry, DirectorRates, PauseLimit } from "./StudioSettings";
import { Choice,useDecision } from "./DirectorControls";
import { rateLabel } from "@/lib/video/speech-selection";
import {uploadImage} from "@/lib/upload-image";
import { sendOnEnter } from "@/lib/video/composer-keys";

import AnimationWorkspace from "./AnimationWorkspace";
import VideoProjectManager, { useVideoProjects } from "@/components/video/VideoProjectManager";
import AnimationPreview from "./AnimationPreview";
import { animationStudy } from "./animation-study";
import {StylePreview} from "./AnimationStyles";
import DirectionPicker from "./DirectionPicker";
import DirectorSound from "./DirectorSound";
import { narrationCapacity } from "@/lib/video/animation-director";
import { MIXED_INPUT_LIMIT } from "@/lib/video/manuscript";
import { pasteLongManuscript, animationBrief, animationDraftError, animationQuote, readAnimationSvg, screensDraft, serverProduction, startAnimation } from "@/components/video/animation-creation";
import { withoutManuscript } from "@/lib/video/writing-brief";
import { useScreens } from "@/components/video/useScreens";
import ScreenTray from "@/components/video/ScreenTray";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, ArrowUpRight, FileUp, LoaderCircle, Mic, Palette, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {importManuscript,importError,manuscriptTypes} from "@/lib/video/manuscript-import";
import ManuscriptInput from "@/components/video/ManuscriptInput";
import VideoModes from "@/components/video/VideoModes";
import {useVideoDrafts} from "@/components/video/VideoDrafts";
import VideoTemplates, {focusComposer, TemplateDialog} from "@/components/video/VideoTemplates";
import { canvasSize } from "@/lib/domain/studio/animation-templates";
import FrameParameters, { SoundParameter } from "../video/FrameParameters";
import { MAX_FILM_SECONDS, MAX_SVG_SECONDS } from "@/lib/video/shot-plan";
import {Inspector,ToolRail} from "./Inspector";
import { animationExample } from "@/lib/video/animation-examples";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { api } from "@/lib/client-api";
import { animationMessage } from "./messages";

const field = "w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50";

const Study = memo(function Study({ kind, ratio, seconds, zh, subject, palette, autoSound,obscured,scoreStyle }) {
  const demo = animationStudy(kind,ratio,Math.min(seconds,MAX_SVG_SECONDS),zh,subject,palette,scoreStyle);
  return <AnimationPreview {...demo} obscured={obscured} tracks={autoSound ? demo.tracks : undefined}/>;
});

export default function AnimationHome({ kind, modes, onMode, guest }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [ask,decision]=useDecision(zh);
  const [shelf,showShelf]=useState(false);
  const composer=useRef(null);
  const router = useNavigationRouter();
  const projects = useVideoProjects();
  const request = useRef(null);
  const [mobilePreview, setMobilePreview] = useState(false);
  const [previewStyle, setPreviewStyle] = useState(false);
  const editor = useRef(null);
  const auth = useAuth(), drafts = useVideoDrafts();
  const typed = drafts.draft(kind);
  const draft = kind === "svg" ? typed : screensDraft(typed, zh);
  const { ratio, autoSound = true, subject:exampleChoice } = draft;
  const update = patch => { setError(""); drafts.edit(kind, patch); };
  const { upload } = drafts.draft("svg");
  const setUpload = upload => drafts.edit("svg", { upload });
  const [account,setAccount]=useState(null);
  const [catalogAttempt,refresh]=useState(0);
  const [worker,setWorker]=useState(null);
  const [models, setModels] = useState(null), [provider, setProvider] = useState("");
  const [library, setLibrary] = useState([]), [processing,setProcessing] = useState(false);
  const { material,design,reference,referenceRole="style",audio = {}, style:preset = "" } = draft;
  const [storyChoice,setStoryChoice]=useState(null);
  const [allowAuto, setAutoApprove] = useState(false);
  const selected = models?.find(item => item.id === provider) || models?.[0];
  const brief = animationBrief(kind, draft, selected, library, zh, storyChoice);
  const { preferredSound, sound, intent, automatic, seconds, storyPass, styles, style, direction, voiceUnavailable } = brief;
  const {manuscript,prompt}=brief;
  const [busy, setBusy] = useState(false);
  const screens = useScreens({ account, active: kind !== "svg" && !busy });
  const shots = kind === "svg" ? 0 : screens.ready.length;
  const draftError = animationDraftError(brief, zh) || (kind !== "svg" && screens.failed.length ? t("有截图没传上去，请在截图上点「重试」，或移除后再开始。", "Some screenshots failed to upload. Retry or remove them first.") : "");
  const autoApprove=!manuscript && !draft.illustration && allowAuto;
  const setStyle = value => update({ style:value });
  const subject = exampleChoice || (intent.history || ["archive","scroll","atlas"].includes(preset) ? "history" : "sound");
  const demoMusic = kind === "svg" ? autoSound : sound.music === "original";
  useEffect(() => {
    if (guest) return;
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setAccount(data.account);setWorker({backgroundEnabled:data.backgroundEnabled,backgroundReady:data.backgroundReady});setModels(data.models); setLibrary(data.voices || []);
    }).catch(() => { if (!controller.signal.aborted) setModels([]); });
    return () => controller.abort();
  }, [guest,catalogAttempt]);
  const [uploading,setUploading]=useState(false);
  async function readMaterial(file) {
    if (!file || uploading) return;
    setError("");setUploading(true);
    try {
      const text=await importManuscript(file,{reference:true});
      update({material:{text,name:file.name.slice(0,100)}});
    } catch (error) {setError(importError(error,zh));}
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
  const [allowResearch, setResearch] = useState(false);
  const research=!manuscript && allowResearch;
  const [preferServer, setBackground] = useState(true);
  const background=serverProduction(worker,preferServer);
  const [pauseAt, setPauseAt] = useState("");
  const [panel,setPanel]=useState("");
  const closePanel=useCallback(()=>setPanel(""),[setPanel]);
  const submitting = useRef(false);
  const [error, setError] = useState("");

  async function create(event) {
    event.preventDefault();
    if (guest) { auth.open(); return; }
    if (submitting.current || busy || uploading || processing || !selected || !prompt.trim()) return;
    if (draftError) {
      if (!manuscript || !manuscript.text) setError(draftError);
      return;
    }
    if (voiceUnavailable) {setPanel("voice");return;}
    if (pauseAt && (!Number.isInteger(Number(pauseAt)) || Number(pauseAt)<1 || Number(pauseAt)>1000000)) {setPanel("settings");return;}
    submitting.current = true; setBusy(true); setError("");
    try {
      const svg = kind === "svg" ? await readAnimationSvg(upload) : undefined;
      const { count, clips, libraryVoice, recheck, costs } = animationQuote(brief);
      const longScript=kind==="html" && count*350>selected.maxOutputTokens;
      let permission = { background: false };
      if (kind==="html" || storyPass || longScript || autoApprove || background || research || reference || material) {
        const price=t(`暂按 ${count} 镜估算，约 ${costs.join("–")} 积分。分镜可调整，按实际用量结算。`,`Estimate based on ${count} shots, ${costs.join("–")} credits. Final shot count and usage may vary.`);
        const flexible=automatic && intent.requested==null && sound.voice.mode!=="upload";
        const details=[flexible?`${ratio} · ${t(`按内容和录音确定时长，当前渲染容量为 ${MAX_FILM_SECONDS} 秒。`,`Timing follows the story and voice. Render capacity is ${MAX_FILM_SECONDS}s.`)}`:`${ratio} · ${seconds}s`,
          draft.illustration && t("插画按实际生成张数另计。先审稿并确认生图积分上限，再开始绘制。","Images are billed separately. Review the script and confirm the image cap before drawing."),
          brief.writing && (manuscript?.mode==="exact"?t("按原文匹配演示画面，确认后再设计分镜。","Match the demo to your exact words before storyboarding.")
            :t("AI 通读输入、写稿和审稿，再设计分镜。长稿可分批处理，按实际用量计费。","AI reads, writes and reviews before storyboarding. Long scripts may be billed in batches.")),
          !storyPass && longScript && t("长稿可能分批编写，每次调用按用量计费。","Long scripts may take several metered calls."),
          clips>narrationCapacity(sound) && t(`当前混音可容纳 ${narrationCapacity(sound)} 段独立配音。可在一镜中连续演示多个动作，或上传整段旁白。`,`This mix can hold ${narrationCapacity(sound)} voice clips. Group actions within shots or use a single uploaded narration.`),
          libraryVoice && clips && `${rateLabel(sound.voice,zh)} · ${t("文稿将发送至平台配置的语音服务。","Copy goes to the studio’s voice service.")}`,
          manuscript && t(`把原稿的 ${manuscript.text.length} 个字符发送给 ${selected.label}，按用量计费。先审稿，确认后再录音和制作。`,`Send ${manuscript.text.length} manuscript characters to ${selected.label}. Usage charges apply. Review before recording and production.`),
          material && t(`把「${material.name}」的 ${material.text.length} 字符作为参考资料发给 ${selected.label}，按输入用量计费。不向联网搜索发送原文件；生成的讲稿可能包含资料内容。`,`Send ${material.text.length} characters of ${material.name} to ${selected.label} as billed context. Search does not receive the original. The script can contain this information.`),
          !!shots && t(`把 ${shots} 张操作画面（截图和从录屏里挑出的画面）按能看清文字的清晰度发送给 ${selected.label}，用来还原界面和安排操作演示，按输入用量计费。录屏本身不上传；画面不发送给调研和配音服务。`,`Send ${shots} picture${shots>1?"s":""} (screenshots and pictures taken from recordings) at a readable resolution to ${selected.label} to rebuild the screens and stage each step. Recordings themselves are never uploaded. Not sent to search or speech providers.`),
          reference && t(`将参考图的缩略图发送给 ${selected.label} 用于本次视觉设计，不发送给调研和配音服务。`,`Send a reduced image to ${selected.label} for visual direction only, not to search or speech providers.`),
          autoApprove && t("仅创意可自动制作并持续计费。识别到原稿时会等待你审稿。","Topics can continue billing automatically. Source-based drafts wait for review."),
          background && !worker.backgroundReady && t("后台正在重连，关页后将等待服务恢复。","Queued work will resume when the worker reconnects."),
          recheck && t("估价包含关键帧检查和修复后的一次复查，按实际调用计费。","Frame review and one follow-up after repairs are included in the estimate. Only actual calls are billed."),
          research && t("仅对单独的创意联网调研，识别到原稿会跳过搜索。","Research topics only. Skip search for source material."),
          pauseAt && t(`本版达到 ${pauseAt} 积分后暂停。`,`Pause this version at ${pauseAt} credits.`)];
        permission = await confirmProduction(ask, { zh, model:selected, price, notes:details,
          title:t("本次制作授权","Production permissions"), accept:t("立即生成","Generate now"),
          ready:background, background });
        if (!permission) {submitting.current=false;setBusy(false);return;}
      }
      const sessionId = await startAnimation(brief, request, account, {
        svg, research, autoApprove, background: permission.background, pauseAt, shareSources: true,
      });
      drafts.clear(kind);
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      if (failure.code==="ANIMATION_BACKGROUND_OFFLINE") {setWorker(null);setBackground(false);}
      setError(animationMessage(failure.code || failure.message, zh));
      submitting.current = false; setBusy(false);
    }
  }

  const svg = kind === "svg";
  const templateLocked=busy || processing || uploading || (!guest && !account);
  function returnToBrief() {
    setError("");showShelf(false);setMobilePreview(false);closePanel();
  }
  const selectedTemplate = styles.find(item => item.id === style);
  const art = !svg && draft.illustration;
  const density = art && densities.find(([id]) => id === art.density);
  const palette = svg || art ? null : selectedTemplate;
  const example = animationExample(kind, art ? "illustration" : subject, zh);
  function useExample() {
    const value=draft.prompt ? `${draft.prompt}\n${example}` : example;
    if (value.length>(kind==="svg" || manuscript?4000:MIXED_INPUT_LIMIT)) return setError(t("加入示例后会超出长度限制，原输入已保留。","The example would exceed the limit. Input preserved."));
    update({prompt:value,...(manuscript?{scriptNotes:value}:{})});
    setMobilePreview(false);closePanel();
    requestAnimationFrame(() => editor.current?.focus());
  }
  const advanced = [!svg && autoApprove && t("自动确认", "Auto-approve"), !svg && research && t("联网", "Research"), background && t("后台计费", "Background billing"), pauseAt && t(`${pauseAt} 积分暂停`, `Pause at ${pauseAt}`)].filter(Boolean);
  const speaker=library.find(o=>o.provider===sound.voice.provider)?.voices.find(v=>v.id===sound.voice.id);
  const label=speaker?.label || (sound.voice.mode==="off"?t("无人声","No speech"):sound.voice.mode==="upload"?t("已上传","Uploaded"):t("默认旁白","Narration"));
  const studyId=`${kind}-${ratio}-${seconds}-${subject}-${palette?.id}-${demoMusic}-${sound.scoreStyle || ""}`;
  const tools=svg?["assets","style","settings"]:["assets","voice","music","effects","captions","style","settings"];
  return <AnimationWorkspace creating illustrated={!!art} tool={panel} canvasId={mobilePreview?studyId:null} {...{zh,kind,mobilePreview,setMobilePreview}} title={t("视频工作台","Video workspace")}
    onProjects={guest ? () => auth.open() : projects.show} projectsOpen={projects.open} projectsDisabled={busy || processing || uploading}>
    {projects.open && <VideoProjectManager {...{ projects, router, account, zh }} />}
    {decision}
    {shelf && <TemplateDialog {...{kind,zh,styles}} value={style || (direction?"custom":"")}
      disabled={templateLocked} onClose={()=>showShelf(false)} onChange={style=>{
      update({style,direction:""});returnToBrief();focusComposer(composer);
    }}/>}
    <ToolRail zh={zh} tools={tools} active={panel} choose={setPanel} locked={busy}/>
    <Inspector zh={zh} active={panel} close={closePanel}>
      <div hidden={panel!=="assets"} className="vs-fields">
        <p>{t("上传参考图或文字资料，作为这次创作的依据。参考图只用来参考画面风格；要在视频里演示软件操作，请用输入框下的「操作演示」。","Add a reference image or notes for this film. A reference image only guides the look. To demonstrate a product, use Demonstrate under the prompt.")}</p>
        <div className="an-upload">
          <label><FileUp size={14}/>{uploading?t("上传中…","Uploading…"):t("参考图","Reference image")}<input type="file" className="sr-only" disabled={busy || uploading} accept="image/jpeg,image/png,image/webp" onChange={e=>{addReference(e.target.files?.[0]);e.target.value="";}}/></label>
          {reference && <><span className="an-ref-thumb" role="img" aria-label={reference.name} style={{backgroundImage:`url(/api/assets/${encodeURIComponent(reference.id)}?preview=320)`}}/>
            <Choice zh={zh} disabled={busy} value={referenceRole} aria-label={t("参考方式","Reference use")} onChange={e=>update({referenceRole:e.target.value})}>
              <option value="style">{t("只参考风格","Style only")}</option><option value="subject">{t("保持主体特征","Keep subject")}</option>
            </Choice><button type="button" disabled={busy} aria-label={t("移除参考图","Remove reference")} onClick={()=>update({reference:null})}><X size={14}/></button></>}
        </div>
        <div className="an-upload">
          <label><FileUp size={14}/>{t("参考资料","Source notes")}<input className="sr-only" type="file" disabled={busy || uploading} accept={manuscriptTypes} onChange={e=>{readMaterial(e.target.files?.[0]);e.target.value="";}}/></label>
          {!material && <small>{t("支持 TXT、Markdown、文字版 PDF、DOCX、ODT、SRT、VTT","TXT, Markdown, text PDFs, DOCX, ODT, SRT and VTT")}</small>}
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
          <div className="flex items-center justify-between gap-2"><h2>{t("矢量风格","Vector style")}</h2><button type="button" className="text-xs text-primary" disabled={templateLocked} onClick={()=>showShelf(true)}>{t("浏览模板 →","Browse templates →")}</button></div>
          <label>{styleName(style,styles,zh) || t("自定义风格","Custom style")}<input className={field} maxLength={360} value={style?"":direction} placeholder={style?t("输入描述可替换当前模板","Type to replace this template"):undefined} onChange={e=>update({style:"",direction:e.target.value})}/></label>
          <h2>{t("从一个想法开始", "Start from an idea")}</h2>
          <div className="an-suggestions">{[["描边 Logo","Draw a logo"],["加载动画","Loading loop"],["文字动效","Kinetic type"],["线条描绘","Line tracing"],["手绘风","Sketch"],["流程图","Flowchart"],["数据可视化","Data story"],["地图路线","Route map"],["火柴人","Stick figure"],["产品演示","Product demo"],["科普图解","Illustration"]].map(([cn,en]) => <button key={cn} type="button" disabled={busy} onClick={() => { update({ prompt: `${t(cn,en)} · ${prompt}`.slice(0,4000) }); closePanel();setMobilePreview(false);requestAnimationFrame(()=>editor.current?.focus()); }}>{t(cn,en)}<ArrowUpRight size={13}/></button>)}</div>
        </>:art?<ArtSettings value={art} edit={update} zh={zh} disabled={busy}/>:<>
          <div className="flex items-center justify-between gap-2"><h2>{t("视觉风格", "Visual style")}</h2><button type="button" className="text-xs text-primary" disabled={templateLocked} onClick={()=>showShelf(true)}>{t("浏览模板 →","Browse templates →")}</button></div>
          <DirectionPicker expanded disabled={busy} zh={zh} styles={styles} value={style} onChange={setStyle} direction={direction} setDirection={value => update({ direction: value })} history={intent.history} />
        </>}
      </div>
      {!svg && <div hidden={!["voice","music","effects","captions"].includes(panel)} className="vs-fields">
        {panel==="voice" && voiceUnavailable && <p role="alert">{t("暂无匹配的可用旁白。可重新选择、上传 MP3，或明确选择无人声。文稿已保留。","Choose a voice, upload an MP3 or select No speech. Your draft is safe.")}</p>}
        {panel==="voice" && guest && <button type="button" onClick={()=>auth.open()}>{t("登录后可试听已审核的音色 →","Sign in to preview voices →")}</button>}
          <DirectorSound refresh={()=>refresh(n=>n+1)} panel={panel || "closed"} prompt={prompt} duration={seconds} extend={duration=>update({duration,manualDuration:true})} automatic={preferredSound.voice.mode==="auto"} intent={intent} model={selected} {...{ zh,library,sound,guest }} disabled={busy} onBusy={setProcessing} patch={patch => update({ audio:{ ...audio, ...patch } })}/>
        {panel==="voice" && !guest && <button type="button" className="text-primary" disabled={busy || processing} onClick={()=>refresh(n=>n+1)}>{t("刷新音色和价格","Refresh voices & prices")}</button>}
      </div>}
      <div hidden={panel!=="settings"} className="vs-settings">
        <section className="vs-setting-group">
          <h3>{guest ? t("视觉设计", "Visual design") : t("导演模型", "Director model")}</h3>
          {!guest && !models && <small role="status">{t("正在加载模型…", "Loading models…")}</small>}
          {!guest && models?.length===0 && <button type="button" className="vs-setting-action" onClick={()=>refresh(n=>n+1)}>{t("重新加载模型", "Reload models")}</button>}
          {selected && <>
            <Choice zh={zh} aria-label={t("动画模型", "Animation model")} value={selected.id} disabled={busy} onChange={event => { setProvider(event.target.value); setResearch(false); }}>
              {models.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Choice>
            <DirectorRates model={selected} zh={zh} expanded/>
          </>}
          <DesignEntry design={design} zh={zh}><DesignFields value={design} patch={design=>update({design})} zh={zh} disabled={busy}/></DesignEntry>
        </section>
        {!svg && !manuscript && <section className="vs-setting-group">
          <h3>{t("导演模式", "Director mode")}</h3>
          <div className="an-direct-mode" role="group" aria-label={t("导演模式", "Director mode")}>
            <button type="button" disabled={busy} aria-pressed={!autoApprove} onClick={()=>setAutoApprove(false)}>{t("先审脚本", "Review script")}</button>
            <button type="button" disabled={busy || !!draft.illustration} aria-pressed={autoApprove} onClick={()=>setAutoApprove(true)}>{t("全自动 · 持续计费", "Auto · keep billing")}</button>
          </div>
          <label className="vs-setting-check">
            <input type="checkbox" checked={storyPass} disabled={busy} onChange={e=>setStoryChoice(e.target.checked)}/>
            <span>{t("独立写稿","Dedicated writing pass")}<small>{t("先梳理内容，再单独写稿。关闭后简单创意可合并这两步，仍会单独审稿。","Plan before writing. When off, simple topics can combine these steps. Review stays separate.")}</small></span>
          </label>
          {selected?.webSearch && <label className="vs-setting-check">
            <input type="checkbox" disabled={busy} checked={research} onChange={event=>setResearch(event.target.checked)}/>
            <span>{t("联网核实资料", "Research online")}<small>{t("将创作需求交给搜索服务，按 token 计费。", "Shares your brief with the search service. Billed per token.")}</small></span>
          </label>}
        </section>}
        <section className="vs-setting-group">
          <h3>{t("制作与计费", "Production & billing")}</h3>
          <PauseLimit zh={zh} value={pauseAt} change={setPauseAt} disabled={busy}/>
        </section>
      </div>
    </Inspector>
    <section className="vs-start" hidden={mobilePreview}>
      <div className="vs-brief" data-illustrated={art ? true : undefined}>
        <h1>{t("想做一部怎样的","What will your next ")}<em>{svg?t("动画","animation"):t("视频","film")}</em>{t("？"," be?")}</h1>
        <VideoModes {...{ mode: kind, modes, zh }} disabled={busy || processing || uploading} onMode={next => {
          setError(""); setAutoApprove(false);
          if (next !== kind) { closePanel(); setResearch(false); onMode(next); }
        }} />
        <form className="an-composer sc-host" ref={node=>{composer.current=node;screens.setRoot(node);}} onSubmit={create} {...screens.drop}>
        {screens.dragging && <div className="sc-drop" aria-hidden="true"><span>{t("松手添加","Drop to add")}<small>{t("截图、操作录屏、带截图的文档、文件夹或压缩包都可以","Screenshots, screen recordings, documents with screenshots, folders or archives")}</small></span></div>}
        <ManuscriptInput key={kind} {...{brief,zh,draftError}} originalPrompt={typed.prompt} onSignIn={guest?()=>auth.open():undefined}
          reading={uploading} setReading={setUploading} edit={update} screens={svg?undefined:screens} disabled={busy || processing}>
          <textarea onPaste={svg?undefined:event=>pasteLongManuscript(event,setError,zh)} aria-label={t("创作需求", "What to make")} ref={editor} onKeyDown={sendOnEnter} rows={4} maxLength={svg?4000:MIXED_INPUT_LIMIT} required={!guest && !shots} value={typed.prompt} disabled={busy || uploading} onChange={event=>update({prompt:event.target.value})}
            placeholder={svg ? t("描述图形、运动方式和循环节奏…", "Describe the artwork, motion and loop…")
              : art ? t("写下想讲的故事，描述人物和场景，也可以直接粘贴原稿…", "Describe your story, characters and setting, or paste your script…")
              : t("描述你想做的视频。要演示软件或网站的操作，把截图或录屏粘贴、拖进来…", "Describe the video. To demonstrate a product, paste or drop screenshots or a screen recording…")} />
        </ManuscriptInput>
        {!svg && <ScreenTray screens={screens} zh={zh} disabled={busy || processing || uploading} guest={guest} manuscript={manuscript}
          onlyScreens={()=>update(withoutManuscript(typed,manuscript))}/>}
          <div className="vs-pills">
            <button type="button" aria-label={t("素材","Media")} onClick={()=>setPanel("assets")}><FileUp size={15}/>{[material,reference,svg && upload].filter(Boolean).length || ""}</button>
            <FrameParameters {...{zh,ratio,seconds,automatic,svg}} disabled={busy} edit={update}/>
            {!svg && <button type="button" onClick={()=>setPanel("voice")}><Mic size={15}/><span>{label}</span></button>}
            {svg && <SoundParameter {...{zh,autoSound}} disabled={busy} edit={update}/>}
            <button type="button" data-parameter="styles" data-highlighted={selectedTemplate || art ? true : undefined}
              aria-expanded={panel==="style"} onClick={()=>setPanel("style")}><Palette size={15}/><span>{art?artName(art.style,zh):styleName(style,styles,zh) || (direction?t("自定义","Custom"):t("风格","Style"))}</span></button>
            <button type="button" data-parameter="settings" onClick={()=>setPanel("settings")}><SlidersHorizontal size={15}/><span>{art?t("高级设置","Settings"):selected?.label || t("高级","Settings")}</span></button>
            <span className="an-submit">
          <button disabled={processing || uploading || busy || (!guest && (!selected || !prompt.trim() || (!svg && screens.busy)))} type="submit">{busy ? <LoaderCircle size={15} className="animate-spin"/> : <ArrowUp size={16}/>}{guest ? t("登录后创作", "Sign in to create") : t(manuscript?.mode==="exact"?"按此稿创作":"开始创作", "Create")}</button>
            </span>
          </div>
        </form>
        <div className="vs-meta">
          {!svg && <button type="button" onClick={()=>setPanel("settings")}>{autoApprove?t("自动制作 · 持续计费","Auto · keep billing"):t("先审脚本","Review first")} · {sound.voice.mode==="library"?rateLabel(sound.voice,zh):t("按实际用量扣积分","Usage billing")}
            {art && advanced.length > 0 && <span className="text-primary"> · {advanced.join(" · ")}</span>}
          </button>}
          {art ? <button type="button" onClick={()=>setPanel("style")}>
            {density && t(`约 ${density[3]} 秒一幅 · `,`~${density[3]}s per image · `)}{t("生图另计","Images billed separately")}
          </button> : <button type="button" onClick={()=>setMobilePreview(true)}>{t("查看示例时间轴","Example timeline")} ↗</button>}
          {!manuscript && <button type="button" onClick={useExample}>{t("试试示例","Use example")}</button>}
        </div>
        {voiceUnavailable && <button type="button" className="text-primary" onClick={()=>setPanel("voice")}>{t("请设置旁白，或选择无人声 →","Choose narration or No speech →")}</button>}
        {!art && advanced.length > 0 && <p className="text-xs text-primary">{advanced.join(" · ")}</p>}
        {!guest && (voiceUnavailable || error && !manuscript || models?.length===0) && <button className="text-xs text-primary" type="button" disabled={busy || processing} onClick={()=>{setError("");refresh(n=>n+1);}}>{t("刷新导演、音色和价格","Refresh directors, voices & prices")}</button>}
        {models?.length === 0 && <p role="alert">{animationMessage("ANIMATION_NOT_CONFIGURED", zh)}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <VideoTemplates key={kind} {...{zh,kind,styles,composer}} onApply={returnToBrief} disabled={templateLocked} />
    </section>
    {mobilePreview && <section className="an-output">
      <button type="button" className="vs-back" onClick={()=>setMobilePreview(false)}>← {t("返回创作","Back to brief")}</button>
      <div className="an-toolbar"><button type="button" disabled={templateLocked} onClick={()=>showShelf(true)}>{t("模板库","Templates")}</button><strong>{palette ? t("示例配色", "Palette preview") : t("示例预览", "Example preview")}</strong>
        {palette && <button type="button" onClick={()=>setPreviewStyle(true)}>{t("预览风格","Preview style")}</button>}
        {!svg && <Choice zh={zh} className="an-study" aria-label={t("选择示例", "Example")} disabled={busy} value={subject} onChange={event => update({ subject: event.target.value })}>
          <option value="history">{t("秦汉更替 · 水墨长卷", "Qin to Han · Ink scroll")}</option>
          <option value="sound">{t("主动降噪", "Noise cancellation")}</option>
          <option value="orbit">{t("卫星轨道", "Satellite orbit")}</option>
        </Choice>}
        <span className="an-wide">{ratio} · {canvasSize(ratio).join(" × ")}</span>
        <button type="button" className="an-end" onClick={useExample} disabled={busy}>{t("做同款", "Use prompt")}<ArrowUpRight size={14}/></button>
      </div>
      {palette && previewStyle && <StylePreview item={palette} zh={zh} onClose={()=>setPreviewStyle(false)}/>}
      <Study key={studyId} {...{ kind, ratio, seconds, zh, subject, palette }} scoreStyle={sound.scoreStyle} autoSound={demoMusic} obscured={!!shelf || projects.open || previewStyle}/>
    </section>}
  </AnimationWorkspace>;
}
