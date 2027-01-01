"use client";
import {ImageBudget,useArtQuote} from "@/components/video/IllustrationControls";
import {artEstimate,artName} from "@/lib/video/illustrations";
import {TemplateDialog} from "@/components/video/VideoTemplates";
import {scoreLabel} from "@/lib/video/score-styles";
import {usesEditorialPlan,MANUSCRIPT_LIMIT,narrationLength} from "@/lib/video/manuscript";
import {createPortal} from "react-dom";
import {Inspector,ToolRail} from "./Inspector";
import {usePageVisible} from "@/components/ui/LocalNavigation";
import {speechWarnings} from "@/lib/video/clip-sources";
import ReviewTakes from "./ReviewTakes";
import ShotAudition, {voiceCandidates} from "./ShotAudition";
import DesignLock from "./DesignLock";
import AnimationStatement, { ProductionSpend, useProductionCredits } from "./AnimationStatement";
import { BillingReview, confirmProduction, confirmResume, DesignEntry, DirectorRates, ProductionLimits, SettingsPages } from "./StudioSettings";
import ProjectDraft,{DraftMenu} from "./ProjectDraft";
import Modal from "@/components/ui/Modal";
import VideoShareDialog from "@/components/video/VideoShare";
import { Choice, useDecision } from "./DirectorControls";
import { chooseSpeech,speechReady,speechTotal,speechCredits,speechQuote,rateLabel } from "@/lib/video/speech-selection";
import MediaFailure from "./MediaFailure";
import ImageMention, {mentionRows} from "./ImageMention";
import {readMention,imageMention,mentionedImage} from "@/lib/video/image-references";
import {canReviseLine,fillableShots} from "@/lib/video/production-revision";
import {ShotRevision,PendingRevision} from "./ShotRevision";
import ChatShotEdit from "./ChatShotEdit";
import ExportPanel, {useFilmExports} from "./ExportPanel";
import NarrationExport from "./NarrationExport";
import {splitWarning} from "@/lib/video/film-splice";
import TimelineReview from "./TimelineReview";
import FrameReference from "./FrameReference";
import {frameClock,frameScene,sourcePosition} from "@/lib/video/frame-reference";
import {copyIntent,editIntent,fullFilmRequest,namesShot} from "@/lib/video/edit-intent";
import { arrangementConflict, arrangementRows,moveSelection, editableShots, editHistory, travelHistory, planProblem, planSeconds } from "@/lib/video/shot-plan";
import StudioComposer, { ComposerParameters, DirectorChoice } from "./StudioComposer";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ScanLine, History, PanelsTopLeft, Film, ListChecks, ChevronDown, X, Download, LoaderCircle, Ellipsis, CodeXml, Clapperboard, Share2, Star, Bookmark, RotateCcw, Keyboard, ChevronRight } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import AnimationWorkspace, { Flyout } from "./AnimationWorkspace";
import VideoProjectManager, { useVideoProjects } from "@/components/video/VideoProjectManager";
import { downloadBlob, recordingType } from "@/lib/video/export";
import { registerNavigationGuard } from "@/lib/navigation-guard";
import { api, requestKey } from "@/lib/client-api";
import { watchAnimationRun, workerOwnsRun } from "./animation-watch";
import { serverProduction } from "../video/animation-creation";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import {embedPlates} from "@/lib/video/plate-player";
import { standaloneDocument } from "@/lib/domain/studio/animation-templates";
import {projectPreviews} from "@/lib/video/project-preview-cache";
import { prepareAnimation, sceneRequest } from "@/lib/video/animation-media";
import AnimationMixer, { AnimationSource, mixerSection } from "./AnimationMixer";
import VectorEditor from "./VectorEditor";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import ReframeDialog from "./ReframeDialog";
import ProductionCard, {deliveryState,narrationLabel} from "./ProductionCard";
import {AuditionChoices,useAuditions} from "./AuditionChoices";
import VoiceCenter from "./VoiceCenter";
import VersionViewer from "./VersionViewer";
import AnimationPreview from "./AnimationPreview";
import DirectionPicker from "./DirectionPicker";
import ShotSketch from "./ShotSketch";
import DirectorBoard, { productionPhase, ProductionLog } from "./DirectorBoard";
import { productionHistory } from "./production-time";
import { LocalTime } from "./ProductionTime";
import DirectorSound from "./DirectorSound";
import DirectorMessage, { ScriptOutline } from "./DirectorMessage";
import "./studio-chat.css";
import {speechTracksFit, directBrief, generatedSpeech, narrationFits, soundDefaults, subtitleFile } from "@/lib/video/animation-director";
import StyleRevision from "./StyleRevision";
import { animationEstimate, styleBrief } from "@/lib/video/animation-styles";
import { animationMessage } from "./messages";

const TOOL_LABELS = {
  write_score: ["编排声音", "Score"],
  library_voice: ["定制配音", "Library voice"],
  native_voice: ["旁白", "Voiceover"],
  web_research: ["联网调研", "Web research"],
  search_icon: ["查找图标", "Find icons"],
  search_photos: ["搜索图片", "Search photos"],
  review_frames: ["关键帧自查", "Visual review"],
  plan_narration:["通读输入，梳理要点","Read the brief and plan"],write_narration:["撰写完整口播稿","Write the narration"],
  review_narration:["核对内容与口播节奏","Review content and delivery"],stage_narration:["按定稿设计分镜","Storyboard approved narration"],
  plan_illustrations:["设计插画和运镜","Plan illustrations and camera moves"],
  write_story: ["策划内容与案例", "Plan story and examples"], confirm_script: ["规划全片脚本", "Plan film"], write_film: ["编排连续画面", "Animate shared stage"], read_scene: ["读取分镜", "Read scene"], write_scene: ["制作分镜", "Compose scene"],
  edit_file: ["局部编辑", "Edit"], contract_check: ["结构检查", "Check structure"],
  repair_svg: ["修复 SVG 草稿", "Repair SVG draft"],
  write_file: ["写入文件", "Wrote file"], write_svg: ["写入 SVG", "Wrote SVG"], read_file: ["读取文件", "Read file"], read_svg: ["读取 SVG", "Read SVG"],
  set_duration: ["调整时长", "Set duration"], ask_user_question: ["提问", "Question"], complete: ["完成", "Done"], report_error: ["报告错误", "Reported an error"],
};
const MAX_AUTO_RETRIES = 3;
// 请求中断（网络错误、网关超时）或提示占用时，服务端可能仍在执行这一步：等它结束再继续，不立刻重发。
const transient = failure => failure.code === "ANIMATION_RUN_BUSY" || !failure.status || failure.status === 504;
const reconnectable = failure => transient(failure) || failure.retryable || [408,429,502,503].includes(failure.status);
const snapshotUrl = sessionId => `/api/animation/agent?sessionId=${encodeURIComponent(sessionId)}`;

const MentionThumbnail=memo(function MentionThumbnail({src}) {
  return src?<span aria-hidden style={{backgroundImage:`url("${src}")`}}/>:null;
});

function OpeningStyles({question,history,zh,value,choose,disabled}) {
  const {visualDirection:art,scenes}=question.plan;
  if (!art?.colors || !scenes.length) return null;
  const {background:paper,text:ink,accent}=art.colors;
  const choices=[{id:"",paper,ink,accent,label:zh?"脚本原案":"Script"}];
  const styles=question.styles || [];
  const preferred=history?["scroll","archive","atlas"]:["ink","orbit","editorial"];
  for (const option of [...preferred.map(id=>styles.find(item=>item.id===id)),...styles]) {
    if (!option || choices.some(item=>item.id===option.id || item.paper===option.paper && item.accent===option.accent)) continue;
    choices.push({...option,label:zh?option.zh:option.en});
    if (choices.length===3) break;
  }
  if (choices.length<2) return null;
  return <fieldset className="my-3 min-w-0" disabled={disabled}>
    <legend className="mb-2 text-xs text-secondary-text">{zh?"第一镜构图预览":"Opening shot sketches"}</legend>
    <div className="grid grid-cols-3 gap-2">
      {choices.map(item=><button key={item.id} type="button" aria-pressed={value===item.id}
        className="min-w-0 overflow-hidden rounded-lg border border-divider text-xs aria-pressed:border-primary aria-pressed:text-primary"
        onClick={()=>choose(item.id)}>
        <ShotSketch scene={scenes[0]} index={0} history={history} palette={[item.paper,item.ink,item.accent]}/>
        <span className="block truncate px-1 py-1.5">{item.label}</span>
      </button>)}
    </div>
  </fieldset>;
}

function ScriptApproval({ ratio,catalog,refreshCatalog,onPicks,panel,openPanel,openBoard,host,summaryRef,sessionId,run,question, channel, send, sending, checkingApproval, zh, narration, intent, revision }) {
  const [processing,setProcessing] = useState(false);
  const [preferredSound,setSound] = useState(() => question.sound || { ...soundDefaults(""), voice:{ mode:question.voiceSteps ? "auto" : "off" }, captions:question.plan.captions || "outline" });
  const model = catalog?.models.find(item => item.id === channel);
  const sound={...preferredSound,voice:chooseSpeech(preferredSound.voice,catalog?.voices,narration.join(""),zh)};
  const [style, setStyle] = useState(""), [direction, setDirection] = useState("");
  const chosen = question.styles?.find(item => item.id === style);
  const clips = generatedSpeech(sound) ? narration.filter(line => line.trim()).length : 0;
  const library = sound.voice.mode === "library";
  const rows=question.plan.scenes;
  const lookup=useAuditions({sessionId,run,voice:sound.voice,targets:rows,script:rows,enabled:run.status==="waiting_input" && library && !planProblem(rows)});
  const {reused,remaining,amount}=lookup;
  const [askReuse,reuseDialog]=useDecision(zh);
  const [reading,read]=useState(null);
  const auditionShot=rows.find(row=>row.shotId===reading && row.narration.trim()) || rows.find(row=>row.narration.trim());
  const provider=catalog?.voices?.find(p=>p.provider===sound.voice.provider);
  const speaker=provider?.voices.find(v=>v.id===sound.voice.id);
  const providerLimit=provider?.textLimit || 400;
  const spokenBy=library?(speaker && speaker.label!==speaker.id?speaker.label:null):
    sound.voice.mode==="upload"?(zh?"整轨录音":"Full recording"):sound.voice.mode==="off"?(zh?"无人声":"No narration"):
    null;
  const [density,changeDensity]=useState(run.usage?.illustration?.density);
  const art=run.usage?.illustration && {...run.usage.illustration,density:density || run.usage.illustration.density};
  const artQuote=useArtQuote(ratio,!!art);
  const [allowImage,allowReference]=useState(false);
  const referenceRole=artQuote.offer?.references && run.usage?.artReference;
  const useReference=allowImage && referenceRole;
  const artApproval=art && artQuote.offer?{terms:artQuote.offer.terms,density:art.density,max:artEstimate(rows,art,artQuote.offer,useReference).max,...(useReference?{useReference:true}:{})}:undefined;
  const planned=question.plan.styleTemplate;
  const styleName=art?artName(art.style,zh):chosen?(zh?chosen.zh:chosen.en):direction.trim()?(zh?"自定义":"Custom"):planned?(zh?planned.name:planned.nameEn):null;
  useEffect(()=>{
    onPicks({runId:run.id,voice:spokenBy,style:styleName,swatch:chosen?.paper || planned?.palette.paper});
  },[onPicks,run.id,spokenBy,styleName,chosen?.paper,planned?.palette.paper]);
  const scoreTitle=scoreLabel(sound.scoreStyle || (!question.plan.writing && question.plan.arrangement?.style),zh);
  const soundtrack=({off:zh?"无配乐":"No music",original:scoreTitle || (zh?"原创配乐":"Original score"),library:zh?"曲库配乐":"Library music",upload:zh?"上传配乐":"Uploaded music"})[sound.music];
  const tooLong = generatedSpeech(sound) ? narration.findIndex((line,i) => remaining.includes(rows[i]) && (Array.from(line.trim()).length>providerLimit || !narrationFits(line,rows[i].duration))) : -1;
  const scriptLength=narrationLength(rows);
  const tracksFull=!speechTracksFit(sound,clips);
  const drafting=question.plan.writing?.stage==="approval";
  const storyboard=question.plan.writing?.meta?.storyboard;
  const roughly=storyboard && (storyboard.target || storyboard.cues.some(cue=>cue.id && cue.start!==null));
  const incomplete = ((drafting || question.plan.manuscript) && narration.some(line=>!line.trim())) ||
    generatedSpeech(sound) && (!clips || (intent.lesson && clips !== narration.length));
  const estimate = model && animationEstimate({ animationPricing:model.pricing, animationMaxOutputTokens:model.maxOutputTokens }, narration.length,
    library ? 0 : clips, model.reviewFrames>=6 && question.plan.arrangement?2:model.reviewFrames>0,drafting).map(cost => cost + (library ? amount : 0));
  const range = estimate && [...new Set(estimate)].join("–");
  const label = zh ? "确认脚本，开始制作" : "Approve script and produce";
  const text = direction.trim() ? `${label} · ${direction.trim()}` : chosen ? `${label} · ${zh ? chosen.zh : chosen.en}` : label;
  return <div className="space-y-2" onPlayCapture={event=>{for (const audio of event.currentTarget.querySelectorAll("audio")) if (audio!==event.target) audio.pause();}}>
    {reuseDialog}
    {host && createPortal(<>
      <div hidden={panel!=="style"}>
    {art?<ImageBudget {...{rows,zh,referenceRole,allowImage,allowReference,changeDensity}} value={art} quote={artQuote}/>:<>
    <OpeningStyles question={question} history={intent.history} zh={zh} value={direction.trim()?null:style}
      choose={id=>{setStyle(id);setDirection("");}} disabled={sending}/>
    <DirectionPicker approval expanded zh={zh} styles={question.styles || []} value={style} onChange={setStyle} direction={direction} setDirection={setDirection} disabled={sending} history={intent.history}/></>}
      </div>
      <div hidden={!["voice","effects","music","captions"].includes(panel)} className="vs-fields">
    {panel==="voice" && library && clips>1 && <Choice zh={zh} aria-label={zh?"选择试听文稿":"Sample script"} value={auditionShot?.shotId || ""} onChange={e=>read(e.target.value)}>
      {rows.map((row,i)=>row.narration.trim() && <option key={row.shotId} value={row.shotId}>{i+1} · {row.title}</option>)}
    </Choice>}
    <DirectorSound refresh={()=>refreshCatalog(n=>n+1)} panel={panel || "closed"} onAudition={lookup.refreshMatches} duration={planSeconds(question.plan.scenes)} {...{ zh,sound,model,intent }} clipCount={clips} library={catalog?.voices} disabled={sending} plan={question.plan} sampleText={auditionShot?.narration} automatic={preferredSound.voice.mode==="auto"} patch={changes => setSound(prev => ({ ...prev,...changes }))} onBusy={setProcessing}/>
    {panel==="voice" && library && <AuditionChoices {...lookup} zh={zh} disabled={sending || processing}/>}
      </div>
    </>,host)}
    <section className="an-approval-summary" ref={summaryRef} tabIndex={-1} aria-label={zh?"制作前核对":"Production summary"}>
    <header className="vs-review-heading"><Clapperboard size={17}/><b>{question.plan.title || (zh?"分镜脚本":"Storyboard")}</b>
      <button type="button" onClick={openBoard}>{drafting?(zh?"查看稿件":"View script"):(zh?"查看分镜":"View shots")}</button>
    </header>
    <strong>{rows.length} {drafting?(zh?"段":"paragraphs"):(zh?"镜":"shots")} · {planSeconds(rows)}s · {model?.label || (zh?"请选导演":"Choose a director")}</strong>
    {drafting && <p>{zh?"确认后按当前稿件设计分镜，再配音和制作画面。":"After approval, the director stages these words before recording and animating."}</p>}
    {question.plan.manuscript && <p>{question.plan.manuscript.mode==="exact"
      ? (zh?"旁白与原稿逐字核对，确认后再制作。":"The narration matches the original. Review before production.")
      : usesEditorialPlan(question.plan.manuscript) ? (zh?"请对照原文核对旁白、个人观点和数字。内容有遗漏可以按原稿扩写。":"Check the script, opinions and numbers against the source. Expand from the original to recover details.")
      : (zh?"可在分镜板逐段对照原稿，换回原文或修改讲稿。":"Compare each part on the storyboard and keep, edit or revert the narration.")}</p>}
    {storyboard && <p>{zh?`已识别 ${storyboard.cues.filter(cue=>cue.id).length} 段分镜。画面说明已放到对应段落，只用来画画面，不会念出来。`
      :`${storyboard.cues.filter(cue=>cue.id).length} storyboard cues found. Each picture is matched to its paragraph and never read aloud.`}</p>}
    {question.plan.autoDuration && generatedSpeech(sound) && clips>0 && <p>{roughly && (zh?"你写的时间只作参考，配音保持正常语速"+(storyboard.target?`，成片可能比 ${storyboard.target} 秒短或长。`:"。")
      :"Your times are a guide. Speech keeps its natural pace"+(storyboard.target?`, so the film may be shorter or longer than ${storyboard.target}s. `:". "))}
      {zh?"配音后按实录调整每镜时长。手动修改分镜时长可固定节奏。":"Recorded speech sets the final cuts. Edit shot lengths to keep your own timing."}</p>}
    {question.plan.arrangement && model?.reviewFrames>=6 && <p>{zh?"估价包含关键帧检查和修复后的一次复查，按实际调用计费。":"The estimate includes frame review and one follow-up if repairs are made. Only actual calls are billed."}</p>}
    <div className="vs-script-controls">
      {[["voice",zh?"音色":"Voice",spokenBy || (zh?"选择音色":"Choose voice")], ["music",zh?"配乐":"Music",soundtrack],
        ["captions",zh?"字幕":"Captions",sound.captions==="off"?(zh?"关闭":"Off"):(zh?"开启":"On")],
        ["style",zh?"风格":"Style",chosen?(zh?chosen.zh:chosen.en):direction?(zh?"自定义":"Custom"):(zh?"沿用脚本":"From script")]]
        .map(([key,title,value])=><button key={key} type="button" aria-expanded={panel===key} onClick={()=>openPanel(panel===key?"":key)}><small>{title}</small><span>{value}</span><ChevronDown size={12}/></button>)}
    </div>
    {run.usage.background && <p>{zh?"本版已允许关页后继续制作及计费。":"This version may continue billing after you leave."}</p>}
    {library && !!clips && <details className="vs-speech-quote">
      <summary><span>{drafting?(zh?"逐段配音报价":"Speech by paragraph"):(zh?"逐镜配音报价":"Speech by shot")}</span><b>{speechQuote(sound.voice,amount,zh)}</b><ChevronDown size={14}/></summary>
      {rows.map((row,i)=>{
        if (!row.narration.trim()) return null;
        const reusedTake=reused.find(take=>take.shotId===row.shotId);
        return <div key={row.shotId}>
          <span>{row.title}<small>{drafting?(zh?`第 ${i+1} 段`:`Paragraph ${i+1}`):(zh?`第 ${i+1} 镜`:`Shot ${i+1}`)} · {Array.from(row.narration.trim()).length} {zh?"字":"chars"}</small></span>
          <b>{reusedTake?(zh?"复用 · 0 积分":"Reused · 0 credits"):sound.voice.meter?.unit==="minutes"?rateLabel(sound.voice,zh):speechQuote(sound.voice,speechCredits(sound.voice,row.narration),zh)}</b>
        </div>;
      })}
      <small>{sound.voice.meter?.unit==="minutes"?
        (zh?"本版新配音按变速前实际时长累计，合计向上取整到 1 积分。此处不含导演费用。":"New audio in this version is totaled before speed changes and rounded up to whole credits. Director fees are separate."):
        (zh?"按秒计价时按实际录音时长结算，不超过每段上限。此处不含导演费用。":"Timed pricing uses measured audio and a per-clip cap. Director fees are separate.")}</small>
    </details>}
    {question.voiceIssue && <p className="text-xs text-primary">{zh?"自动制作已停在审稿，未开始录音。":"Auto-production stopped for review. No speech was submitted."} {animationMessage(question.voiceIssue,zh)}</p>}
    {catalog && (!model || question.voiceIssue || !speechReady(sound.voice,model,catalog.voices)) && <button type="button" className="text-xs text-primary" onClick={()=>refreshCatalog(value=>value+1)}>{zh?"刷新模型、音色与价格":"Refresh models, voices and pricing"}</button>}
    {scriptLength>MANUSCRIPT_LIMIT && <p role="alert" className="text-xs text-primary">{zh ? `逐字稿共 ${scriptLength} 字符，单片最多 ${MANUSCRIPT_LIMIT} 字符，请精简或分篇。` : `Script length ${scriptLength} exceeds the ${MANUSCRIPT_LIMIT} character limit. Shorten or split the script.`}</p>}
    {tracksFull && <p role="alert" className="text-xs text-primary">{animationMessage("ANIMATION_AUDIO_TRACKS",zh)}</p>}
    {incomplete && <p role="alert" className="text-xs text-primary">{drafting ? (zh?"请填好空白段落，或将它删除。":"Fill or remove blank paragraphs.") : zh ? "请在分镜板补齐解说词，或选择无人声。" : "Complete narration on the board or select No speech."}</p>}
    {tooLong >= 0 && <p role="alert" className="text-xs text-primary">{zh ? `第 ${tooLong+1} 镜超出音色字数或时长限制，请调整音色或镜头时长。` : `Check the voice limit or lengthen shot ${tooLong+1}.`}</p>}
    {art && <ImageBudget {...{rows,zh,referenceRole,allowImage,allowReference,changeDensity}} value={art} quote={artQuote}/>}
    {range && <div className="vs-estimate">
      <div><span>{art?(zh?"导演与配音预估":"Direction & speech estimate"):(zh?"后续制作预估":"Estimated remaining")}</span><b>{range} {zh?"积分":"credits"}</b></div>
      <small>{zh?"按实际用量结算，预估不是上限。":"Billed by usage. The estimate is not a cap."}</small>
      {!!clips && <small>{reused.length?(zh?`复用 ${reused.length} 段，另录 ${clips-reused.length} 段。`:`Reuse ${reused.length} clips and record ${clips-reused.length} more.`):
        (zh?"先录第一段，成功后直接用于成片。":"The first take is reused in the film.")}</small>}
    </div>}
    <button type="button" disabled={!!art && !artApproval || !model || lookup.checking || !!planProblem(question.plan.scenes) || sending || processing || scriptLength>MANUSCRIPT_LIMIT || tracksFull || incomplete || tooLong >= 0 || (!speechReady(sound.voice,model,catalog?.voices))} className="an-primary-action" onClick={async()=>{
      if (library && (reused.length || lookup.matching?.error || lookup.choices.length)) {
        const scope=lookup.choices.filter(c=>reused.some(r=>r.shotId===c.shotId)).map(c=>`${c.index} (${c.tempo}×)`).join(", ");
        const prior=scope?(zh?`复用第 ${scope} 镜的整段试听，不重复收费。`:`Reuse full samples for shots ${scope} for free.`):
          lookup.matching?.error?(zh?"无法核对已付费的试听。继续将按新录音计费，也可以返回重试。":"Saved auditions could not be checked. Continue to pay for new recordings or go back to retry."):(zh?"当前未选中可复用的试听，将重新合成。":"No matching sample selected. Record new takes.");
        const cost=speechQuote(sound.voice,amount,zh);
        const charge=zh?`新录 ${clips-reused.length} 段，配音${cost}。后续导演与配音合计预估 ${range} 积分，按实际用量结算。`:`Record ${clips-reused.length} takes for ${cost}. Estimated total with direction is ${range} credits. Billed by usage.`;
        if (!await askReuse(`${prior}\n${charge}`,label)) return;
      }
      send(text, { approve:true, ...(artApproval?{artApproval}:{}), sound, script:rows, ...(library?{voiceAmount:amount}:{}),...(reused.length?{reuse:reused}:{}), revision, direction:direction.trim() || undefined, style:chosen?.id });
    }}>{checkingApproval?(zh?"正在核对制作状态…":"Checking production status…"):sending?(zh?"正在处理…":"Working…"):label}</button>
    </section>
  </div>;
}

export default function AnimationStudio({ sessionId }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [ask,decision] = useDecision(zh);
  const [shelf,showShelf]=useState(false);
  const pageVisible=usePageVisible();
  const [observed,observe]=useState(null);
  const [foreground,inFront]=useState(false);
  const [connection, setConnection] = useState("online");
  useEffect(()=>{
    function update(){
      const active=!document.hidden && navigator.onLine!==false;
      if (!active) observe(null);
      if (navigator.onLine===false) setConnection("offline");
      inFront(active);
    }
    const hide=()=>{observe(null);inFront(false);};
    const timer=setTimeout(update,0);
    document.addEventListener("visibilitychange",update);
    window.addEventListener("pageshow",update);
    window.addEventListener("pagehide",hide);
    window.addEventListener("online",update);window.addEventListener("offline",update);
    return ()=>{
      clearTimeout(timer);document.removeEventListener("visibilitychange",update);
      window.removeEventListener("pageshow",update);window.removeEventListener("pagehide",hide);
      window.removeEventListener("online",update);window.removeEventListener("offline",update);
    };
  },[]);
  const [catalog,setCatalog] = useState(null);
  const [modelChoice,chooseModel] = useState(null);
  const [catalogRevision,refreshCatalog] = useState(0);
  useEffect(() => {
    const cancel = new AbortController();
    api("/api/animation/agent?catalog=1",{signal:cancel.signal}).then(data=>{
      if (!cancel.signal.aborted) setCatalog(data);
    }).catch(()=>{if (!cancel.signal.aborted) setCatalog({models:[],voices:[]});});
    return ()=>cancel.abort();
  },[sessionId,catalogRevision]);
  const [scriptEdits,setScriptEdits] = useState(null);
  const [playRequest,playNow]=useState(null);
  const [versionViewer,viewVersion]=useState(null);
  const [auditionShot,setAuditionShot]=useState(null);
  const auditionPlayer=useRef(null);
  function showVersion(version,at,shotId) {
    if (version && candidate) stopTakes();
    viewVersion(version?{version,time:at ?? player.current?.time() ?? 0,shotId}:null);
  }
  const router=useNavigationRouter();
  const projects = useVideoProjects();
  const [vector,showVector]=useState(false),[voiceCopy,setVoiceCopy]=useState("");
  const copyKey=useRef(null);
  const [designOpen,showDesign]=useState(false);
  const [styleDraft,setStyleDraft]=useState(null);
  const [approvalPicks,setApprovalPicks]=useState(null);
  const [reframe,showFrame]=useState(false);
  const [voiceCenter,showVoices]=useState(false);
  const [view, setView] = useState(null);
  const player = useRef(null);
  const mixerRef = useRef(null);
  // The mixer is mounted lazily. Keep the first slider release until its
  // history is ready, without opening the side panel over the timeline.
  const pendingLevel=useRef(null);
  const attachMixer=useCallback(mixer=>{
    mixerRef.current=mixer;
    if (!mixer || !pendingLevel.current) return;
    const {id,lane,value}=pendingLevel.current;
    pendingLevel.current=null;
    if (id===mixer.id) mixer.setLevel(lane,value);
  },[]);
  const [recovery,recover]=useState(null);
  const [mixState, setMixState] = useState(null);
  const [reviewHost,setReviewHost]=useState(null);
  const [mixOpen, setMixOpen] = useState(null);
  const [preferServer, setBackground] = useState(true);
  const background=serverProduction(catalog,preferServer);
  const [shareTarget, setShareTarget] = useState(null);
  const exportQueue=useFilmExports(sessionId);
  // Only one surface can be open. mixOpen identifies the mounted draft, not its visibility.
  const [tab, setTab] = useState("preview"), [mobilePreview, setMobilePreview] = useState(false);
  const closePanel=useCallback(()=>setTab("preview"),[setTab]);
  const [snapshot, setSnapshot] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loaded, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [reload, setReload] = useState(0);
  const [input, setInput] = useState("");
  const [mention,rememberMention]=useState(null);
  const [localKey,bindKey]=useState(null);
  const promptKey=catalog?.account?`film-reply:1:${catalog.account}:${sessionId}`:null;
  useEffect(()=>{
    if (!promptKey || localKey===promptKey) return;
    let stored="",source=null;
    try {
      stored=(sessionStorage.getItem(promptKey) || "").slice(0,2048);
      const saved=JSON.parse(sessionStorage.getItem(`${promptKey}:image`) || "null");
      if (typeof saved?.runId==="string" && typeof saved.tag==="string" && stored.includes(saved.tag)) source=saved;
    } catch { /* tab storage unavailable */ }
    const timer=setTimeout(()=>{
      rememberMention(source);
      setInput(previous=>localKey && localKey!==promptKey?stored:previous || stored);bindKey(promptKey);
    },0);
    return ()=>clearTimeout(timer);
  },[promptKey,localKey]);
  useEffect(()=>{
    if (!promptKey || promptKey!==localKey) return;
    try {
      if (input) sessionStorage.setItem(promptKey,input);else sessionStorage.removeItem(promptKey);
      if (mention && input.includes(mention.tag)) sessionStorage.setItem(`${promptKey}:image`,JSON.stringify(mention));
      else sessionStorage.removeItem(`${promptKey}:image`);
    } catch { /* no persistent copy on a restricted browser */ }
  },[promptKey,localKey,input,mention]);
  const [frame,setFrame]=useState(null);
  const [editIndex, setEditIndex] = useState(null);
  const [selection,setSelection]=useState([]),[multi,setMulti]=useState(false);
  const [cutReview,setCutReview]=useState(null);
  const [workingDraft,stageDraft]=useState(null);
  const [chatEdit,setChatEdit]=useState(null);
  const [conflict,setConflict]=useState(null);
  const editor = useRef(null);
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  // hold 非空时暂停自动推进：wait 为 true 表示正在等服务端把上一步做完，否则是需要用户处理的错误。
  const [hold, setHold] = useState(null);
  const [retries, setRetries] = useState(0);
  const messages = useRef(null),approvalSummary=useRef(null);
  const [collapsed, setCollapsed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [mixIndex, setMixIndex] = useState(0);
  const [mixTarget, setMixTarget] = useState(null);
  const session = snapshot?.session?.id===sessionId ? snapshot.session : null;
  const run = session && snapshot.run, fileId = session && snapshot.fileId;
  const exportRevision = exportQueue.jobs.filter(job => job.credits > 0).map(job => job.id).join(",");
  const creditSummary = useProductionCredits(snapshotUrl(sessionId), run, exportRevision, pageVisible && session?.id === sessionId);
  const historyLog = useMemo(() => productionHistory(session?.messages || [], run, creditSummary), [session?.messages, run, creditSummary]);
  const runId = run?.id, paused = run?.status === "paused", completed = run?.status === "completed";
  useEffect(() => {
    if (catalog?.account && runId) invalidateProjectLists(catalog.account);
  }, [catalog?.account, runId, run?.status, run?.revision]);
  const models = catalog?.models || [];
  const modelId = modelChoice?.runId === runId && modelChoice ? modelChoice.id : run?.channel;
  const director = modelId ? models.find(model=>model.id===modelId) : models[0];
  async function changeDirector(id) {
    const model = models.find(item=>item.id===id);
    if (!run || !model || running || sending || run.busy || run.pendingEdit || run.usage.timing) return;
    if (paused || run.status === "waiting_input") {
      const count = file?.scenes?.filter(s=>s.ready).length || 0;
      const next=file?.scenes?.find(s=>!s.ready || run.usage.pendingVisuals?.includes(s.index));
      const range=next?t(`下一张待制作画面：第 ${next.index} 镜。`,`Next unfinished visual: shot ${next.index}.`):"";
      const old=models.find(entry=>entry.id===run.channel);
      const native=run.usage.recordingEnabled && !run.usage.recording && model.id!==run.channel;
      const warning=native?t("旧版项目需要先处理未完成的旁白。切换导演不会替换已保存的录音。","Resolve unfinished narration on this older project first. Switching directors keeps saved takes."):"";
      const impact=t(`已保存 ${count} 镜。仅后续步骤使用新模型，不改已有画面和声音，不会自动继续或离页计费。`,`Keep ${count} finished shots and existing audio. Only future steps use this director. No automatic resume or background billing.`);
      if (!await ask(<BillingReview zh={zh} model={model} previous={old} notes={[impact,range,warning]} capabilities/>,t("切换导演模型","Change director"))) return;
      return command("director",{model:id,terms:model.terms,revision:run.revision});
    }
    chooseModel({runId,id});
  }
  const activeExport=exportQueue.jobs.find(j=>j.runId===runId && ["queued","running"].includes(j.status));
  const rendering=!!activeExport || exportQueue.submitting;
  const savedExport=exportQueue.jobs.find(j=>j.runId===runId && j.status==="succeeded");
  const mp4Price=exportQueue.price>0?t(`${exportQueue.price} 积分`,`${exportQueue.price} credits`):t("免费","Free");
  const candidate=run?.status==="candidate";
  const pendingCost = run?.usage?.pendingCost || 0;
  const savedFile=!loaded?.preparing && loaded?.runId===runId && loaded?.id===fileId && (!completed || loaded.finished);
  const file=savedFile?loaded:null;
  // A newer file can take seconds to decode. Keep the current player mounted
  // during this gap, but never enable a stale version's export/edit actions.
  const stageFile=file || (loaded?.runId===runId && loaded?.preview?loaded:null);
  const revoice=run?.usage?.operation==="revoice";
  const auditionFile=candidate && revoice && loaded?.runId===runId && loaded?.id===fileId ? loaded : null;
  const auditionShots=useMemo(()=>voiceCandidates(run?.usage,auditionFile),[run,auditionFile]);
  const auditionScene=(auditionShot && auditionShot.fileId===fileId && auditionShots.find(s=>s.shotId===auditionShot.shotId)) || auditionShots[0];
  function focusTake(scene) {
    setAuditionShot({fileId,shotId:scene.shotId});
    setView({id:runId,fileId,board:false,time:scene.start});
    player.current?.seek(scene.start);
  }
  function stopTakes(except) {
    if (!except?.closest(".vs-shot-audition")) auditionPlayer.current?.pause();
    for (const node of messages.current?.querySelectorAll("audio") || []) {
      if (node!==except && !node.paused) node.pause();
    }
  }
  const selectedShots=file?.scenes?.filter(s=>selection.includes(s.shotId)) || [];
  const selectionTime=selectedShots.map(s=>`${s.start.toFixed(1)}–${(s.start+s.duration).toFixed(1)}s`).join(" · ");
  function selectShot(index,mode) {
    setFrame(null);
    const shot=file?.scenes?.[index-1];
    let ids=shot?[shot.shotId]:[];
    if (shot && mode==="range" && editIndex) {
      ids=file.scenes.slice(Math.min(index,editIndex)-1,Math.max(index,editIndex)).map(s=>s.shotId);
    } else if (shot && (mode==="toggle" || mode==="pick" && multi)) {
      ids=selection.includes(shot.shotId)?selection.filter(id=>id!==shot.shotId):[...selection,shot.shotId];
    } else if (shot && mode==="pick" && selection.length===1 && selection[0]===shot.shotId) ids=[];
    const first=ids.includes(shot?.shotId)?shot:file?.scenes?.find(s=>ids.includes(s.shotId));
    setSelection(ids); setEditIndex(first?.index || null);
    if (first && !mediaBusy) setMixIndex(first.index-1);
  }
  const dirty = mixState?.id === fileId && mixState?.dirty;
  const unsavedShots = Boolean(scriptEdits?.past.length && (scriptEdits.id === fileId || scriptEdits.id === session?.messages.at(-1)?.id));
  const mediaBusy = mixState?.id === fileId && mixState?.busy;
  useEffect(() => {
    if (!dirty && !unsavedShots && !mediaBusy && !recording && !workingDraft) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    const unregister = registerNavigationGuard({
      async prepare() {
        const prompt = recording ? (zh ? "离开将中止录制，确定离开？" : "Stop recording and leave?")
          : (zh ? "本次修改尚未应用，确定离开？" : "Leave with unapplied edits?");
        if (mediaBusy || !await ask(prompt)) throw new Error("NAVIGATION_CANCELLED");
      },
    });
    return () => { unregister(); window.removeEventListener("beforeunload", warn); };
  }, [dirty, unsavedShots, mediaBusy, recording, zh, ask,workingDraft]);
  const running = run?.status === "running", steps = run?.steps, messageCount = session?.messages.length;

  const opening=useRef(null);
  const watching=useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const hint=projectPreviews.hint(sessionId);
    const url=snapshotUrl(sessionId)+"&open=1&progress=1"+(hint?"&cached="+encodeURIComponent(hint):"");
    api(url, { signal: controller.signal })
      .then(({project,...next})=>{
        if (controller.signal.aborted) return;
        opening.current={snapshot:next,project};
        setLoadError("");
        if (workerOwnsRun(next.run) && !document.hidden) {
          watching.current=next.run.id;
          setConnection("online");
        }
        setSnapshot(next);
      })
      .catch(failure => { if (!controller.signal.aborted) setLoadError(failure.code || "REQUEST_FAILED"); });
    return () => controller.abort();
  }, [sessionId]);

  const reviewTime=candidate?run.usage.frameRef?.time:undefined;
  const previewStart=reviewTime ?? auditionScene?.start;
  const width = session?.width, height = session?.height, duration = session?.duration;
  // 文件有新版本时重新取预览文档。
  useEffect(() => {
    if (!fileId) return;
    const controller = new AbortController();
    const initial=opening.current;
    const same=!reload && completed && initial?.snapshot.session.id===sessionId &&
      initial.snapshot.run?.id===runId && initial.snapshot.fileId===fileId;
    const cached=same && projectPreviews.get(initial.snapshot);
    const {signal}=controller;
    let visual;
    function showVisuals(next) {
      if (signal.aborted) return;
      visual=next;
      setFileError(null);
      setFile({...next,runId,initialTime:player.current?.time() ?? 0});
    }
    const input=same && initial.project ? Promise.resolve(initial.project) :
      cached ? Promise.resolve(cached) :
      api(`/api/animation/files?compact=1&sessionId=${encodeURIComponent(sessionId)}&fileId=${encodeURIComponent(fileId)}`,{signal});
    input.then(next=>cached || prepareAnimation(next,{width,height,duration},signal,completed || revoice?showVisuals:null).catch(error=>{
        signal.throwIfAborted();
        return {...(visual || next),preparing:false,tracks:[],downloadable:false,content:null,mediaLocations:error.locations,
          mediaError:error.code || "ANIMATION_MEDIA_MISSING"};
      }))
      .then(next=>{
        if (signal.aborted) return;
        if (same && !cached) projectPreviews.put(initial.snapshot,next);
        if (initial) initial.project=null;
        const time=player.current?.time();
        setFile({...next,runId,finished:completed,initialTime:time ?? 0});setFileError(null);
      })
      .catch(failure => { if (!controller.signal.aborted) setFileError({ id: fileId, code: failure.code }); });
    return () => controller.abort();
  }, [fileId, sessionId, runId, completed, revoice, reload, width, height, duration]);

  // A review-only step may finish without writing a new file. Align an
  // already mounted player once, without refetching the project's media.
  const previousPreview=useRef(null);
  useEffect(()=>{
    const before=previousPreview.current;
    if (savedFile && previewStart!=null && before?.fileId===fileId && before.runId===runId && before.previewStart==null) {
      player.current?.seek(previewStart);
    }
    previousPreview.current=savedFile?{fileId,runId,previewStart}:null;
  },[previewStart,runId,fileId,savedFile]);

  // With consent the worker owns dispatch. The page only observes progress.
  const interactive=pageVisible && foreground;
  const managed=workerOwnsRun(run);
  useEffect(()=>{
    if (!interactive) watching.current=null;
    if (!interactive || !managed || sending || conflict || hold?.wait) return;
    const immediate=watching.current!==runId;
    watching.current=runId;
    return watchAnimationRun({
      sessionId,runId,revision:run.revision,operation:run.progress?.operation,immediate,
      syncing:()=>setConnection("syncing"),
      connection:online=>setConnection(online?"online":"offline"),
      update(next) {
        setSnapshot(next);observe(next.run?.id);setRetries(0);
      },
    });
  },[interactive,managed,sending,conflict,hold?.wait,sessionId,runId,run]);
  // Foreground-only mode and worker outages still require a visible tab.
  // On resume always read the authoritative cursor before considering a POST.
  useEffect(()=>{
    if (managed || !interactive || !running || sending || conflict || observed===runId || hold || run?.busy) return;
    const controller=new AbortController();
    const {signal}=controller;
    const timer=setTimeout(()=>{
      api(snapshotUrl(sessionId),{signal}).then(next=>{
        if (signal.aborted) return;
        setSnapshot(next);observe(next.run?.id);setRetries(0);setHold(null);
      }).catch(error=>{if(!signal.aborted)setHold({code:error.code || "REQUEST_FAILED",wait:true});});
    },0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[managed,interactive,running,runId,sessionId,sending,conflict,observed,hold,run?.busy]);
  useEffect(()=>{
    if (managed || !interactive || !running || sending || conflict || hold || run?.busy || observed!==runId) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      if (document.hidden || navigator.onLine===false || inFlight.current) return;
      api("/api/animation/agent?action=step",{method:"POST",timeoutMs:0,body:{sessionId,runId,steps},signal:controller.signal})
        .then(next=>{if (!controller.signal.aborted) {setSnapshot(next);setRetries(0);}})
        .catch(failure=>{
          if (controller.signal.aborted) return;
          const wait=reconnectable(failure) && retries<MAX_AUTO_RETRIES;
          if (wait) setRetries(count=>count+1);
          setHold({code:failure.code || "REQUEST_FAILED",wait});
        });
    },Math.max(0,Math.min(31000,(run?.usage.retryAt || 0)-(run?.serverAt || Date.now())+100)));
    return ()=>{clearTimeout(timer);controller.abort();};
  },[managed,interactive,observed,running,runId,steps,hold,retries,sessionId,sending,conflict,run?.usage.retryAt,run?.serverAt,run?.revision,run?.busy]);
  useEffect(()=>{
    if (managed && !hold?.wait) return;
    if (!interactive || sending || conflict || (hold && !hold.wait) || (!hold?.wait && !((paused || running) && run?.busy))) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      api(snapshotUrl(sessionId),{signal:controller.signal})
        .then(next=>{
          if (controller.signal.aborted) return;
          if (hold?.checkEdits && (next.run?.id!==runId || next.run?.revision!==run?.revision)) {
            setConflict(next);setHold({code:"ANIMATION_EDIT_CONFLICT",wait:false});return;
          }
          setSnapshot(next);observe(next.run?.id);if (next.run?.steps!==steps) setRetries(0);
          if (next.run?.busy && !workerOwnsRun(next.run)) setHold({...hold,wait:true,reads:0});
          else if (hold?.approval && next.run?.status==="waiting_input") setHold({code:"ANIMATION_APPROVAL_PENDING",wait:false});
          else setHold(null);
        })
        .catch(failure=>{
          if (controller.signal.aborted) return;
          const reads=(hold?.reads || 0)+1;
          const wait=reconnectable(failure) && reads<=MAX_AUTO_RETRIES;
          setHold({...hold,code:failure.code || "REQUEST_FAILED",wait,reads:wait?reads:0,refresh:true});
        });
    },Math.min(15000,3000*2**(hold?.reads || 0)));
    return ()=>{clearTimeout(timer);controller.abort();};
  },[managed,interactive,hold,sessionId,paused,running,run?.busy,runId,run?.revision,sending,steps,conflict]);

  function adoptLatest(next) {
    setFrame(null);
    setSnapshot(next);setConflict(null);setEditIndex(null);setSelection([]);setMixIndex(0);setMixOpen(null);setMixState(null);recover(null);
    setScriptEdits(null);setCutReview(null);showVector(false);showFrame(false);stageDraft(null);setChatEdit(null);showVoices(false);setHold(null);setRetries(0);
    setView(null);setTab("preview");
  }
  const follow = useRef(true);
  useEffect(() => {
    const node=messages.current;
    if (!node) return;
    // Referencing a still and expanding the draft both change the available
    // height. Keep the latest answer visible unless the reader scrolled up.
    const bottom=()=>{if (follow.current && node.clientHeight) node.scrollTop=node.scrollHeight;};
    bottom();
    const observer=new ResizeObserver(bottom);
    observer.observe(node);
    return ()=>observer.disconnect();
  }, [messageCount,mobilePreview,creditSummary,candidate,auditionShots.length]);

  async function command(action, args = {}) {
    if (sending || inFlight.current || !run || conflict) return;
    if (action==="arrange" && args.rows && planProblem(args.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    const firstRevision=action==="resume" && run.usage.operation==="productionEdit" && !run.steps;
    const skipFrameReview=action==="resume" && args.skipReview && run.usage.frameRef && run.usage.reviewPending;
    if (action==="stageEdit" && !args.redraw && (args.retake?chatEdit?.runId:workingDraft?.runId)!==runId) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    if (firstRevision) {
      if (!director || director.id!==run.channel || !file) return setHold({code:!director || director.id!==run.channel?"ANIMATION_NOT_CONFIGURED":"ANIMATION_MEDIA_MISSING"});
      const lines=args.skipVoice?[]:file.scenes.filter(s=>s.narration && !s.voiceId && run.usage.voicePending &&
        (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId)));
      const voice=run.usage.recording;
      const shots=run.usage.pendingVisuals || [];
      const estimate=animationEstimate({animationPricing:director.pricing,animationMaxOutputTokens:director.maxOutputTokens},shots.length,voice?0:lines.length,director.reviewFrames>0);
      const price=shots.length?t(`画面 ${shots.join("、")}，导演预计 ${estimate.join("–")} 积分，按实际用量结算。`,`Visuals ${shots.join(", ")}: director estimate ${estimate.join("–")} credits, billed by usage.`):t("不重做画面。","No visual regeneration.");
      if (lines.length && !voice) return setHold({code:"ANIMATION_LIBRARY_CHANGED"});
      const speakerLabel=catalog?.voices?.find(p=>p.provider===voice?.provider)?.voices.find(v=>v.id===voice?.id)?.label;
      const label=speakerLabel && speakerLabel!==voice?.id?speakerLabel:t("旁白","Narration");
      const recording=!lines.length?"":label+" · "+t(`${lines.length} 段旁白，`,`${lines.length} clips, `)+speechQuote(voice,speechTotal(voice,lines),zh);
      const permission=await confirmProduction(ask,{zh,model:director,price,notes:[recording],ready:serverProduction(catalog),
        title:t("按新修订继续制作并计费？","Resume billing for the revised shots?"),accept:t("继续制作","Resume")});
      if (!permission) return;
      args={...args,...permission,revisionApproved:true,terms:director.terms,...(voice?{amount:speechTotal(voice,lines)}:{})};
    }
    if (action==="mix" && unsavedShots && !pendingScript) {
      if (planProblem(history.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
      args={...args,rows:history.rows};
      const removed=persisted.filter(shot=>!history.rows.some(row=>(row.source || row.shotId)===shot.shotId));
      if (!await ask(t(`一起保存分镜和混剪修改？新版共 ${history.rows.length} 镜，目标 ${planSeconds(history.rows)} 秒。${removed.length?`移除 ${removed.map(s=>s.index).join("、")} 镜及对应素材修改。`:""}原版保留，0 积分。`,`Save the board and mix together? ${history.rows.length} shots, target ${planSeconds(history.rows)}s. ${removed.length} removed shots and their edits will be omitted. Keep original · 0 credits.`),t("保存全部修改","Save all edits"))) return;
    }
    if (["message", "narrate", "arrange", "mix", "reframe"].includes(action)) {
      const discarding = (dirty && action !== "mix" && !(action==="narrate" && args.correction)) || (unsavedShots && action!=="arrange" && !args.rows && !args.approve);
      if ((mediaBusy && action!=="mix") || (discarding && !await ask(t("将放弃当前草稿中的修改，继续吗？", "Discard draft edits and continue?")))) return;
    }
    if (inFlight.current) return;
    inFlight.current = true; observe(null);setSending(true);
    if (args.approve) setHold(null);
    try {
      if (action==="fillShots") {
        if (!director) throw Object.assign(new Error(),{code:"ANIMATION_NOT_CONFIGURED"});
        const targets=fill?.shots.filter(s=>args.shotIds.includes(s.shotId));
        if (!targets?.length || targets.length!==args.shotIds.length || fill.disabled) return;
        const indices=targets.map(s=>s.index).join(zh?"、":", ");
        const estimate=animationEstimate({animationPricing:director.pricing,animationMaxOutputTokens:director.maxOutputTokens},targets.length,0,director.reviewFrames>0);
        const scope=t(`只生成第 ${indices} 镜画面。保留其他画面、旁白、字幕和已有配乐，不调用语音合成。`,`Generate only the visuals for shots ${indices}. Keep other artwork, narration, captions and existing music. No speech synthesis.`);
        const left=fill.shots.length-targets.length;
        const rest=left?t(`还有 ${left} 镜未选，本次完成后会暂停。`,`${left} other shots will stay pending.`):"";
        const price=t(`新增画面预计 ${estimate.join("–")} 积分，按实际用量结算，非上限。`,`Estimated ${estimate.join("–")} credits for new visual work. Billed by usage, not a cap.`);
        const permission=await confirmProduction(ask,{zh,model:director,price,notes:[scope,rest],ready:serverProduction(catalog),
          title:t("确认补生成画面","Confirm visual generation"),accept:t("开始补生成","Generate")});
        if (!permission) return;
        args={...args,...permission,revision:run.revision,model:director.id,terms:director.terms,zh};
      }
      if (action === "message" && run.status !== "waiting_input" && !args.restore) {
        if (!director) throw Object.assign(new Error(),{code:"ANIMATION_NOT_CONFIGURED"});
        const scope=args.shotIds ? file.scenes.filter(s=>args.shotIds.includes(s.shotId)).map(s=>s.index).join(", ") : args.scene;
        const count=args.shotIds?.length || (args.scene?1:file?.scenes?.length || 1);
        const estimate=animationEstimate({animationPricing:director.pricing,animationMaxOutputTokens:director.maxOutputTokens},count,0,director.reviewFrames>0);
        const price=t(`画面制作预估 ${estimate.join("–")} 积分，按实际用量结算，非上限。`,`Estimated visual work: ${estimate.join("–")} credits. Billed by usage, not a cap.`);
        const still=args.frameRef;
        const reference=still?`${frameClock(still.time)} · ${still.withImage?t("将此帧画面、时间与源码交给模型；取帧失败时仅使用时间与源码。","Send the still, timing and source to the model. If rendering fails, use timing and source only."):t("仅提供时间与源码，不发送画面。","Timing and source only, no image.")}\n${t("调整可能影响镜内连续动作，时长不变。","Related motion in this shot may change. Duration is fixed.")}\n`:"";
        const review=still?.withImage && director.reviewFrames>0?t("候选版最多按同一时间点自查一次，自查也按用量计费。\n","The estimate includes up to one billed review at this time.\n"):"";
        const impact = scope ? t(`只改第 ${scope} 镜画面。保护原配乐、人声、字幕与其余镜头。`,`Edit shots ${scope}: visuals only. Keep score, speech, captions and other shots.`) : still?t("只改矢量画面，保留声音和原版。","Edit SVG artwork only. Keep audio and original."): t("范围：全片。新建版本，原版保留。","Scope: full project. Keep the original version.");
        const image=args.imageFrom?`\n${imageMention(args.imageFrom,args.imageSlot,zh)} · ${t("替换本镜主配图并绘制候选版，不修改源图。","Replace the shot’s main image and draw a candidate. Source unchanged.")}`:"";
        const permission = await confirmProduction(ask, { zh, model:director, price, notes:[impact,reference,review,image],
          title:t("确认修改范围和费用","Review changes and pricing"), accept:t("制作新版","Create version"),
          ready:background, background:args.background });
        if (!permission) return;
        args = {...args, ...permission, model:director.id,terms:director.terms};
      }
      if (["resume", "cancel", "settle"].includes(action)) args = { ...args, revision: run.revision };
      if(action==="resume" && run.errorCode==="ILLUSTRATION_PRICE" && run.usage.artPlanning?.directed) {
        const offer=await api("/api/animation/agent?artQuote="+encodeURIComponent(session.ratio));
        const {done,total,spent}=run.usage.artProgress;
        const remaining=total-done-(offer.references?0:run.usage.artPlanning.pendingStudies || 0);
        const extra=remaining*Math.max(offer.generate,offer.edit || 0);
        const max=spent+extra;
        const note=offer.references?"":t("当前通道只能按文字生成，后续画面不使用参考图。","The current image model accepts text only. Remaining pictures will not use references. ");
        if(!await ask(note+t(`生图报价已变更。已用 ${spent} 积分，剩余 ${remaining} 张最多再用 ${extra} 积分，生图总上限为 ${max} 积分。确认后继续制作？`,
          `Image rates changed. ${spent} credits spent. Up to ${extra} more credits for ${remaining} pictures, capped at ${max} total. Continue?`))) return;
        args={...args,artApproval:{terms:offer.terms,max},background:serverProduction(catalog)};
      } else if (action==="resume" && !skipFrameReview && (!args.skipVoice || run.usage.voiceLead) && !args.revisionApproved) {
        const refresh=["ANIMATION_TERMS_CHANGED","ANIMATION_STEP_LIMIT","ANIMATION_VOICE_LIMIT"].includes(run.errorCode);
        const review=["ANIMATION_PLAN_REVIEW","ANIMATION_ART_REVIEW","ANIMATION_SVG_REVIEW","ANIMATION_NO_PROGRESS"].includes(run.errorCode);
        const options=refresh || !catalog ? await api("/api/animation/agent?catalog=1") : catalog;
        const model=run.channel?options.models.find(item=>item.id===run.channel):options.models[0];
        if ((refresh || review) && !model) throw Object.assign(new Error(),{code:"ANIMATION_NOT_CONFIGURED"});
        const permission=await confirmResume(ask,{zh,ready:serverProduction(options),writingStage:run.usage.writingStage,
          model:refresh || review?model:null,capabilities:refresh});
        if (!permission) return;
        args={...args,...permission,...(refresh || review?{terms:model.terms}:{})};
      }
      if (["vectorCopy","legacyCopy"].includes(action)) {
        const body={sessionId,runId,steps,revision:run.revision,...(action==="vectorCopy"?{narration:voiceCopy.trim()}:{}),zh};
        const digest=JSON.stringify(body);
        if (copyKey.current?.digest!==digest) copyKey.current={digest,key:requestKey()};
        const copy=await api(`/api/animation/agent?action=${action}`,{method:"POST",body,key:copyKey.current.key});
        invalidateProjectLists(catalog?.account);
        router.push(`/animation/${copy.sessionId}`); return;
      }
      const next = await api(`/api/animation/agent?action=${action}`, { method: "POST", body: { sessionId, runId, steps, ...args },
        ...(action === "feedback" && args.share !== undefined ? { timeoutMs: 60000 } : {}) });
      if (action==="artEdit") {
        setTab("preview");closePanel();setView(null);follow.current=true;
      }
      if (action==="fillShots") {
        setView(null);setTab("preview");setSelection([]);setEditIndex(null);setMulti(false);follow.current=true;
      }
      if (action==="stageEdit") {stageDraft(null);setMobilePreview(false);follow.current=true;if (args.redraw) {setSelection([]);setEditIndex(null);setMulti(false);}}
      if (action==="resolveEdit" && args.apply) {setView({id:next.run.id,board:next.run.status!=="completed"});setSelection([]);setEditIndex(null);setMulti(false);setMobilePreview(false);}
      if (action==="vector" && args.checkOnly) return next.ok;
      if (action==="vector") showVector(false);
      if (action==="narrate" || (action==="replaceVoice" && next.run?.usage?.operation==="revoice")) {
        setCollapsed(false);setMobilePreview(false);closePanel();follow.current=true;
      }
      if (action==="replaceVoice" && next.run?.status!=="paused") setView({id:next.run.id,board:false,fileId:next.fileId,time:0});
      if (action === "feedback" && args.share !== undefined) {
        const { link, expiresAt, ...updated } = next;
        setSnapshot(updated); setHold(null); setRetries(0);
        return { link, expiresAt };
      }
      setSnapshot(next); setHold(null); setRetries(0);
      if (next.run?.id!==runId || next.fileId!==fileId || action==="message") setFrame(null);
      if (action==="candidate" && reviewTime!=null) {
        setView({id:next.run.id,fileId:next.fileId,board:false,time:reviewTime});
        if (next.fileId===fileId) player.current?.seek(reviewTime);
      }
      if (["mix", "narrate", "arrange"].includes(action)) setTab("preview");
      if (action==="mix") {
        setMixState(null);recover(null);setMixOpen(null);setMixTarget(null);
        const focus=file.scenes[mixIndex]?.shotId;
        const index=args.rows?Math.max(0,args.rows.findIndex(row=>row.shotId===focus)):mixIndex;
        const time=(args.rows || file.scenes).slice(0,index).reduce((n,s)=>n+s.duration,0);
        if (args.rows) {
          setScriptEdits(null);setMixIndex(index);setEditIndex(index+1);setSelection([args.rows[index].shotId]);
        }
        setView({id:next.run.id,board:false,fileId:next.fileId,time});
      }
      if (action === "reframe") {showFrame(false);setTab("preview");setView({id:next.run.id,board:false});}
      if (action === "arrange") {
        const oldId = file?.scenes[editIndex-1]?.shotId;
        if (args.laneEdit) {
          setCutReview(null);setView({id:next.run.id,board:false,fileId:next.fileId,time:cutReview.start});return true;
        }
        if (args.splice) {
          const focus=file.scenes.find(s=>s.shotId===args.splice.shotId);
          setEditIndex(focus.index);setSelection([focus.shotId]);setMixIndex(Math.max(0,focus.index-1));
          setView({id:next.run.id,board:false,fileId:next.fileId,time:cutReview.start});
          setCutReview(null);setScriptEdits(null);return true;
        }
        const index = args.rows.findIndex(row=>row.shotId===oldId);
        setEditIndex(index<0?null:index+1); setMixIndex(Math.max(0,index));
        setSelection(ids=>ids.filter(id=>args.rows.some(row=>row.shotId===id)));
        setView({id:next.run.id,board:!cutReview,fileId:next.fileId,time:cutReview?.start || 0});
        setCutReview(null); setScriptEdits(null);
      }
      if (action==="message" && args.frameRef) {
        setView({id:next.run.id,fileId:next.fileId,board:false,time:args.frameRef.time});
        follow.current=true;
      }
      if (action === "message") { setStyleDraft(null);rememberMention(null);setSelection([]); setMulti(false); if (!args.approve && !args.restore && !args.restyle) setInput(current => current === input ? "" : current); setEditIndex(null); setTab("preview"); }
      return true;
    } catch (failure) {
      if (action === "feedback" && args.share !== undefined) throw failure;
      if (action==="stageEdit" && (transient(failure) || failure.code==="ANIMATION_RUN_BUSY")) {
        // A response can be lost after the server has already paused. Never
        // retry a paid step to recover a save; check the note nonce instead.
        const next=await api(snapshotUrl(sessionId)).catch(()=>null);
        if (next?.run?.id===runId && next.run.pendingEdit?.nonce===args.nonce) {
          setSnapshot(next);stageDraft(null);setHold(null);setMobilePreview(false);follow.current=true;return true;
        }
        if (next?.run?.id===runId && !next.run.pendingEdit) {
          setSnapshot(next);setHold({code:failure.code || "REQUEST_FAILED",wait:false});return;
        }
        if (next) setConflict(next);
        setHold({code:next?"ANIMATION_EDIT_CONFLICT":failure.code || "REQUEST_FAILED",wait:false});return;
      }
      // 确认可能已提交成功，只回查进度，不自动重发制作请求。
      if (args.approve && transient(failure)) {
        setHold({code:failure.code || "REQUEST_FAILED",wait:true,checkEdits:true,approval:true});return;
      }
      if (["ANIMATION_RUN_BUSY","ANIMATION_EDIT_CONFLICT"].includes(failure.code) && action!=="pause") {
        const next=await api(snapshotUrl(sessionId)).catch(()=>null);
        if (next && (next.run?.id!==runId || next.run?.revision!==run.revision) && (dirty || unsavedShots || cutReview || workingDraft || vector || reframe || run.status==="waiting_input")) {
          setConflict(next);setHold({code:"ANIMATION_EDIT_CONFLICT",wait:false});return;
        }
      }
      if (failure.code==="ANIMATION_BACKGROUND_OFFLINE") {setBackground(false);refreshCatalog(v=>v+1);}
      if (failure.code === "ANIMATION_TERMS_CHANGED" || failure.code === "ANIMATION_LIBRARY_CHANGED") refreshCatalog(v=>v+1);
      if (action !== "pause" && transient(failure)) setHold({code:failure.code || "REQUEST_FAILED",wait:true,checkEdits:dirty || unsavedShots || !!cutReview || !!workingDraft || vector || reframe || run.status==="waiting_input"});
      else setHold({ code: failure.code || "REQUEST_FAILED", wait: false });
    } finally { inFlight.current = false; setSending(false); }
  }
  function choosePicture(index) {
    const shot=index || editIndex || frame?.index || 1;
    player.current?.pause();
    selectShot(shot);
    openMixer(shot,"references");
    setHold({code:"ILLUSTRATION_EDITOR"});
  }
  function send(text, args) {
    if (!args && text.length>2000) return;
    if (!args && player.current?.pendingFrame()) return setHold({code:"ANIMATION_FRAME_PENDING"});
    if (recording || sending || candidate || run?.pendingEdit || !text.trim() || running || paused) return;
    if (!args && completed && session.kind==="html" && !file) return setHold({code:"ANIMATION_MEDIA_MISSING"});
    if (!args && canMix && selection.length===1 && file.scenes[editIndex-1]?.shotId!==selection[0]) {
      return setHold({code:"ANIMATION_SCENE_REFERENCE"});
    }
    const explicitShot=namesShot(text) || /^@(?:分镜|scene)/i.test(text.trim());
    const explicitImage=!!readMention(text.trim());
    const scopedFrame=!args && frame && !fullFilmRequest(text) && !explicitImage;
    if (!args && frame && frameIssue && (scopedFrame || explicitImage)) return setHold({code:"ANIMATION_FRAME_REFERENCE"});
    if (scopedFrame && explicitShot && !canMix) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
    const sendFrame=prompt=>command("message",{text:prompt,background,revision:frame.revision,
      frameRef:{time:frame.time,withImage:!!director?.frameVision},...(frame.shotId?{shotIds:[frame.shotId]}:{})});
    if (!args && canMix && !explicitImage) {
      const tagged=text.trim().startsWith("@");
      const request=tagged?sceneRequest(text,file.scenes,editIndex):{text};
      if (request && !request.imageFrom) {
        const ids=request.scene?[file.scenes[request.scene-1].shotId]:scopedFrame?[frame.shotId]:selection;
        const copy=copyIntent(request.text,file.scenes,ids);
        if (copy) {
          if (copy.action==="invalid" || selection.length>1 || scopedFrame && copy.index!==frame.index) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
          if (dirty || unsavedShots || mediaBusy || workingDraft || cutReview || conflict || file.mediaError) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
          player.current?.pause();
          setHold(null);
          setChatEdit({...copy,runId,revision:run.revision,fileId,nonce:requestKey(),input:text,frame:scopedFrame?frame:null});
          return;
        }
      }
    }
    if (!args && canMix && !text.trim().startsWith("@")) {
      const intent=editIntent(text,file.scenes,scopedFrame && !explicitShot?[frame.shotId]:selection,frame?.index);
      if (intent) {
        if (intent.action==="invalid") return setHold({code:"ANIMATION_SCENE_REFERENCE"});
        if (intent.action==="move") {
          const source=file.scenes[intent.source-1];
          setMobilePreview(true);
          return reviewTimeline({rows:moveSelection(file.scenes,[source.shotId],intent.destination-1),start:file.scenes[intent.destination-1].start,
            note:t(`第 ${intent.source} 镜 → 第 ${intent.destination} 镜`,`Shot ${intent.source} → ${intent.destination}`)});
        }
        const ids=intent.scope.map(i=>file.scenes[i-1].shotId);
        if (intent.action==="visual") {
          if(file.illustration) return choosePicture(intent.scope[0]);
          if (intent.scope.some(i=>file.scenes[i-1].locked)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
          if (scopedFrame && ids.length===1 && ids[0]===frame.shotId) return sendFrame(text.trim());
          return command("message",{text:text.trim(),shotIds:ids,revision:run.revision,background});
        }
        if (intent.action==="voice") {
          const voiced=intent.scope.find(index=>file.scenes[index-1].narration?.trim());
          if (intent.scope.length && !voiced) {
            selectShot(intent.scope[0]);
            return openMixer(intent.scope[0],"voice");
          }
          setFrame(null);setSelection(ids);setEditIndex(intent.scope[0] || null);
          return showVoices({index:voiced,scope:ids.length>1?"selection":ids.length?"shot":intent.mode});
        }
        if (intent.action==="frame") return dirty || unsavedShots?setHold({code:"ANIMATION_EDIT_CONFLICT"}):showFrame(true);
        const index=intent.scope[0] || 1;
        selectShot(index);setMobilePreview(true);return openMixer(index,intent.action);
      }
    }
    // A missing preview must not turn a scoped instruction into a project-wide edit.
    const request = !args && run?.status !== "waiting_input"
      ? sceneRequest(text, completed && file?.mode === "scenes" ? file.scenes : null, explicitImage && frame?frame.index:editIndex)
      : { text: text.trim() };
    if(!args && canMix && file.illustration) return choosePicture(request?.scene);
    if (!args && request?.imageFrom && mention && text.includes(mention.tag) && mention.runId!==runId) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
    if (!args && selection.length>1 && run.status!=="waiting_input") {
      if (!request || /^@/.test(text.trim()) || selectedShots.length!==selection.length || selectedShots.some(s=>s.locked)) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
      return command("message",{text:request.text,background,shotIds:selection,revision:run.revision});
    }
    if (!request || (request.scene && file?.scenes?.[request.scene-1]?.locked)) return setHold({ code: "ANIMATION_SCENE_REFERENCE" });
    if (scopedFrame && !request.imageFrom && (!request.scene || request.scene===frame.index)) return sendFrame(request.text);
    if (!args && request.scene && !request.imageFrom && file?.scenes?.[request.scene-1]?.shotId) {
      return command("message",{text:request.text,shotIds:[file.scenes[request.scene-1].shotId],background,revision:run.revision});
    }
    return command("message", { ...request, background,revision:run.revision, ...args });
  }

  async function submitChatEdit({scene,choice,text,voice,description,initialVoice}) {
    if (!canMix || chatEdit.runId!==runId || chatEdit.revision!==run.revision || fileId!==chatEdit.fileId ||
        dirty || mediaBusy || unsavedShots || file.scenes[scene.index-1]?.shotId!==scene.shotId) {
      setChatEdit(null);return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    }
    const {shotId,index}=scene;
    if (choice==="visual") {
      setChatEdit(null);
      if(file.illustration) return choosePicture(index);
      const still=chatEdit.frame;
      return command("message",{text:description,shotIds:[shotId],revision:run.revision,background,
        ...(still?{frameRef:{time:still.time,withImage:!!director?.frameVision}}:{})});
    }
    if (choice==="voice" && !scene.verbatim) {
      setChatEdit(null);
      selectShot(index);
      showVoices({index,scope:"shot",initialVoice,chatInput:chatEdit.input,
        correction:{shotId,text,cues:null,style:scene.captionStyle ?? null}});
      return;
    }
    if (!voice || !director) return;
    const original={title:scene.title,narration:scene.narration || "",transition:scene.transition || "cut",composition:scene.composition || "auto"};
    const visual=choice==="both";
    const saved=await command("stageEdit",{shotId,nonce:chatEdit.nonce,base:scene.description,original,
      description:visual?description:scene.description,narration:text,...(scene.verbatim?{reviseSource:true}:{}),
      retake:{visual,voice,revision:run.revision,model:director.id,terms:director.terms}});
    if (saved) {
      setChatEdit(null);setFrame(null);
      setInput(current=>current===chatEdit.input?"":current);
    }
  }

  function editScene(index, repair = false) {
    closePanel();setCollapsed(false); setMobilePreview(false); selectShot(index);
    if (repair) setInput(t("调整字号、换行和留白，确保画面内文字完整可见。", "Fix type size, wrapping and margins to keep all text inside the frame."));
    requestAnimationFrame(() => editor.current?.focus());
  }

  async function renderVideo() {
    if (activeExport) return exportQueue.cancel(activeExport.id);
    if (exportQueue.submitting) return;
    if (savedExport) {
      const link=document.createElement("a");
      link.href=`/api/animation/export?download=${encodeURIComponent(savedExport.id)}`;
      link.download="";link.click();return;
    }
    if (!exportQueue.checked || !exportQueue.enabled || !exportQueue.online) {
      exportQueue.refresh();
      return;
    }
    const info=`V${run.version} · ${session.ratio} · ${width} × ${height} · ${duration}s · MP4 · 24 fps`;
    const kinds=new Set(file.tracks?.filter(track=>track.volume>0).map(track=>track.kind));
    const audio=[kinds.has("speech")?t("整轨旁白","Full narration"):kinds.has("voice")?t("逐镜配音","Shot voices"):t("无人声","No narration"),
      kinds.has("music") && t("自选配乐","Selected music"),kinds.has("score") && t("原创配乐","Original score"),kinds.has("effects") && t("音效","Effects")].filter(Boolean).join(" · ");
    const captions=file.captions!=="off" && file.scenes?.some(s=>s.narration || s.subtitles?.length) ? t("含字幕","Captions") : t("无字幕","No captions");
    const mode=t("成片含「来塔绘梦」水印。关页后继续导出，7 天内可免费下载。","Includes the LetaiDraw watermark. Export continues in the cloud. Download free for 7 days.");
    const fee=exportQueue.price?t(`保存成功后扣 ${mp4Price}，失败或取消不扣费。`,`${mp4Price} on success. No charge on failure or cancellation.`):mp4Price;
    const warning=dirty || unsavedShots ? t("此次导出不包含草稿修改。","This export excludes draft edits."):"";
    if (!await ask(`${info}\n${audio} · ${captions}\n${fee}\n${mode} ${warning}`,t("确认导出版本","Confirm export version"),t("开始导出","Export"))) return;
    setHold(null);
    return exportQueue.request(run);
  }

  async function download() {
    if (!session || !completed || deliveryState(run,file)!=="ready") return;
    let preview=file.preview;
    try { if(file.illustration) preview=await embedPlates(preview,file.pictures); }
    catch(error) {setHold({code:error.message || "ANIMATION_MEDIA_MISSING"});return;}
    const content=file.content || standaloneDocument(preview,width,height,file.tracks,file.notices);
    downloadBlob(new Blob([content], { type: `${file.mimeType};charset=utf-8` }), `${session.name || "animation"}.${session.kind}`);
  }

  if (loadError) return <main className="mx-auto max-w-prose px-4 py-10 space-y-3" role="alert"><p className="text-sm text-primary-text">{animationMessage(loadError, zh)}</p><Link href="/video" className="text-sm text-primary">{t("返回视频工作台", "Back to video workspace")}</Link></main>;
  if (!session) return <main className="mx-auto max-w-prose px-4 py-10"><p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p></main>;

  const last = session.messages.at(-1);
  const options = run?.status === "waiting_input" && last?.kind === "question" ? last.options || [] : [];
  const plan = session.messages.findLast(message => message.plan?.scenes)?.plan;
  const suggesting=!!run?.usage.suggesting && (running || paused);
  const pendingScript = (run?.status === "waiting_input" || suggesting) && last?.kind === "script";
  // The player may retain a previous checkpoint while decoding, but it must
  // never drive the current board, status, or an edit against a newer cut.
  const boardFile = pendingScript ? null : file;
  const persisted = pendingScript ? plan?.scenes || [] : boardFile?.scenes?.length ? boardFile.scenes :
    run?.progress?.shots || (running ? [] : plan?.scenes || []);
  const editingId = pendingScript ? last.id : fileId;
  const editable = !run?.pendingEdit && (pendingScript || (completed && file?.mode === "scenes"));
  const history = scriptEdits && scriptEdits.id===editingId ? scriptEdits : {id:editingId,past:[],future:[],
    rows:pendingScript ? last.copyReview?.rows || editableShots(persisted) : persisted.map(({shotId,title,duration,transition,locked})=>({shotId,title,duration,transition:transition || "cut",locked:!!locked}))};
  const update = rows=>setScriptEdits({...editHistory(history,rows),id:editingId});
  const travel = undo=>setScriptEdits({...travelHistory(history,undo),id:editingId});
  const scenes = !editable ? persisted : pendingScript ? history.rows : history.rows.map(row=>({
    ...persisted.find(s=>s.shotId===(row.source || row.shotId)), ...row,
  }));
  const narration = scenes.map(s=>s.narration || "");
  function reviewPrice() {
    closePanel();setCollapsed(false);setMobilePreview(false);
    requestAnimationFrame(()=>{
      approvalSummary.current?.scrollIntoView({block:"center"});
      approvalSummary.current?.focus({preventScroll:true});
    });
  }
  async function suggest(text,range,restoreDetails=false) {
    if (sending || suggesting || !pendingScript || run.pendingEdit || mediaBusy || recording) return;
    const position=range?history.rows.findIndex(row=>row.shotId===range.shotId):-1;
    const target=history.rows[position]?.narration.slice(range?.start,range?.end);
    if (range && !target?.trim()) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    const scope=range?t("仅改第 "+(position+1)+" 段选中内容","Edit the selection in paragraph "+(position+1))+"\n"+target:
      t("检查全文，跳过已锁定的原文","Review the script and skip locked passages");
    const editor=models.find(m=>m.id===run.channel)?.label || t("当前导演","Current director");
    const context=plan?.manuscript?t("将读取完整原稿和当前旁白","Reads the full source and current narration"):t("将读取当前旁白","Reads the current narration");
    const notes=editor+" · "+context+t("，按实际用量扣积分。采纳前保留原稿，本次不制作画面或配音。",". Billed by usage. Review before applying. No artwork or recordings.");
    if (!await ask([scope,text,notes].join("\n"),t("确认改稿范围与计费","Review scope and cost"),t("生成建议","Get suggestions"))) return;
    await command("suggest",{text,rows:history.rows,...(range?{range}:{}),...(restoreDetails?{restoreDetails:true}:{}),revision:run.revision});
  }
  const edits = editable ? {history,update,travel,combined:dirty,reviewPrice,finished:!pendingScript,disabled:sending || suggesting || recording || mediaBusy,
    suggest,suggesting,review:pendingScript?last.copyReview:null,automatic:!!plan?.autoDuration && plan?.manuscript?.mode!=="exact",
    reset:()=>setScriptEdits(pendingScript?{id:editingId,rows:editableShots(persisted),past:[],future:[]}:null),dirty:unsavedShots,save:async()=>{
      if (dirty) {setTab("mix");setMobilePreview(true);return;}
      const removed = persisted.filter(s=>!history.rows.some(row=>row.shotId===s.shotId)).length;
      const info=t(`${scenes.length} 镜 · ${planSeconds(history.rows)} 秒 · 移除 ${removed} 镜。关联字幕、逐镜配音和乐谱随动。保留原版，不调用模型，0 积分。`,`${scenes.length} shots · ${planSeconds(history.rows)}s · ${removed} removed. Captions, per-shot audio and score follow the shots. Keep the original. No model calls, 0 credits.`);
      if (await ask(info,t("保存新的分镜顺序与时长","Save timeline changes"))) command("arrange",{rows:history.rows,revision:run.revision});
    }} : null;
  const missing = file?.speechAsset ? 0 : file?.scenes?.filter(scene => scene.narration && !scene.voiceId).length || 0;
  const previewFailed = !!fileId && fileError?.id === fileId;
  const loadingTake=candidate && revoice && !auditionFile && !previewFailed && !!fileId;
  const board = pendingScript || previewFailed || !stageFile?.preview || (session.kind === "svg" && running && !run.steps) || (session.kind === "html" && scenes.length > 0 && (view?.id === runId ? view.board : !completed && !candidate));
  const loadingTracks = !previewFailed && stageFile?.id === fileId && !!stageFile?.preparing;
  const loadingCut = !!fileId && !file && !!stageFile && !previewFailed && !loadingTracks;
  const loadingPreview = loadingCut || loadingTracks;
  const reviews=(completed || candidate) && file?speechWarnings(file,run.usage):[];
  const deliverable=deliveryState(run,file)==="ready";
  const recordType = deliverable && recordingType(Boolean(file.tracks?.length));
  const showActivity = running && (!managed || connection==="online");
  const status = !run ? "" : running ? (managed && connection==="offline" ? t("正在重连，显示上次同步的进度","Reconnecting · last confirmed progress") :
    managed && connection==="syncing" ? t("正在同步制作进度","Syncing production progress") :
    hold?.wait ? t("等待上一步完成…", "Waiting for the previous step…") : productionPhase(run, session, zh))
    : paused && run.usage.awaitingShots ? t("已保存所选画面，请选择下一镜","Selection saved. Choose the next shot.")
    : paused ? (run.errorCode ? animationMessage(run.errorCode, zh, run.usage) : run.busy ? t("当前步骤结束后暂停", "Pausing after this step") : t("已暂停", "Paused"))
    : run.status === "waiting_input" ? t("等待你的回复", "Waiting for your reply")
    : candidate ? t("候选版待确认","Review candidate")
    : run.status === "completed" && reviews.length ? t("旁白待复听","Listen to flagged speech")
    : completed && !file ? (previewFailed ? t("制作完成，预览加载失败","Production complete · preview unavailable") : t("制作完成，正在加载预览","Production complete · loading preview"))
    : completed ? (deliverable?t("可交付","Ready"):t("检查交付素材","Checking media")) : animationMessage(run.errorCode, zh);


  const canMix = completed && !run.pendingEdit && file?.mode === "scenes";
  const frameEnabled=completed && !run.pendingEdit && !file?.mediaError && !!file?.preview && (canMix || file.mode==="svg");
  const imageTag=canMix && readMention(input.trimStart());
  const imageKey=imageTag && mentionedImage(file.scenes[imageTag.index-1],imageTag.slot);
  // Only hide a chip inserted from the asset picker. An @reference being
  // typed must stay editable, including its slot and the next digit.
  const chipPrefix=imageTag && mention?.runId===runId && input.startsWith(`${mention.tag} `) ? `${mention.tag} ` : "";
  const draftCopy=input.slice(chipPrefix.length);
  const needsImageTarget=!!chipPrefix && (!editIndex || selection.length!==1);
  function removeImageChip() {
    if (!chipPrefix) return;
    setInput(value=>value.startsWith(chipPrefix)?value.slice(chipPrefix.length):value);
    rememberMention(null);
  }
  function editFullFilm() {
    removeImageChip();
    selectShot(null);setMulti(false);
  }
  const canSubmit=!needsImageTarget && !!draftCopy.trim() && input.length<=2000 && !recording && !sending && !candidate && !run?.pendingEdit && !running && !paused;
  const placeholder=chipPrefix?t("想怎样修改这张图？","How should this image change?"):frame && canMix?t("描述这一镜的画面或旁白修改…","Describe changes to this shot’s visuals or narration…"):frame?t("想调整这一帧的哪里？","What should change in this frame?"):
    running?t("可以先写下下一步修改…","Draft the next edit…"):run?.status==="waiting_input"?t("回复导演…","Reply to the director…"):
    canMix && editIndex?t("描述画面修改，或输入「旁白改为…」","Describe visual edits or type “Change narration to…”"):
    canMix?t("例如，结尾加一句旁白「下期见」","Try “Add a line at the end: See you next time”"):t("输入修改要求或继续创作…","Describe a change or continue creating…");
  const frameIssue=!frame?null:!frameEnabled || frame.runId!==runId || frame.fileId!==fileId || frame.revision!==run.revision || frame.invalid
    ? t("此帧已失效，请重新定位","Frame unavailable. Seek again.")
    : frame.locked?t("此镜已锁定，请先解锁","Unlock this shot before editing"):null;
  function referenceFrame(time,focus=false) {
    if (time==null) {setFrame(null);return;}
    setHold(current=>current?.code==="ANIMATION_FRAME_PENDING"?null:current);
    if (!frameEnabled || sending || recording || readMention(input.trim())) return;
    if (multi || selection.length>1) {
      if (!focus) return;
      setMulti(false);
    }
    const shot=canMix?frameScene(file.scenes,time,duration):null;
    const context={time,index:shot?.index || 1,shotId:shot?.shotId,locked:shot?.locked,runId,fileId,revision:run.revision};
    if (canMix && !shot) context.invalid=true;
    else if (canMix) {
      try {
        const part=JSON.parse(file.sources[`scenes/${shot.index}.json`]);
        context.transition=sourcePosition(shot,part,time).transition;
        context.invalid=!shot.ready || (context.transition && shot.index>1 && !file.sources[`scenes/${shot.index-1}.json`]);
      } catch {context.invalid=true;}
    } else context.invalid=!file.sources?.["animation.svg"];
    setSelection([]);setEditIndex(null);setFrame(context);
    if (shot && !mediaBusy && !dirty) setMixIndex(shot.index-1);
    if (focus) {
      closePanel();setCollapsed(false);setMobilePreview(false);
      requestAnimationFrame(()=>editor.current?.focus());
    }
  }
  function locateFrame() {
    closePanel();setMobilePreview(true);setView({id:runId,fileId,board:false,time:frame.time});
    player.current?.seek(frame.time,true);
  }
  const canRetake=paused && !run.usage.artPlanning && !file?.illustration && !run.busy && !pendingCost && !run.pendingEdit && !run.usage.timing && file?.mode==="scenes" &&
    !["revoice","nativeBackfill"].includes(run.usage.operation) && (!run.usage.scoped || run.usage.operation==="productionEdit");
  const gaps=run?.usage?.artPlanning || file?.illustration?[]:fillableShots(run,file);
  const fill=gaps.length?{
    shots:gaps,selected:gaps.filter(s=>selection.includes(s.shotId)),
    disabled:sending || recording || rendering || !!workingDraft || !!conflict || !!hold?.wait,
  }:null;
  function startFill(shots) {
    return command("fillShots",{shotIds:shots.map(s=>s.shotId)});
  }
  const canSelect=canMix || canRetake || !!fill;
  const previewScenes=!fill && !run?.usage.pendingVisuals?.length?stageFile?.scenes:stageFile?.scenes?.map(scene=>{
    const pending=!completed && !candidate && run.usage.pendingVisuals?.includes(scene.index);
    if (fill?.shots.includes(scene)) return {...scene,ready:false,fillable:true};
    return pending?{...scene,ready:false,pending:true}:scene;
  });
  async function stageRetakes() {
    if (!canRetake || !selectedShots.length || selectedShots.some(s=>!s.ready || s.locked)) return;
    const indices=selectedShots.map(s=>s.index).join(", ");
    if (!await ask(t(`第 ${indices} 镜按原分镜重绘，保留其他已完成画面、配音、字幕和配乐。先列出新版的全部待办，再确认费用。现在不会调用模型。`,`Redraw shots ${indices} using the approved board. Keep other finished artwork, voices, captions and music. Review all pending work and pricing before resuming. No model call now.`),t("重绘已选镜头","Redraw selected shots"))) return;
    const first=selectedShots[0];
    return command("stageEdit",{redraw:selectedShots.map(s=>s.shotId),shotId:first.shotId,base:first.description,description:first.description,nonce:requestKey()});
  }
  async function reviewLane(laneEdit,start,note) {
    if (dirty || unsavedShots || mediaBusy || sending || recording || !canMix) return;
    if (laneEdit.lane==="voice" && ["start","end"].includes(laneEdit.edge)) {
      if (!await ask(t("裁剪会移除这段录音的一部分，可能造成掉字。请先试听，原版录音会保留。","Trimming may remove spoken words. Listen before applying; the original is kept."),t("确认剪辑人声","Trim narration"),t("预览","Preview"))) return;
      laneEdit={...laneEdit,confirmSpeech:true};
    }
    setHold(null);setCutReview({laneEdit,start,note,cursor:{sessionId,runId,steps,revision:run.revision}});
  }
  async function spliceShot(shot,kind,clock) {
    if (!canMix || dirty || unsavedShots || mediaBusy || sending || recording) return;
    const next=file.scenes[shot.index],split=kind==="split";
    const at=Number((clock-shot.start).toFixed(3));
    const warning=split?splitWarning(shot,at):(!next || next.locked || next.captionsLocked)?"ANIMATION_EDIT_CONFLICT":null;
    if (warning && warning!=="ANIMATION_CUT_SPEECH") return setHold({code:warning});
    const speech=!!file.speechAsset || warning==="ANIMATION_CUT_SPEECH";
    if (split && speech && !await ask(file.speechAsset?t("整轨录音保持原位，不会跟随新镜头单独移动。","The full narration stays intact at its original position."):t("切点位于人声中间。两段会继续引用同一录音，不截尾。重排后可能出现半句话，建议先预览。","This cuts through speech. Both clips keep the original audio; moving them may interrupt a sentence."),t("确认配音切点","Review speech cut"),t("继续预览","Preview"))) return;
    const splice=split?{kind,shotId:shot.shotId,at,confirmSpeech:speech}:{kind,shotId:shot.shotId,next:next.shotId};
    const note=split?t(`第 ${shot.index} 镜 · ${at}s 处拆分`,`Split shot ${shot.index} at ${at}s`):t(`合并第 ${shot.index}、${next.index} 镜`,`Join shots ${shot.index} and ${next.index}`);
    setHold(null);setCutReview({splice,start:split?clock:next.start,note,cursor:{sessionId,runId,steps,revision:run.revision}});
  }
  function reviewTimeline(edit) {
    if (dirty || unsavedShots || mediaBusy || sending || !canMix) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    const conflict=arrangementConflict(file.scenes,edit.rows,file.speechAsset);
    if (conflict) {setHold({code:conflict});return;}
    setHold(null);
    setCutReview({...edit,cursor:{sessionId,runId,steps,revision:run.revision}});
  }
  function changeTrackLevel(lane,value) {
    if (!canMix || sending || recording || mediaBusy || file.locks?.includes(lane)) return;
    if (mixerRef.current?.id===file.id) return mixerRef.current.setLevel(lane,value);
    pendingLevel.current={id:file.id,lane,value};
    setMixTarget({lane,fromRail:true});
    setMixOpen(file.id);
  }
  const openMixer = (index, lane, target) => {
    if (!canMix || recording) return;
    if (index && !mediaBusy) setMixIndex(index - 1);
    if (lane==="voice" && target?.fromTimeline && !dirty && !unsavedShots && !file.speechAsset && file.scenes[index-1]?.narration?.trim()) {
      showVoices({index,at:target.time});return;
    }
    if(file?.illustration && index && ["image","references"].includes(lane)) {
      const source=file.sources?.[`scenes/${index}.json`];
      const pieces=source && JSON.parse(source).pieces;
      const local=(target?.time ?? player.current?.time() ?? 0)-file.scenes[index-1].start;
      let end=0;
      const part=pieces?.findIndex(p=>(end+=p.length)>local+.00001);
      target={...target,part:part>=0?part:0};
    }
    setMixTarget(lane ? { ...target,lane,index } : null);
    setMixOpen(file.id); setTab("mix");
  };
  async function endProduction() {
    const visual=run.progress?.ready ?? scenes.filter(s=>s.ready).length;
    const takes=run.progress?.spoken ?? scenes.filter(s=>s.voiceId).length;
    const missing=run.usage.speech && !file?.speechAsset && !run.progress?.fullTrack?scenes.filter(s=>s.narration && !s.voiceId && !s.voiced && (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId))).length:0;
    const saved=session.kind==="svg"?t("已保存的矢量文件会保留。","Saved SVG files will be kept."):
      t(`保留已保存的 ${visual} 个画面和 ${takes} 段逐镜旁白。`,`Keep ${visual} saved visuals and ${takes} shot recordings.`);
    const remaining=missing?t(`剩余 ${missing} 段旁白不会继续录制。`,`The remaining ${missing} voice clips will not be recorded.`):"";
    const held=pendingCost?t(`放弃本步未结算的结果，不扣这 ${pendingCost} 积分。`,`Discard the unsettled result without charging these ${pendingCost} credits.`):"";
    const revision=run.pendingEdit?t("已暂存但尚未应用的修订会被舍弃。","The unapplied revision will be discarded."):"";
    const timing=run.usage.timing?t("待调整的录音尚未写入时间轴。","The take awaiting timing is not on the timeline."):"";
    if (await ask([saved,remaining,held,revision,timing,t("已发出的请求可能结算。结束本轮不会把未完成的影片标成可交付。","Requests already sent may settle. An unfinished film will not be marked ready.")].filter(Boolean).join("\n"),t("结束本轮？","End production?"),t("结束并保留","End and keep"),t("返回继续制作","Keep editing"))) return command("cancel");
  }
  function switchView(nextBoard) {
    // Changing views is navigation, not a new edit target. Only an explicit
    // selection on the board should replace a paused-frame reference.
    const time=frame && !frameIssue ? frame.time : player.current?.time() ?? (view?.id===runId ? view.time : 0);
    setView({id:runId,fileId,board:nextBoard,time});
    closePanel();
  }
  const mobileViews={reference:frame && frameClock(frame.time),active:board?"board":"canvas",
    leave:()=>{player.current?.pause();closePanel();},
    items:[
      {id:"canvas",title:t("画布","Canvas"),disabled:pendingScript || !file?.preview,open:()=>switchView(false)},
      ...(session.kind==="html"?[{id:"board",title:t("分镜","Board"),open:()=>switchView(true)}]:[]),
    ]};
  const checkingApproval=hold?.approval && hold.wait;
  const saveState=sending || checkingApproval?t("正在处理…","Working…"):hold?.code?t("请检查最新操作","Check last action"):run?.pendingEdit?t("修订待确认","Revision pending"):dirty || unsavedShots?null:t("已保存","Saved");
  const actions=<div className="an-header-actions">
    {saveState && <span>{saveState}</span>}
    {pendingScript && editable && <button type="button" className="an-header-export" disabled={sending} onClick={reviewPrice}>{t("核价与确认","Review & approve")}</button>}
    {deliverable && file.mode!=="legacy" && <button type="button" className="an-header-share" aria-label={t("分享","Share")} aria-haspopup="dialog" disabled={sending || recording} onClick={()=>setShareTarget({runId,version:run.version})}><Share2 size={15}/><span>{t("分享","Share")}</span></button>}
  </div>;
  const reviewing=pendingScript && !run.pendingEdit;
  const panelTabs=["voice","music","effects","captions",...(canMix && file.illustration?[]:["style"])];
  const tools=reviewing?[...panelTabs,"settings"]:canMix?["assets",...panelTabs,"settings"]:["settings"];
  const lanes={assets:"references",voice:"voice",music:"music",effects:"effects",captions:"text"};
  const mixing=canMix && mixOpen===file.id && tab==="mix";
  const styling=canMix && styleDraft?.fileId===file.id && !!director;
  const showPanel=tab==="settings" || (tab==="code" && !!file?.sources) || (reviewing && panelTabs.includes(tab)) || (styling && tab==="style");
  const showingUsage=tab==="usage" && !!run;
  const activeTool=mixing?mixerSection(mixTarget?.lane):showingUsage?"settings":showPanel?tab:"";
  const hasDraft=editable && (dirty || unsavedShots);
  const draftBusy=recording || sending || mediaBusy;
  const checkBoard=unsavedShots && !!planProblem(history.rows,!pendingScript);
  function returnToDraft() {
    if (draftBusy) return;
    setMobilePreview(true);
    if (dirty && !checkBoard) setTab("mix");
    else switchView(true);
  }
  const draftMenu={zh,version:pendingScript?null:run?.version,disabled:draftBusy,edit:returnToDraft,
    blocked:checkBoard || !!(dirty && mixState.blocked),save:pendingScript?null:()=>{
      if (draftBusy || checkBoard) return;
      returnToDraft();
      if (dirty) mixerRef.current?.save();
      else edits?.save();
    }};
  const styleBlocked=!!file?.illustration || !director || sending || mediaBusy || dirty || unsavedShots || !!frameIssue;
  const directorProps={zh,models,director,change:changeDirector,disabled:!run || sending || running || !!pendingCost || run?.busy || !!run?.pendingEdit || !!run?.usage.timing || candidate || (paused && run.usage.operation==="revoice") || recording || !models.length};
  const approval=reviewing && approvalPicks?.runId===runId?approvalPicks:null;
  const focusShots=canMix && frame && !frameIssue?[file.scenes[frame.index-1]]:selectedShots;
  const voiceName=reviewing?approval?.voice:canMix?narrationLabel(focusShots.length?focusShots:file.scenes,catalog?.voices,file.speechAsset,zh):null;
  // A script approval can override the preset that started the run.
  const filmStyle=file?.styleId && file.styleId!=="custom"?file.styleId:director?.styles?.find(item=>file?.style===styleBrief(item))?.id ?? run?.usage.style;
  const shotStyles=new Set(focusShots.map(shot=>shot && Object.hasOwn(shot,"styleTemplate")?shot.styleTemplate?.id || "custom":filmStyle));
  const savedStyle=shotStyles.size>1?"mixed":shotStyles.size?[...shotStyles][0]:filmStyle;
  const styleId=activeTool==="style" && styling ? styleDraft.style ?? savedStyle : savedStyle;
  const stylePick=director?.styles?.find(item=>item.id===styleId);
  const styleName=reviewing?approval?.style:stylePick?t(stylePick.zh,stylePick.en):styleId==="mixed"?t("多种风格","Mixed styles"):
    styleId==="custom"?t("自定义","Custom"):styleId?.startsWith("film:")?t("同款风格","Film style"):null;
  const savedImages=canMix && (frame?.shotId || (editIndex && selection.length===1))?mentionRows(file.scenes,zh):[];
  function insertImage({tag}) {
    if (frame) selectShot(frame.index);
    rememberMention({runId,tag});
    setInput(value=>{
      const prompt=value.trimStart().replace(/^@(?:分镜|scene)\s*\d+\s*[:：,，]?\s*/i,"");
      const prior=readMention(prompt);
      return `${tag} ${prompt.slice(prior?.tag.length || 0)}`;
    });
    requestAnimationFrame(()=>editor.current?.focus());
  }
  function pickReference(index) {
    const shot=file?.scenes?.[index-1];
    if (!canMix || !shot?.ready || !shot.shotId || shot.locked || unsavedShots || recording || sending || mediaBusy) return;
    setMulti(false);selectShot(index);
    closePanel();setCollapsed(false);setMobilePreview(false);
    const time=shot.start;
    if (!board) player.current?.seek(time);
    else setView({id:runId,fileId,board:true,time});
    requestAnimationFrame(()=>editor.current?.focus({preventScroll:true}));
  }
  function pickVoice() {
    if (frameIssue) return;
    return openTool(activeTool==="voice"?null:"voice");
  }
  function openTool(id) {
    if(!id) return closePanel();
    if(recording || !tools.includes(id)) return;
    if(id==="settings" || reviewing) return setTab(id);
    if(!canMix || sending || mediaBusy) return;
    if(id==="style") {
      if(styleBlocked) return;
      if(styleDraft?.fileId!==file.id) setStyleDraft({fileId:file.id,initial:""});
      setTab("style");
      return;
    }
    // The mobile inspector overlays either workspace. Return to its opener on close.
    openMixer(editIndex || (frame && !frameIssue && frame.index) || Math.min(mixIndex+1,file.scenes.length),lanes[id],{fromRail:true});
  }
  return <AnimationWorkspace tool={activeTool} closeTool={closePanel} views={mobileViews} actions={actions} {...{ zh, mobilePreview, setMobilePreview }} kind={session.kind} title={session.name} version={run?.version} collapsed={collapsed} setCollapsed={setCollapsed} locked={recording}
    illustrated={!!(file?.illustration || run?.usage?.illustration)}
    onProjects={projects.show} projectsOpen={projects.open} projectsDisabled={sending || mediaBusy || !!conflict}>
    {projects.open && <VideoProjectManager {...{ projects, router, zh, session, run, deliverable }} account={catalog?.account}
      draftPending={!!(dirty || unsavedShots || workingDraft)} legacy={file?.mode === "legacy"} disabled={sending || mediaBusy || !!hold?.wait}
      onRename={(name, revision) => setSnapshot(prev => prev?.session.id === session.id && prev.session.revision === session.revision
        ? { ...prev, session: { ...prev.session, name, revision } } : prev)} />}
    {decision}
    {shareTarget && <VideoShareDialog key={shareTarget.runId} {...shareTarget} sessionId={sessionId} steps={steps} name={session.name} zh={zh} canPublish={session.kind==="html"}
      onClose={()=>setShareTarget(null)} onChange={share=>command("feedback",{runId:shareTarget.runId,share})} />}
    {shelf && <TemplateDialog revision styles={director?.styles} value={styleId} kind={session.kind} zh={zh} onClose={()=>showShelf(false)} onChange={styleKey=>{
      showShelf(false);
      if (session.kind==="svg") {
        const pick=director?.styles?.find(item=>item.id===styleKey);
        const instruction=pick?styleBrief(pick):t("根据主题重新设计","Redesign for this topic");
        const note=t(`仅调整矢量动效风格，保留原图形主题与节奏：${instruction}`,`Change only the vector style, keeping the subject and timing: ${instruction}`);
        if (input.length+note.length+1>2000) {setHold({code:"ANIMATION_STYLE_SPACE"});return;}
        setInput(current=>[current,note].filter(Boolean).join("\n"));
        setCollapsed(false);setMobilePreview(false);return;
      }
      if(canMix && !styleBlocked) {
        setStyleDraft({fileId:file.id,initial:"",initialId:styleKey,style:styleKey,key:requestKey()});
        setTab("style");
      }
    }}/>}
    {designOpen && run && <DesignLock initial={run.usage.design} zh={zh} busy={sending} close={()=>showDesign(false)} submit={async design=>{
      if (await command("design",{design,revision:run.revision})) showDesign(false);
    }}/>}
    {chatEdit && canMix && chatEdit.runId===runId && <ChatShotEdit {...{file,run,zh,catalog,director}} intent={chatEdit} busy={sending} error={hold?.code} close={()=>{setChatEdit(null);setHold(null);}} submit={submitChatEdit}/>}
    {workingDraft && <ShotRevision draft={workingDraft} update={stageDraft} busy={sending} error={hold?.code} zh={zh} close={()=>{stageDraft(null);observe(null);setHold(null);}} save={data=>command("stageEdit",data)}/>}
    {cutReview && <TimelineReview edit={cutReview} session={session} zh={zh} busy={sending} error={hold?.code} close={()=>setCutReview(null)} apply={cutReview.legacy?()=>command("legacyCopy"):cutReview.mix?null:()=>command("arrange",{...(cutReview.laneEdit?{laneEdit:cutReview.laneEdit}:cutReview.splice?{splice:cutReview.splice}:{rows:cutReview.rows}),revision:cutReview.cursor.revision})}/>}
    {versionViewer && <VersionViewer {...{session,zh}} initial={versionViewer.version} initialTime={versionViewer.time} auditionId={versionViewer.shotId} activeVersion={run.version} latest={(candidate || completed) && file ? {...file,width,height,duration,ratio:session.ratio}:null} versions={snapshot.versions} close={()=>showVersion(null)} restore={!candidate && !running && !paused && run.status!=="waiting_input" && !sending ? v=>{showVersion(null); send(t(`恢复第 ${v} 版`,`Restore V${v}`),{restore:v});}:null}/>}
    {vector && file && <VectorEditor {...{file,session,run,zh}} busy={sending} initial={editIndex} close={()=>showVector(false)} save={args=>command("vector",args)}/>}
    {reframe && file && <ReframeDialog {...{file,session,run,zh}} busy={sending} initial={editIndex} close={()=>showFrame(false)} save={args=>command("reframe",args)}/>}
    {voiceCenter && file && <VoiceCenter key={runId} {...{file,run,sessionId,zh,catalog}} initialVoice={voiceCenter.initialVoice} correction={voiceCenter.correction} current={voiceCenter.index || editIndex} at={voiceCenter.at} openMedia={canMix?(index,lane)=>{
      showVoices(false);selectShot(index);setMobilePreview(true);openMixer(index,lane);
    }:null} preferredScope={voiceCenter.scope} initialShots={selection} close={()=>showVoices(false)} busy={sending} refresh={()=>refreshCatalog(v=>v+1)} submit={async(action,data)=>{
      const ok=await command(action,data);
      if (ok && voiceCenter.chatInput && action==="narrate") setInput(current=>current===voiceCenter.chatInput?"":current);
      return ok;
    }}/>}
    {conflict && <Modal label={t("检测到其他修改","Project changed")} className="ad-confirm" onClose={()=>setConflict(null)}>
      <h2>{t("其他窗口更新了工程","Another window updated this project")}</h2>
      <p>{t(`当前为 V${run.version}，云端为 V${conflict.run.version}。载入云端版本会放弃当前编辑区的修改。`,`Current version: V${run.version}. Cloud version: V${conflict.run.version}. Loading the cloud version discards your current edits.`)}</p>
      <footer><button type="button" onClick={()=>setConflict(null)}>{t("保留本地草稿","Keep local draft")}</button><button type="button" onClick={()=>adoptLatest(conflict)}>{t("载入已保存版本","Load saved version")}</button></footer>
    </Modal>}
    <ToolRail zh={zh} active={activeTool} tools={tools} locked={recording} choose={openTool}
      disabled={canMix?[...(mediaBusy || sending?Object.keys(lanes):[]),...(styleBlocked?["style"]:[])]:[]}/>
    <Inspector active={activeTool} close={closePanel} zh={zh} mixing={mixing} scrollKey={showingUsage}
      navigation={activeTool==="settings" && run && <SettingsPages zh={zh} page={tab} choose={setTab}/>}>
      {activeTool==="code" && <AnimationSource key={file.id} sources={file.sources} zh={zh}/>}
      <div ref={setReviewHost} hidden={!reviewing}/>
      {styling && <div hidden={activeTool!=="style"}>
        <StyleRevision key={styleDraft.key || file.id} initial={styleDraft.initial} initialId={styleDraft.initialId} disabled={styleBlocked} zh={zh} styles={director.styles} selected={focusShots} scenes={file.scenes}
          onStyle={style=>setStyleDraft(prev=>prev && prev.style!==style?{...prev,style}:prev)} close={()=>{setStyleDraft(null);closePanel();}} apply={(items,text,appearance)=>{
          command("message",{text,...appearance,shotIds:items.map(s=>s.shotId),revision:run.revision,restyle:true,background});
        }}/>
      </div>}
      {canMix && mixOpen===file.id && <div className="vs-mix" hidden={!mixing}>
        <AnimationMixer ratio={session.ratio} saveArt={args=>command("artEdit",{...args,revision:run.revision})} ref={attachMixer} library={catalog?.voices} refreshVoices={()=>refreshCatalog(v=>v+1)} onListen={()=>player.current?.pause()}
          openVoices={(index,initialVoice)=>showVoices({index,initialVoice,at:frame?.index===index?frame.time:undefined})} combined={unsavedShots} height={height} locate={use=>{
          selectShot(use.index+1);
          const scene=file.scenes[use.index];
          const part=use.panel!=null && JSON.parse(file.sources[`scenes/${scene.index}.json`]);
          const offset=part?part.pieces.slice(0,use.panel).reduce((n,p)=>n+p.length,0):use.start || 0;
          player.current?.seek(scene.start+offset);
          openMixer(scene.index,use.lane || (use.layerId?"layer":"image"),use.layerId?{layerId:use.layerId}:{time:scene.start+offset});
        }} correctVoice={!unsavedShots?(index,correction,initialVoice)=>showVoices({index,scope:"shot",correction,initialVoice}):null} recovered={recovery?.id===file.id?recovery.mix:null} playhead={()=>player.current?.time() ?? file.scenes[mixIndex]?.start ?? 0} review={(mix,index)=>{
          if (unsavedShots && planProblem(history.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
          const rows=unsavedShots?history.rows:null;
          const focus=rows?Math.max(0,rows.findIndex(row=>row.shotId===file.scenes[index].shotId)):index;
          const start=rows?planSeconds(rows.slice(0,focus)):file.scenes[index].start;
          setHold(null);setCutReview({mix:rows?{...mix,rows}:mix,start,note:rows?t("分镜与混剪一起预览","Combined board and mix"):file.scenes[index].title,cursor:{sessionId,runId,steps,revision:run.revision}});
        }} width={width} seek={(i,time)=>{ selectShot(i+1); setMobilePreview(true); setView({id:runId,board:false,fileId:file.id,time:file.scenes[i].start+time}); setTab("preview"); player.current?.seek(file.scenes[i].start+time); }} targetLane={mixTarget} index={Math.min(mixIndex, file.scenes.length - 1)} setIndex={i=>{selectShot(i+1); player.current?.seek(file.scenes[i].start);}} key={recovery?.id===file.id?recovery.key:file.id} sessionId={sessionId} runId={runId} usage={run.usage} file={file} zh={zh} save={mix => command("mix", {...mix,revision:run.revision})} disabled={sending} onState={setMixState} active={mixing} />
      </div>}
      {showingUsage && pageVisible && <AnimationStatement exportRevision={exportRevision} key={run.id} url={snapshotUrl(sessionId)} run={run} zh={zh}/>}
      <div hidden={tab!=="settings"} className="vs-settings">
        <section className="vs-setting-group">
          <h3>{t("导演模型", "Director model")}</h3>
          <DirectorChoice {...directorProps}/>
          {catalog && !models.length && <button type="button" className="vs-setting-action" onClick={()=>refreshCatalog(v=>v+1)}>{t("重新加载模型", "Reload models")}</button>}
          {paused && run.usage.operation==="revoice" ? <small>{t("当前只换声，不调用画面导演。", "Voice-only pass. No visual director is called.")}</small> :
            running ? <small>{t("暂停后可更换模型", "Pause to switch models")}</small> : director && <DirectorRates zh={zh} model={director} next={completed && director.id!==run.channel}/>}
          {run && <DesignEntry zh={zh} design={run.usage.design} open={()=>showDesign(true)}
            disabled={running || candidate || sending || recording || !!pendingCost || run.busy || !!run.pendingEdit || !!run.usage.timing || !["paused","completed","waiting_input"].includes(run.status)}/>}
        </section>
        {completed && file?.mode==="legacy" && <div className="an-script-note">
          <p>{t("旧版工程保留原始预览与下载。可尝试将简单 GSAP 时间轴转为一个可拆分的镜头。复杂脚本不能无损迁移。","Original preview and download stay available. Simple GSAP timelines can be converted to an editable shot; complex scripts cannot be migrated losslessly.")}</p>
          <button type="button" className="text-primary" disabled={sending || recording} onClick={()=>{
            setHold(null);setCutReview({legacy:true,start:0,cursor:{sessionId,runId,steps,revision:run.revision}});
          }}>{t("预览升级副本 · 免费","Preview upgrade · free")}</button>
        </div>}
        {completed && file?.mode==="svg" && <section className="vs-setting-group">
          <h3>{t("矢量动画", "Vector animation")}</h3>
          <button type="button" className="vs-setting-action" disabled={sending || recording} onClick={()=>showVector(true)}>{t("编辑矢量动效", "Edit vector motion")}</button>
          <details><summary className="vs-setting-link"><span>{t("添加讲解", "Add narration")}</span><ChevronDown className="vs-fold-icon" size={16}/></summary>
            <textarea rows={3} maxLength={400} aria-label={t("讲解文案", "Voice script")} placeholder={t("写下解说词，保留原 SVG", "Enter narration, keep the SVG")} value={voiceCopy} onChange={e=>setVoiceCopy(e.target.value)}/>
            <button type="button" className="vs-setting-action" disabled={sending || recording || !voiceCopy.trim()} onClick={()=>command("vectorCopy")}>{t("创建 HTML 副本后选音色 · 免费复制", "Copy to HTML, then choose voice · free copy")}</button>
          </details>
        </section>}
        {(paused || run?.status==="waiting_input") && !run.busy && !pendingCost && !run.pendingEdit && !run.usage.timing && <ProductionLimits key={`${run.id}:${run.revision}`} run={run} zh={zh} busy={sending} ready={serverProduction(catalog)} save={args=>command("limits",args)}/>}
      </div>
    </Inspector>
    <section className="an-chat" aria-label={t("创作对话","Creative chat")}>
      <h1 className="an-heading">{t("创作对话", "Creative chat")}<small>{session.ratio} · {run?.progress?.duration ?? duration}s</small></h1>
      <div className="an-messages" ref={messages} onPlayCapture={candidate?e=>{
        stopTakes(e.target);
        if (!e.target.closest(".vs-shot-audition")) player.current?.pause();
      }:undefined} onScroll={e=>{const n=e.currentTarget; follow.current=n.scrollHeight-n.scrollTop-n.clientHeight<64;}} aria-live="polite">
        {historyLog.groups.map(message => message.events ? <ProductionLog key={message.id} log={message} zh={zh} labels={TOOL_LABELS}/> : <article key={message.id} data-user={message.role === "user"}>
          {message.frameTime!=null && <time className="vs-frame-history"><ScanLine size={13}/>{frameClock(message.frameTime)}{message.scene && t(` · 第 ${message.scene} 镜`,` · Shot ${message.scene}`)}</time>}
          {message.frameTime==null && message.scene && <p className="mb-1 text-xs text-secondary-text">{t(`第 ${[message.scene].flat().join("、")} 镜`, `Scene ${[message.scene].flat().join(", ")}`)}{message.imageFrom && ` · ${imageMention(message.imageFrom,message.imageSlot,zh)}`}</p>}
          <DirectorMessage message={message} zh={zh}/>
          {message.role === "user" && <LocalTime at={message.at} date className="vs-message-time"/>}
          {message.plan && !(pendingScript && message===last) && <ScriptOutline plan={message.plan} zh={zh} estimate={message.estimate} autoApproved={message.autoApproved} voiceSteps={!message.sound?message.voiceSteps:0}
            onBoard={message.plan===plan && !recording ? ()=>{switchView(true);setMobilePreview(true);} : null}/>}
          {!message.plan && message.estimate && !(pendingScript && message === last) && <p className="mt-2 text-xs text-secondary-text">{t(`后续制作约 ${[...new Set(message.estimate)].join("–")} 积分，按实际用量结算，非上限。`, `Est. ${[...new Set(message.estimate)].join("–")} more credits. Not a cap.`)} {message.autoApproved && t("已自动确认", "Auto-approved")}</p>}
          {!message.plan && message.voiceSteps > 0 && !message.sound && <p className="mt-1 text-xs text-secondary-text">{t(`含 ${message.voiceSteps} 段解说，录制前请核对音色与积分。`, `Includes ${message.voiceSteps} narration clips. Check the voice and price before recording.`)}</p>}
          {message.threshold && <p className="mt-2 text-xs text-secondary-text">{t(`本版已达到 ${message.threshold} 积分暂停线，继续后不再自动暂停。`, `Reached ${message.threshold} credits. Resuming clears the threshold.`)}</p>}

        </article>)}
        {run?.usage.frameRef && <div className="vs-frame-receipt" role="status"><ScanLine size={14}/><span>{frameClock(run.usage.frameRef.time)} · {run.usage.frameRef.mode==="image"?t("已使用画面与源码","Still and source used"):run.usage.frameRef.mode==="source"?t("未传画面，使用时间与源码","No still sent; time and source used"):t("正在准备参考画面…","Preparing frame…")}</span></div>}
        {run && !candidate && !(pendingScript && !suggesting && !run.pendingEdit) && <ProductionCard {...{file,run,session,zh,status,fill,startFill,previewFailed}} timing={historyLog.timing} disabled={sending || recording || rendering}
          preview={time=>{setMobilePreview(true);setTab("preview");setView({id:runId,board:false,fileId:file.id,time});playNow({id:file.id,time});}}
          review={()=>{setMobilePreview(true);setTab("preview");setView({id:runId,board:true});}}
          resolveTiming={async choice=>{
            if (choice==="retry" && !await ask(t("放弃的录音已结算，不自动退款。之后可更换音色或语速，继续制作需再次确认。","The settled take will not be refunded. Choose a different voice or speed before recording again."))) return;
            command("timing",{choice,revision:run.revision});
          }}
          pause={()=>command("pause")} resume={()=>command("resume")} retry={()=>setReload(n=>n+1)} changeVoice={()=>showVoices(true)}
          voices={catalog?.voices}/>}
        {run && <ProductionSpend run={run} summary={creditSummary} zh={zh} active={showingUsage}
          open={()=>setTab(showingUsage?"preview":"usage")}/>}
        {run?.pendingEdit && <PendingRevision {...{run,file,zh}} busy={sending} resolve={apply=>command("resolveEdit",{nonce:run.pendingEdit.nonce,revision:run.revision,apply})}/>}
        {!run?.pendingEdit && pendingScript && <ScriptApproval ratio={session.ratio} {...{catalog,refreshCatalog,checkingApproval}} onPicks={setApprovalPicks} openBoard={()=>{switchView(true);setMobilePreview(true);}} panel={activeTool} openPanel={openTool} host={reviewHost} summaryRef={approvalSummary} key={last.id} {...{sessionId,run}} question={{...last,plan:{...last.plan,scenes}}} revision={run.revision} intent={directBrief(session.messages[0]?.text)} channel={run.channel} narration={narration} send={send} sending={sending || suggesting || checkingApproval} zh={zh} />}
        {canMix && !run.usage.speech && missing > 0 && <div className="an-script-note">
          <p>{t(`本版含 ${missing} 段未配音文稿，可按需增加旁白`, `${missing} unvoiced lines. Add speech if desired`)}</p>
          {file.voiceSuggestion && file.voiceSuggestion.label!==file.voiceSuggestion.id && <p>{t(`已保留建议音色「${file.voiceSuggestion.label}」，尚未授权录制。`,`Suggested voice: ${file.voiceSuggestion.label}. No recording authorized.`)}</p>}
          <button type="button" disabled={sending || recording || mediaBusy} onClick={() => showVoices({scope:"missing"})}>{t("在声音中心补录 →", "Record missing narration →")}</button>
        </div>}
        {!!reviews.length && <ReviewTakes key={runId} {...{reviews,file,zh}} disabled={sending || recording || !!file.mediaError} replace={!candidate?index=>{selectShot(index);showVoices({index,scope:"shot"});}:null}
          confirm={shotId=>command("heard",{revision:run.revision,shotId,confirmed:true})}/>}
        {candidate && <div className="an-script-note vs-candidate">
          {!!run.usage.reusedShots?.length && <p>{t(`第 ${run.usage.reusedShots.join("、")} 镜已复用试听，未重复扣费。`,`Shots ${run.usage.reusedShots.join(", ")} use saved samples at no extra charge.`)}</p>}
          {loadingTake ? <strong role="status"><LoaderCircle className="animate-spin" size={15}/>{t("正在载入换声片段…","Loading voice clips…")}</strong> :
            auditionScene ? <ShotAudition key={fileId} ref={auditionPlayer} scene={auditionScene} shots={auditionShots}
            choose={focusTake} onStart={()=>focusTake(auditionScene)} file={auditionFile} zh={zh}/> :
            <strong>{run.usage.frameRef?.unchanged?t("模型返回了相同的画面，未重复自查","Artwork unchanged. No extra review was run."):t("预览候选版，再决定是否应用","Review the candidate before applying")}</strong>}
          <p>{t(`原版已保留。已消耗 ${run.usage.credits} 积分，放弃不退款。`,`Original preserved. ${run.usage.credits} credits used; discarding does not refund them.`)}</p>
          <div className="an-shot-tools">
            <button type="button" disabled={loadingTake} onClick={()=>showVersion(run.usage.fromVersion,previewStart,auditionScene?.shotId)}>{reviewTime!=null?t("同秒对比","Compare at frame"):t("对比原版","Compare original")}</button>
            <button type="button" disabled={sending} onClick={()=>command("candidate",{revision:run.revision,apply:false})}>{t("保留原版","Keep original")}</button>
            <button type="button" disabled={sending || !!reviews.length || !file?.preview || !!file.mediaError} onClick={()=>command("candidate",{revision:run.revision,apply:true})}>{t("应用新版","Apply candidate")}</button>
          </div>
        </div>}
        {options.length > 0 && <div className="flex flex-wrap gap-2">{options.map(option => <button key={option} type="button" disabled={sending} onClick={() => send(option)} className="rounded-[10px] border border-divider px-3 py-1.5 text-xs text-primary-text hover:border-primary/50">{option}</button>)}</div>}
      </div>
      <footer className="an-footer vs-chat-footer">
        <div className="an-billing">
        {paused && suggesting && !pendingCost && !run.busy && <button type="button" className="text-xs text-primary" disabled={sending} onClick={()=>command("returnToScript",{revision:run.revision})}>{t("放弃本次改写，返回审稿","Stop rewriting and return to script")}</button>}
        {running && !run.usage.background && <p className="text-xs text-secondary-text">{t("仅在本页可见时继续。切到后台会停止发起新步骤，已发出的请求仍可能结算。","New steps start only while this page is visible. In-flight requests may still be billed.")}</p>}
        {managed && <p role="status" className="text-xs text-secondary-text">{connection!=="offline"
          ? t("服务器正在制作，关页后继续生成并计费。", "Running on the server. Production and billing continue after leaving.")
          : t("正在重新连接进度，后台制作和计费可能仍在继续。", "Reconnecting to progress. Production and billing may continue.")}</p>}
        {running && run.usage.background && !managed && <p role="status" className="text-xs text-secondary-text">{t("后台暂不可用，请保持本页可见。服务恢复后会自动接手并继续计费。", "Keep this page visible. Background production and billing will resume when the worker reconnects.")}</p>}
        {(paused || run?.status === "waiting_input") && !run.busy && <button type="button" className="text-xs text-secondary-text underline" disabled={sending} onClick={endProduction}>{t("结束本轮", "End run")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && !run.usage.timing && run.usage.voicePending && !["revoice","nativeBackfill"].includes(run.usage.operation) && <button type="button" className="text-xs text-primary" disabled={sending} onClick={async () => {if(await ask(t("保留已录音频，明确放弃剩余人声？这不会补录缺段。","Keep existing clips and explicitly waive the missing narration?")))command("resume", { skipVoice: true });}}>{run.usage.voiceLead ? t("跳过人声，继续制作画面并计费", "Skip speech and resume billed visuals") : t("保留已有声音，跳过剩余旁白并完成", "Keep existing audio and finish without remaining narration")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && run.usage.researchPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipResearch: true })}>{t("跳过联网调研，继续制作", "Skip research and continue")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && run.usage.reviewPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipReview: true })}>{run.usage.frameRef?t("跳过自查，查看候选版 · 不新增费用","Skip review and see the candidate · no new charge"):t("跳过自查，继续生成并计费", "Skip visual review and resume billing")}</button>}
        {background && !running && !paused && run?.status!=="waiting_input" && <button type="button" className="vs-review-link" onClick={()=>openTool("settings")}>{t("下一版默认后台制作 · 修改","Background by default next time · Edit")}</button>}
        {paused && (pendingCost > 0 || run.usage.pendingSave) && <div className="space-y-2 rounded-lg bg-primary-muted p-3 text-xs text-primary-text">
          <p>{t("结果已暂存。取回这一步将沿用原价，不会再次调用模型或自动开始下一步。", "The result is on hold. Release it at the original rate without repeating the request or starting the next step.")}</p>
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-primary-btn-text" disabled={sending} onClick={() => command("settle")}>{t(`结算并取回结果 · ${pendingCost} 积分`, `Release result · ${pendingCost} credits`)}</button>
        </div>}
        {(running || paused && !pendingCost) && (run.usage.pauseAt>0 || paused && run.busy) && <div className="flex items-center justify-between gap-3 text-xs text-secondary-text">
          {run.usage.pauseAt>0 && <span>{t(`达到 ${run.usage.pauseAt} 积分后暂停`, `Pause at ${run.usage.pauseAt} credits`)}</span>}
          {paused && run.busy && <small>{t("正在保存在途结果","Saving outstanding work")}</small>}
        </div>}
        {hold && !hold.wait && <p role="alert" className="flex items-center justify-between gap-2 rounded-[10px] border border-divider px-3 py-2 text-xs text-primary-text"><span>{animationMessage(hold.code, zh)}</span>{(running || hold.refresh) && <button type="button" className="shrink-0 text-primary" onClick={() => { observe(null);setRetries(0); setHold(hold.refresh?{...hold,wait:true}:null); }}>{t("重试", "Retry")}</button>}{!running && !hold.refresh && <button type="button" aria-label={t("关闭","Dismiss")} onClick={()=>setHold(null)}><X size={14}/></button>}</p>}
        </div>
        <StudioComposer {...{zh,editor,placeholder,recording,sending,canSubmit}} draft={draftCopy} count={input.length}
          limit={Math.max(0,2000-chipPrefix.length)} change={text=>setInput(chipPrefix+text)} submit={()=>void send(input)}
          parameters={<ComposerParameters {...{zh,directorProps}} ratio={session.ratio || `${width}:${height}`} voice={voiceName} style={styleName}
            swatch={reviewing?approval?.swatch:stylePick?.paper} active={activeTool} busy={recording || sending || mediaBusy || !!frameIssue}
            onRatio={canMix?()=>showFrame(true):null} ratioDisabled={recording || sending || mediaBusy || dirty || unsavedShots}
            onVoice={tools.includes("voice")?pickVoice:null} styleDisabled={recording || (!reviewing && styleBlocked)}
            onStyle={tools.includes("style")?()=>openTool(activeTool==="style"?null:"style"):null}/>}
          assets={canMix?{disabled:recording || sending || mediaBusy || !!frameIssue,open:()=>openTool("assets")}:null}
          mention={savedImages.length?<ImageMention key={runId} rows={savedImages} zh={zh} disabled={sending || mediaBusy || recording || !!frameIssue} insert={insertImage}/>:null}
          usage={run && !candidate?{active:showingUsage,open:()=>setTab(showingUsage?"preview":"usage"),
            label:t(`用量明细，制作步骤 ${run.usage.credits} 积分`,`Usage details, ${run.usage.credits} step credits`)}:null}
          scoped={!!(frame || editIndex)} scopeLabel={frame?t("引用范围：当前帧","Reference: frame"):editIndex?t("引用范围：选中镜头","Reference: selected shots"):t("引用范围：全片","Reference: full film")}
          scope={frameEnabled && <>
            <button data-dismiss type="button" aria-pressed={!!frame} disabled={board || recording || sending || multi || selection.length>1 || !!readMention(input.trim())} onClick={()=>player.current?.reference()}><ScanLine size={16}/>{t("引用当前画面","Use current frame")}</button>
            <button data-dismiss type="button" aria-pressed={!frame && !editIndex && !needsImageTarget} disabled={recording || sending} onClick={editFullFilm}><Film size={16}/>{t("修改全片","Edit whole film")}</button>
            {canMix && <button data-dismiss type="button" disabled={recording || sending} onClick={()=>{
              switchView(true);setMobilePreview(true);
            }}><Clapperboard size={16}/>{t("在分镜板选择镜头","Pick shots on board")}</button>}
            {canMix && <div className="vs-shot-picker" role="group" aria-label={t("引用分镜","Reference shot")}>
              {file.scenes.map(shot=><button data-dismiss type="button" key={shot.shotId} disabled={recording || sending || mediaBusy || unsavedShots || !shot.ready || shot.locked}
                aria-pressed={selection.includes(shot.shotId)} onClick={()=>pickReference(shot.index)} title={shot.title}>
                <b>{String(shot.index).padStart(2,"0")}</b><span>{shot.title}</span><small>{shot.locked?t("锁定","Locked"):`${shot.duration}s`}</small>
              </button>)}
            </div>}
          </>}>
          {frame && <FrameReference {...{frame,file,session,zh}} invalid={frameIssue} disabled={sending || recording} vision={director?.frameVision} clear={()=>setFrame(null)} locate={locateFrame}/>}
          {canMix && editIndex && <div className="vs-shot-context" aria-live="polite">
            <button type="button" title={selectionTime} onClick={()=>{switchView(true);setMobilePreview(true);}}>
              <Clapperboard size={15}/><span><strong>{selectedShots.length>1 ? t(`仅改所选 ${selectedShots.length} 镜`,`Only ${selectedShots.length} shots`) : t(`仅改第 ${editIndex} 镜`,`Only shot ${editIndex}`)}</strong>
              <small>{selectedShots.length>1 ? selectedShots.map(s=>s.index).join(zh?"、":", ") : `${selectedShots[0]?.title || ""} · ${selectionTime}`}</small></span>
            </button>
            <button type="button" aria-label={t("取消选择镜头","Clear shot selection")} disabled={sending || recording} onClick={editFullFilm}><X size={15}/></button>
          </div>}
          {chipPrefix && <button type="button" disabled={sending || recording} className="vs-image-reference" aria-label={t("移除素材引用","Remove image reference")} onClick={()=>{
            removeImageChip();editor.current?.focus();
          }}>
            <MentionThumbnail src={file.pictures?.[imageKey]}/>
            {t(`第 ${imageTag.index} 镜`,`Shot ${imageTag.index}`)} · {imageTag.slot?
              (imageTag.slot.type==="layer"?t("图层","Layer"):t("片段","Segment"))+` ${imageTag.slot.number}`:t("配图","Image")}<X size={13}/>
          </button>}
          {needsImageTarget && <small role="status">{t("请选择一个目标镜头，或移除素材引用。","Choose a single target shot or remove the image.")}</small>}
          {input.trim() && (running || paused || candidate || run?.pendingEdit || recording) && <small role="status" className="text-secondary-text">{recording?t("录制结束后可发送。","Finish recording to send."):candidate?t("先应用或放弃候选版，输入仍保留。","Apply or discard the candidate before sending."):run?.pendingEdit?t("请先处理已保存的修订。","Resolve the saved revision first."):paused?t("请先继续或结束本轮，修改要求仍保留。","Resume or end this run before sending. Your text is kept."):t("制作中，可先写草稿。上一步完成后再发送。","Draft while production runs. Send after the current run ends.")}</small>}
          {completed && file?.mode==="legacy" && <small className="text-secondary-text">{t("旧版 HTML 仅支持全片修改。可在高级设置中升级副本。","Legacy HTML supports full-film edits. Upgrade a copy in Setup.")}</small>}
          {input.length>2000 && <small role="alert">{t("含素材引用最多 2000 字，请精简。","Keep the prompt including mentions under 2,000 characters.")}</small>}
        </StudioComposer>
      </footer>
    </section>
    <section className="an-output">
      <div className="an-toolbar" role="group" aria-label={t("视频工具","Film actions")}>
    {catalog?.account && editable && !suggesting && <ProjectDraft key={`${catalog.account}:${runId}:${editingId}`} account={catalog.account} sessionId={sessionId} run={run}
      script={pendingScript} ids={persisted.map(s=>s.shotId)} rows={unsavedShots?history.rows:null} mix={dirty?mixState.draft:null}
      index={mixIndex} menu={draftMenu} apply={draft=>{
        const base=pendingScript?editableShots(persisted):arrangementRows(persisted);
        setScriptEdits(draft.rows?{id:editingId,past:[base],rows:draft.rows,future:[]}:null);
        setMobilePreview(true);setView({id:runId,board:!draft.mix});setMixState(draft.mix?{id:fileId,busy:false,dirty:true,draft:draft.mix}:null);
        if (draft.mix) {
          const i=Math.max(0,Math.min(Number.isInteger(draft.index)?draft.index:0,persisted.length-1));
          recover({id:fileId,mix:draft.mix,key:requestKey()});selectShot(i+1);openMixer(i+1);
        } else {recover(null);setMixOpen(null);setTab("preview");}
      }}/>}
    {!catalog?.account && hasDraft && <DraftMenu {...draftMenu}/>}


        {canSelect && <button type="button" aria-pressed={multi} disabled={recording || sending} title={t("多选","Select")} aria-label={t("多选","Select")} onClick={()=>{if (frame) selectShot(frame.index);setMulti(v=>!v);}}><ListChecks size={15}/><span className="an-wide">{t("多选","Select")}</span> {selectedShots.length || ""}</button>}
        {!!fill?.selected.length && <button type="button" className="an-fill-selection" disabled={fill.disabled} onClick={()=>startFill(fill.selected)}>{fill.selected.length===1?t(`补生成第 ${fill.selected[0].index} 镜`,`Fill shot ${fill.selected[0].index}`):t(`补生成已选 ${fill.selected.length} 镜`,`Fill ${fill.selected.length} selected shots`)}</button>}
        {canRetake && !fill?.selected.length && <button type="button" disabled={sending || !selectedShots.length || selectedShots.some(s=>!s.ready || s.locked)} onClick={stageRetakes}>{t("重绘已选镜头","Redraw selection")}</button>}
        {canMix && selectedShots.length>0 && <button type="button" disabled={recording || sending || dirty || unsavedShots} onClick={()=>{
          const lock=selectedShots.some(s=>!s.locked);
          reviewTimeline({rows:arrangementRows(file.scenes).map(row=>selection.includes(row.shotId)?{...row,locked:lock}:row),start:selectedShots[0].start,note:lock?t("锁定所选镜头","Lock shots"):t("解锁所选镜头","Unlock shots")});
        }}>{selectedShots.some(s=>!s.locked)?t("锁定","Lock"):t("解锁","Unlock")}</button>}
        {scenes.length ? <div className="vs-view-switch" role="group" aria-label={t("工作区视图","Workspace view")}>
          <button type="button" className="an-desktop-view" disabled={recording} aria-pressed={board} onClick={() => switchView(true)}><Clapperboard size={14}/>{t("分镜", "Board")}</button>
          <button type="button" className="an-desktop-view" disabled={pendingScript || !file?.preview || recording} aria-pressed={!board} onClick={() => switchView(false)}><Film size={14}/>{t("预览", "Preview")}</button>
        </div> : <strong>{t("预览", "Preview")}</strong>}<span className="an-wide">{width} × {height}</span>
        <div className="an-end" />
        {completed && file?.mode!=="legacy" && <button type="button" disabled={recording || styleBlocked || !catalog?.account || (session.kind!=="svg" && !canMix)} title={t("模板库","Templates")} aria-label={t("模板库","Templates")} onClick={()=>{closePanel();showShelf(true);}}><PanelsTopLeft size={16}/><span className="an-wide">{t("模板库","Templates")}</span></button>}
        {snapshot.versions?.length>0 && <button type="button" disabled={recording} title={t("历史版本","History")} aria-label={t("历史版本","History")} onClick={()=>showVersion(snapshot.versions.find(v=>v!==run.version) || run.version)}><History size={16}/><span className="an-wide">{t("历史版本","History")}</span></button>}

        {file?.sources && <button type="button" disabled={recording} aria-label={t("代码", "Code")} aria-pressed={activeTool==="code"} aria-expanded={activeTool==="code"} onClick={() => setTab(tab === "code" ? "preview" : "code")}><CodeXml size={16}/><span className="an-wide">{t("代码", "Code")}</span></button>}
        {(completed || snapshot.shared?.length > 0 || snapshot.versions?.some(v => v !== run?.version)) && <Flyout className="vs-more" label={t("更多", "More")} icon={<Ellipsis size={16}/>}>
      {completed && file && <button type="button" disabled={sending} aria-pressed={Boolean(run.usage.favorite)} onClick={()=>command("feedback",{favorite:!run.usage.favorite})}>
        <Bookmark size={16} fill={run.usage.favorite?"currentColor":"none"}/>{run.usage.favorite?t("已收藏","Saved"):t("收藏此版本","Save version")}<small>V{run.version}</small>
      </button>}
      {snapshot.versions?.some(v=>v!==run?.version) && <details>
        <summary><RotateCcw size={16}/>{t("恢复历史版本","Restore version")}<ChevronDown size={14}/></summary>
        {snapshot.versions.filter(v=>v!==run?.version).map(version=><button type="button" key={version} data-dismiss disabled={candidate || recording || running || paused || sending || run?.status==="waiting_input"} onClick={async()=>{
          if (await ask(t(`以第 ${version} 版新建一个副本？当前版本将保留。`, `Restore v${version} as a new copy? Your current version will be preserved.`))) send(t(`恢复第 ${version} 版`, `Restored v${version}`), { restore: version });
        }}>{t(`恢复第 ${version} 版`,`Restore v${version}`)}<ChevronRight size={14}/></button>)}
      </details>}
      {snapshot.shared?.map(item=><button type="button" key={item.runId} disabled={sending} data-dismiss aria-haspopup="dialog" onClick={()=>setShareTarget(item)}>
        <Share2 size={16}/>{t("管理分享链接","Manage share link")}<small>V{item.version}</small>
      </button>)}
      {canMix && !board && <details className="vs-cut-help"><summary><Keyboard size={16}/>{t("剪辑快捷操作", "Timeline shortcuts")}<ChevronDown size={14}/></summary>
        <dl>
          {[
            [t("分镜排序","Reorder"),t("拖动分镜，按住 Shift 多选","Drag clips, Shift to select more")],
            [t("调整时长","Roll cut"),t("拖动两镜交界处","Drag the cut between shots")],
            [t("声音与字幕","Audio & text"),t("拖动或按 ← → 移动，拖边裁剪","Drag or press ← → to move, drag edges to trim")],
            [t("裁剪起点","Trim start"),"Alt + ← / →"],
            [t("裁剪终点","Trim end"),"Shift + ← / →"],
            [t("音效吸附","FX snapping"),t("按住 Alt 暂停吸附","Hold Alt to bypass")],
            [t("分轨音量","Track volume"),t("点轨道左侧的音量，调整后保存新版","Click a track level, adjust and save a new version")],
            [t("仅预览","Preview only"),t("M 静音，S 独听","M mute, S solo")],
          ].map(([label,action])=><div key={label}><dt>{label}</dt><dd>{action}</dd></div>)}
        </dl>
      </details>}
      {completed && file && <div className="vs-rating" role="group" aria-label={t("本版评分","Rate version")}>
        {t("本版评分","Rate version")}<span>{[1,2,3,4,5].map(n=><button type="button" key={n} title={`${n}/5`} aria-label={`${n}/5`} aria-pressed={run.usage.rating===n} data-filled={run.usage.rating>=n} disabled={sending} onClick={()=>command("feedback",{rating:n})}><Star size={16}/></button>)}</span>
      </div>}
        </Flyout>}
        {deliverable && <Flyout primary label={rendering ? t("导出中", "Exporting") : t("导出", "Export")} icon={<Download size={14}/>}>
        {hasDraft && <div className="vs-export-version">
          <Film size={16}/><div><strong>{t(`将导出 V${run.version}`,`Export V${run.version}`)}</strong><p>{t("不包含草稿修改","Excludes draft edits")}</p></div>
          <button type="button" data-dismiss disabled={draftBusy} onClick={returnToDraft}>{t("继续编辑","Edit draft")}</button>
        </div>}
        {completed && file && file.mode !== "legacy" && (savedExport || snapshot.serverExport || activeExport) && <>
          <button type="button" data-dismiss disabled={recording || sending || exportQueue.submitting} onClick={renderVideo} className="rounded-lg bg-primary px-3 py-2 text-xs text-primary-btn-text">
            {activeExport?t("取消导出","Cancel export"):savedExport?t("下载 MP4 · 免费","Download MP4 · Free"):
              !exportQueue.checked?t("刷新 MP4 报价","Refresh MP4 price"):!exportQueue.enabled?t("MP4 已停用 · 刷新","MP4 disabled · Refresh"):
              !exportQueue.online?t("MP4 节点离线 · 刷新","MP4 offline · Refresh"):t(`导出 MP4 · ${mp4Price}`,`Export MP4 · ${mp4Price}`)}
          </button>
          <p>{t("其他格式免费，MP4 仅在首次导出或文件过期后重新生成成功时计费。","Other formats are free. Only new and expired MP4 renders are billed on success.")}</p>
        </>}
        {recordType ? <>
          <button type="button" data-dismiss disabled={recording || rendering} onClick={() => {
            if (board || tab !== "preview") { setView({ id:runId, board:false }); setTab("preview"); return; }
            player.current?.record();
          }}>{board || tab !== "preview" ? t("切到预览后录制", "Switch to preview to record") : t("本机录制", "Record locally")} WebM</button>
          {duration<=15 && !board && tab==="preview" && <button type="button" data-dismiss disabled={recording || rendering} onClick={()=>player.current?.record(true)}>{t("录制静音 GIF","Record silent GIF")}</button>}
          <p>{t("本机录制需共享当前标签页并保持画面无遮挡，保留工程音轨。静音 GIF 最长 15 秒、长边 480px。", "Share this tab and keep it clear. Project audio is included. Silent GIFs: 15s max, 480px long edge.")}</p>
        </> : !snapshot.serverExport && <p>{t("未启用云端 MP4，当前浏览器无法录制此预览。", "Cloud MP4 unavailable. This preview cannot be recorded here.")}</p>}
        {completed && file?.notices && <button type="button" onClick={()=>downloadBlob(new Blob([file.notices],{type:"text/plain;charset=utf-8"}),`${session.name}-credits.txt`)}>{t("下载素材署名与许可","Download credits & licenses")}</button>}
        {session.kind === "svg" && completed && file?.preview && <button type="button" className="rounded-lg border border-divider px-3 py-2 text-xs text-primary-text" onClick={() => downloadBlob(new Blob([standaloneDocument(file.preview, width, height, file.tracks,file.notices)], { type: "text/html;charset=utf-8" }), `${session.name}.html`)}>{t("下载 HTML", "Download HTML")}</button>}
        <NarrationExport key={file.id} tracks={file.tracks} duration={duration} name={session.name} zh={zh} disabled={recording || sending}/>
        {file.scenes?.some(scene => scene.narration || scene.subtitles?.length) && <>
          <button type="button" onClick={() => downloadBlob(new Blob([subtitleFile(file.scenes,width)], { type:"application/x-subrip;charset=utf-8" }), `${session.name}.srt`)}>{t("下载字幕 SRT", "Download SRT")}</button>
          <button type="button" onClick={() => downloadBlob(new Blob([file.scenes.map(scene => scene.narration).filter(Boolean).join(file.manuscriptMode==="exact"?"":"\n\n")], { type:"text/plain;charset=utf-8" }), `${session.name}.txt`)}>{t("下载逐字稿 TXT", "Download transcript")}</button>
        </>}
        <button type="button" onClick={download} disabled={!completed || !(file?.content || file?.downloadable)} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-divider px-3 text-xs text-primary-text disabled:opacity-40"><Download size={14} />{session.kind === "html" ? t("下载 HTML", "Download HTML") : t("下载 SVG（无声）", "Download SVG (silent)")}</button>
        </Flyout>}
      </div>
      <ExportPanel exports={exportQueue} run={run} zh={zh} onShare={sending || recording || conflict ? null : setShareTarget} retry={deliverable && !rendering && !savedExport && snapshot.serverExport && exportQueue.enabled && exportQueue.online ? renderVideo:null}/>
      {hold && !hold.wait && !running && <p role="alert" className="vs-output-alert text-xs text-primary">{animationMessage(hold.code,zh)} <button type="button" onClick={()=>setHold(null)}>{t("关闭","Dismiss")}</button></p>}
      {file?.mediaError && <MediaFailure {...{file,zh}} disabled={sending || mediaBusy || recording} retry={()=>setReload(value=>value+1)} open={canMix?issue=>{
        const index=issue.index || 1;
        setMobilePreview(true);selectShot(index);
        openMixer(index,issue.panel?"references":issue.lane==="speech"?"voice":issue.lane,issue);
      }:null}/>}
      {previewFailed && <p role="alert" className="vs-output-alert text-xs text-secondary-text">{t("预览加载失败","Preview unavailable")} · {animationMessage(fileError.code, zh)} <button className="text-primary" type="button" onClick={() => setReload(value => value + 1)}>{t("重试", "Retry")}</button></p>}
      <div className="an-desk">
        <div className="an-desk-content" aria-busy={loadingPreview && !board}>
          {!board ? <AnimationPreview loadingAudio={!!stageFile.preparing} onFrame={frameEnabled?referenceFrame:null} autoPlay={!candidate && run?.usage.operation!=="shot"} playRequest={playRequest?.id===stageFile.id ? playRequest : null} onPlayed={playNow} ref={player} key={stageFile.id} onStart={candidate?()=>stopTakes():undefined}
                initialTime={previewStart ?? (view?.fileId === stageFile.id ? view.time : stageFile.initialTime)} onRecording={setRecording} obscured={projects.open || !!shareTarget || !!versionViewer || !!voiceCenter || reframe || vector || !!cutReview || designOpen || !!shelf} onMix={canMix ? openMixer : null} selectedScene={editIndex} selectedIds={selection} locks={stageFile.locks} onLane={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? reviewLane:null} onSplice={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? spliceShot : null} editTimeline={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? reviewTimeline : null} onSelectScene={canSelect && !sending ? selectShot : null}
                workbench savedMix={stageFile} draftMix={dirty ? mixState.draft : null} onLevel={canMix ? changeTrackLevel : null} levelBusy={sending || mediaBusy}
                tracks={stageFile.tracks} sources={stageFile.sources} pictures={stageFile.pictures} captions={stageFile.captions} preview={stageFile.preview} width={session.width} height={session.height} duration={session.duration} zh={zh} scenes={previewScenes} svg={session.kind === "svg"} exportName={deliverable && tab==="preview" ? session.name : null} onEdit={completed && !!file && !sending ? editScene : null} />
            : <DirectorBoard chatShot={canMix?pickReference:null} multi={multi} fill={fill} startFill={startFill} selectedIds={frame?.shotId && !frameIssue?[frame.shotId]:selection} selectShot={canSelect && !sending?selectShot:null} selectReady={canMix || canRetake} revise={file && (running || paused || completed && file.manuscriptMode && !dirty && !unsavedShots && !sending) && !pendingCost && !run.pendingEdit && !run.usage.timing && (!run.usage.scoped || run.usage.operation==="productionEdit") && !["revoice","nativeBackfill"].includes(run.usage.operation) ? scene=>{
                const original={title:scene.title,narration:scene.narration || "",transition:scene.transition || "cut",composition:scene.composition || "auto"};
                const spoken=run.usage.recordingEnabled;
                const canChangeLine=canReviseLine(scene,file,run.usage,true);
                setHold(null);stageDraft({...scene,...original,original,base:scene.description,spoken,canChangeLine,runId,nonce:requestKey()});
              }:null} {...{ session, plan, scenes, status, zh, run, edits }} running={showActivity} file={boardFile} onJump={file?.preview && !pendingScript && !unsavedShots ? (time,index) => {
                if ((canMix || canRetake) && !selection.includes(file.scenes[index-1]?.shotId)) selectShot(index);
                setView({ id:runId, board:false, fileId:file.id, time }); setTab("preview");
              } : null}/>}
        </div>
        {loadingPreview && <div role="status" aria-atomic="true" className="an-track-loading">
          <div className="an-track-notice">
            <span className="an-track-wave" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></span>
            <strong>{loadingCut ? t("新片段载入中","Loading the new cut") : t("正在加载音轨","Loading audio tracks")}</strong>
            <span>{board
              ? t("可继续浏览分镜","You can still browse the storyboard.")
              : loadingCut
                ? t("当前预览的是上一个保存点","The preview shows the previous checkpoint.")
                : t("稍后即可播放和编辑视频","Playback and editing will be available shortly.")}</span>
          </div>
        </div>}
      </div>
    </section>
  </AnimationWorkspace>;
}
