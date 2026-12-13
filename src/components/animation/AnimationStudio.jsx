"use client";
import dynamic from "next/dynamic";
import {createPortal} from "react-dom";
import {Inspector,ToolRail} from "./Inspector";
import {usePageVisible} from "@/components/ui/LocalNavigation";
import {speechWarnings} from "@/lib/video/clip-sources";
import ReviewTakes from "./ReviewTakes";
import DesignLock from "./DesignLock";
import ProjectDraft from "./ProjectDraft";
import Modal from "@/components/ui/Modal";
import { Choice, useDecision } from "./DirectorControls";
import { chooseSpeech,speechReady,speechTotal,speechCredits } from "@/lib/video/speech-selection";
import MediaFailure from "./MediaFailure";
import ImageMention from "./ImageMention";
import {readMention,imageMention} from "@/lib/video/image-references";
import {canReviseLine} from "@/lib/video/production-revision";
import {ShotRevision,PendingRevision} from "./ShotRevision";
import ExportPanel, {useFilmExports} from "./ExportPanel";
import {splitWarning} from "@/lib/video/film-splice";
import TimelineReview from "./TimelineReview";
import {editIntent} from "@/lib/video/edit-intent";
import { arrangementConflict, arrangementRows,moveSelection, editableShots, editHistory, travelHistory, planProblem, planSeconds } from "@/lib/video/shot-plan";
import { sendOnEnter } from "@/lib/video/composer-keys";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ArrowUp, Download, LoaderCircle, Ellipsis, CodeXml, Clapperboard } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import AnimationWorkspace, { Flyout } from "./AnimationWorkspace";
import { downloadBlob, recordingType } from "@/lib/video/export";
import { registerNavigationGuard } from "@/lib/navigation-guard";
import { api, requestKey } from "@/lib/client-api";
import { standaloneDocument } from "@/lib/domain/studio/animation-templates";
import { prepareAnimation, sceneRequest } from "@/lib/video/animation-media";
import AnimationMixer, { AnimationSource, mixerSection } from "./AnimationMixer";
import VectorEditor from "./VectorEditor";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import ReframeDialog from "./ReframeDialog";
import ProductionCard, {deliveryState} from "./ProductionCard";
import {AuditionChoices,useAuditions} from "./AuditionChoices";
import VoiceCenter from "./VoiceCenter";
import VersionViewer from "./VersionViewer";
import AnimationPreview from "./AnimationPreview";
import DirectionPicker from "./DirectionPicker";
import DirectorBoard, { groupProduction, productionPhase, ProductionLog } from "./DirectorBoard";
import DirectorSound from "./DirectorSound";
import DirectorMessage from "./DirectorMessage";
import { directBrief, generatedSpeech, narrationFits, soundDefaults, subtitleFile } from "@/lib/video/animation-director";
import StyleRevision from "./StyleRevision";
import { animationEstimate } from "@/lib/video/animation-styles";
import { animationMessage } from "./messages";

const StudioTemplates=dynamic(()=>import("@/components/discover/FilmGallery").then(m=>m.StudioTemplates));
const TOOL_LABELS = {
  write_score: ["编排声音", "Score"],
  library_voice: ["定制配音", "Library voice"],
  native_voice: ["旁白", "Voiceover"],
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

function ScriptApproval({ panel,openPanel,host,summaryRef,sessionId,run,question, channel, send, sending, zh, narration, intent, revision }) {
  const [catalog,setCatalog] = useState(null), [processing,setProcessing] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [preferredSound,setSound] = useState(() => question.sound || { ...soundDefaults(""), voice:{ mode:question.voiceSteps ? "auto" : "off" }, captions:question.plan.captions || "outline" });
  const model = catalog?.models.find(item => item.id === channel);
  const sound={...preferredSound,voice:chooseSpeech(preferredSound.voice,catalog?.voices,narration.join(""),zh)};
  useEffect(() => {
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1",{ signal:controller.signal }).then(setCatalog).catch(() => { if (!controller.signal.aborted) setCatalog({ models:[] }); });
    return () => controller.abort();
  },[attempt]);
  const [style, setStyle] = useState(""), [direction, setDirection] = useState("");
  const chosen = question.styles?.find(item => item.id === style);
  const clips = generatedSpeech(sound) ? narration.filter(line => line.trim()).length : 0;
  const library = sound.voice.mode === "library";
  const rows=question.plan.scenes;
  const lookup=useAuditions({sessionId,run,voice:sound.voice,targets:rows,script:rows,enabled:library && !planProblem(rows)});
  const {reused,remaining,amount}=lookup;
  const [askReuse,reuseDialog]=useDecision(zh);
  const [reading,read]=useState(null);
  const auditionShot=rows.find(row=>row.shotId===reading && row.narration.trim()) || rows.find(row=>row.narration.trim());
  const provider=catalog?.voices?.find(p=>p.provider===sound.voice.provider);
  const speaker=provider?.voices.find(v=>v.id===sound.voice.id);
  const providerLimit=provider?.textLimit || 400;
  const spokenBy=library?speaker?.label:
    sound.voice.mode==="upload"?(zh?"整轨录音":"Full recording"):sound.voice.mode==="off"?(zh?"无人声":"No narration"):
    null;
  const soundtrack=({off:zh?"无配乐":"No music",original:zh?"原创配乐":"Original score",library:zh?"曲库配乐":"Library music",upload:zh?"上传配乐":"Uploaded music"})[sound.music];
  const tooLong = generatedSpeech(sound) ? narration.findIndex((line,i) => remaining.includes(rows[i]) && (Array.from(line.trim()).length>providerLimit || !narrationFits(line,rows[i].duration))) : -1;
  const incomplete = generatedSpeech(sound) && (!clips || (intent.lesson && clips !== narration.length));
  const estimate = model && animationEstimate({ animationPricing:model.pricing, animationMaxOutputTokens:model.maxOutputTokens }, narration.length,
    library ? 0 : clips, model.reviewFrames > 0, question.remaining ?? model.maxSteps).map(cost => cost + (library ? amount : 0));
  const range = estimate && [...new Set(estimate)].join("–");
  const label = zh ? "确认脚本，开始制作" : "Approve script and produce";
  const text = direction.trim() ? `${label} · ${direction.trim()}` : chosen ? `${label} · ${zh ? chosen.zh : chosen.en}` : label;
  return <div className="space-y-2" onPlayCapture={event=>{for (const audio of event.currentTarget.querySelectorAll("audio")) if (audio!==event.target) audio.pause();}}>
    {reuseDialog}
    {host && createPortal(<>
      <div hidden={panel!=="style"}>
    <DirectionPicker approval expanded zh={zh} styles={question.styles || []} value={style} onChange={setStyle} direction={direction} setDirection={setDirection} disabled={sending} history={intent.history}/>
      </div>
      <div hidden={!["voice","effects","music","captions"].includes(panel)} className="vs-fields">
    {panel==="voice" && library && clips>1 && <Choice zh={zh} aria-label={zh?"选择试听文稿":"Sample script"} value={auditionShot?.shotId || ""} onChange={e=>read(e.target.value)}>
      {rows.map((row,i)=>row.narration.trim() && <option key={row.shotId} value={row.shotId}>{i+1} · {row.title}</option>)}
    </Choice>}
    <DirectorSound panel={panel || "closed"} onAudition={lookup.refreshMatches} duration={planSeconds(question.plan.scenes)} {...{ zh,sound,model,intent }} clipCount={clips} library={catalog?.voices} disabled={sending} plan={question.plan} sampleText={auditionShot?.narration} automatic={preferredSound.voice.mode==="auto"} patch={changes => setSound(prev => ({ ...prev,...changes }))} onBusy={setProcessing}/>
    {panel==="voice" && library && <AuditionChoices {...lookup} zh={zh} disabled={sending || processing}/>}
      </div>
    </>,host)}
    <section className="an-approval-summary" ref={summaryRef} tabIndex={-1} aria-label={zh?"制作前核对":"Production summary"}>
    <strong>{rows.length} {zh?"镜":"shots"} · {planSeconds(rows)}s · {model?.label || (zh?"请选导演":"Choose a director")}</strong>
    <button type="button" className="vs-review-link" onClick={()=>openPanel("voice")}>{spokenBy || (zh?"待选择音色":"Choose a voice")} · {soundtrack} · {sound.captions==="off"?(zh?"无字幕":"No captions"):(zh?"含字幕":"Captions")} ↗</button>
    <button type="button" className="vs-review-link" onClick={()=>openPanel("style")}>{chosen?(zh?chosen.zh:chosen.en):direction?(zh?"自定义风格":"Custom style"):(zh?"沿用脚本风格":"Script style")} ↗</button>
    {run.usage.background && <p>{zh?"本版已允许关页后继续制作及计费。":"This version may continue billing after you leave."}</p>}
    {library && !!clips && <details><summary>{zh?`逐镜配音报价 · 最多 ${amount} 积分`:`Speech by shot · up to ${amount} credits`}</summary>
      {rows.map((row,i)=>{
        if (!row.narration.trim()) return null;
        const reusedTake=reused.find(take=>take.shotId===row.shotId);
        return <div key={row.shotId}><span>{i+1}. {row.title} · {Array.from(row.narration.trim()).length} {zh?"字":"chars"}</span>
          <b>{reusedTake?(zh?"复用 · 0":"Reuse · 0"):`≤ ${speechCredits(sound.voice,row.narration)}`}</b></div>;
      })}
      <small>{zh?"按秒计价时按实际录音时长结算，不超过每段上限。此处不含导演费用。":"Timed pricing uses measured audio and a per-clip cap. Director fees are separate."}</small>
    </details>}
    {question.voiceIssue && <p className="text-xs text-primary">{zh?"自动制作已停在审稿，未开始录音。":"Auto-production stopped for review. No speech was submitted."} {animationMessage(question.voiceIssue,zh)}</p>}
    {catalog && (!model || question.voiceIssue || !speechReady(sound.voice,model,catalog.voices)) && <button type="button" className="text-xs text-primary" onClick={()=>setAttempt(value=>value+1)}>{zh?"刷新模型、音色与价格":"Refresh models, voices and pricing"}</button>}
    {incomplete && <p role="alert" className="text-xs text-primary">{zh ? "请在分镜板补齐解说词，或选择无人声。" : "Complete narration on the board or select No speech."}</p>}
    {tooLong >= 0 && <p role="alert" className="text-xs text-primary">{zh ? `第 ${tooLong+1} 镜解说词太长，请精简。` : `Shorten the narration in shot ${tooLong+1}.`}</p>}
    {range && <p className="an-estimate">{zh ? `后续制作约 ${range} 积分，按实际用量结算，非上限。` : `Est. ${range} more credits, billed by usage. Not a cap.`}
      {!!clips && (reused.length?(zh?` 复用 ${reused.length} 段，另录 ${clips-reused.length} 段，新增配音最多 ${amount} 积分。`:` Reuse ${reused.length}, record ${clips-reused.length} for up to ${amount} speech credits.`):(zh ? " 先录第一段，成功后直接用于成片。" : " The first line is recorded first and reused in the film."))}</p>}
    <button type="button" disabled={!model || lookup.checking || !!planProblem(question.plan.scenes) || sending || processing || incomplete || tooLong >= 0 || (!speechReady(sound.voice,model,catalog?.voices))} className="an-primary-action" onClick={async()=>{
      if (library && (reused.length || lookup.matching?.error || lookup.choices.length)) {
        const scope=lookup.choices.filter(c=>reused.some(r=>r.shotId===c.shotId)).map(c=>`${c.index} (${c.tempo}×)`).join(", ");
        const prior=scope?(zh?`复用第 ${scope} 镜的整段试听，不重复收费。`:`Reuse full samples for shots ${scope} for free.`):
          lookup.matching?.error?(zh?"无法核对已付费的试听。继续将按新录音计费，也可以返回重试。":"Saved auditions could not be checked. Continue to pay for new recordings or go back to retry."):(zh?"当前未选中可复用的试听，将重新合成。":"No matching sample selected. Record new takes.");
        const charge=zh?`新录 ${clips-reused.length} 段，配音最多 ${amount} 积分。后续导演与配音合计预估 ${range} 积分，非上限。`:`Record ${clips-reused.length} takes, up to ${amount} speech credits. Director and speech estimate: ${range}, not a cap.`;
        if (!await askReuse(`${prior}\n${charge}`,label)) return;
      }
      send(text, { approve:true, sound, script:rows, ...(library?{voiceAmount:amount}:{}),...(reused.length?{reuse:reused}:{}), revision, direction:direction.trim() || undefined, style:chosen?.id });
    }}>{label}</button>
    </section>
  </div>;
}

function ProductionLimits({run,zh,busy,ready,save}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,dialog]=useDecision(zh);
  const [pauseAt,limit]=useState(run.usage.pauseAt || "");
  const [background,allow]=useState(run.usage.background);
  const amount=Number(pauseAt);
  const changed=amount!==run.usage.pauseAt || background!==run.usage.background;
  const invalid=!Number.isInteger(amount) || amount<0 || amount>1000000 || amount>0 && amount<=run.usage.credits;
  async function confirm() {
    if (busy || !changed || invalid) return;
    const impact=background?t("确认后，本版恢复或审稿通过后，即使关页也可继续制作并计费。","After you resume or approve, production and billing can continue after leaving."):
      t("恢复或审稿通过后，仅在页面可见时发起后续步骤。","After approval or resume, only a visible tab can start the next step.");
    const price=amount?t(`本版累计达到 ${amount} 积分后暂停。最后一次请求可能超过该金额。`,`Pause after ${amount} credits this version. The last step may exceed this amount.`):t("不设积分暂停线。","No spending pause threshold.");
    if (!await ask(`${impact}\n${price}`,t("确认本轮制作设置","Confirm settings"),t("保存，不立即恢复","Save without resuming"))) return;
    save({background,pauseAt:amount,revision:run.revision});
  }
  return <details className="space-y-2 text-xs text-secondary-text">
    <summary>{t("本轮制作设置","Production settings")} · {run.usage.background?t("后台已授权","Background on"):t("仅前台","Foreground only")}</summary>
    {dialog}
    <div className="an-shot-tools">
      <label>{t("累计积分暂停线","Pause at")} <input type="number" className="rounded-md border border-divider px-2 py-1 w-24" min={0} max={1000000} step={1} placeholder={t("不限","None")} value={pauseAt} onChange={e=>limit(e.target.value)}/></label>
      <label><input type="checkbox" disabled={!ready && !background} checked={background} onChange={e=>allow(e.target.checked)}/>{t("允许关页续跑并计费","Allow background billing")}</label>
      <button type="button" disabled={busy || invalid || !changed} onClick={confirm}>{t("保存设置","Save settings")}</button>
    </div>
    {invalid && <p role="alert">{t(`请输入大于本版已用 ${run.usage.credits} 积分的整数，或清空。`,`Enter a whole number above ${run.usage.credits} or clear the field.`)}</p>}
  </details>;
}

function AnimationStatement({ sessionId, run, zh }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(run.version);
  const [data, setData] = useState(null);
  const [saving,download]=useState(false),[failure,notify]=useState("");
  async function receipt() {
    if (saving) return;
    download(true);notify("");
    try {
      const doc=await api(`${snapshotUrl(sessionId)}&evidence=${version}`);
      downloadBlob(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),`film-${doc.run}-v${version}.json`);
    } catch {notify(zh?"无法下载本版核对单。":"Could not download the version receipt.");}
    finally {download(false);}
  }
  const query = `${snapshotUrl(sessionId)}&statement=${version}`;
  const cursor = `${query}:${run.steps}:${run.usage.pendingCost}:${run.usage.credits}`;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api(query, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData({ ...result, cursor }); })
      .catch(error => { if (!controller.signal.aborted) setData({ error: error.code || "REQUEST_FAILED", cursor }); });
    return () => controller.abort();
  }, [open, query, cursor]);
  const statement = data?.cursor === cursor ? data : null;
  const stageNames=zh?{voice:"配音",research:"调研",visual:"画面",review:"自查",script:"脚本"}:{voice:"Voice",research:"Research",visual:"Visual",review:"Review",script:"Script"};
  return <details className="text-xs text-secondary-text" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-primary">{zh ? "项目用量与扣费明细" : "Project usage and charges"}</summary>
    <div className="mt-2 flex items-center justify-between gap-2">
      <button disabled={version <= 1} type="button" className="disabled:opacity-40" onClick={() => setVersion(version - 1)}>{zh ? "上一版" : "Previous"}</button>
      <span>v{version} / {run.version}</span>
      <button disabled={version >= run.version} type="button" className="disabled:opacity-40" onClick={() => setVersion(version + 1)}>{zh ? "下一版" : "Next"}</button>
    </div>
    {!statement ? <p role="status">{zh ? "加载中…" : "Loading…"}</p> : statement.error ? <p role="alert">{animationMessage(statement.error, zh)}</p> : <>
      <p className="my-2">{zh ? `本版 ${statement.versionCredits} 积分，项目累计 ${statement.projectCredits} 积分（含关联素材，已扣除退款）。` : `Version: ${statement.versionCredits} credits. Project: ${statement.projectCredits} including media, net of refunds.`}</p>
      <button type="button" className="text-primary" disabled={saving} onClick={receipt}>{zh?"下载版本核对单 · 不含文稿或素材原件":"Download version receipt · no script or original media"}</button>
      {failure && <p role="alert">{failure}</p>}
      {!!statement.reusedShots?.length && <p>{zh?`第 ${statement.reusedShots.join("、")} 镜使用已结算试听，本版额外扣费 0 积分。`:`Shots ${statement.reusedShots.join(", ")} reuse settled samples · no new charge.`}</p>}
      {statement.extras?.map(row=><p key={row.tool}>{row.tool==="tts" ? (zh?"单独配音":"Extra speech") : (zh?"生成素材":"Artwork")} · {row.credits}</p>)}
      <div className="max-h-32 overflow-auto tabular-nums">
        {statement.charges.length ? <table className="w-full text-right">
          <thead className="sticky top-0 bg-bg-card"><tr>{(zh ? ["步骤", "输入", "缓存", "输出", "积分"] : ["Step", "Input", "Cached", "Output", "Credits"]).map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{statement.charges.map((charge, i) => <tr key={i}><th scope="row">{charge.step ?? i+1} {stageNames[charge.stage]}{!!charge.shots?.length && <small className="block">{zh?"镜头":"Shot"} {charge.shots.join(", ")}</small>}</th>{charge.voice && charge.voice.billingUnit!=="tokens"?<td colSpan={3}>
            {zh?`第 ${charge.voice.shot} 镜配音`:`Voice · shot ${charge.voice.shot}`} · {charge.voice.units} {zh?"字":"chars"}
            {charge.voice.audioMs!=null && ` · ${(charge.voice.audioMs/1000).toFixed(3)}s`}
            {charge.voice.billingUnit==="characters" && ` · ${charge.voice.billingRate}/${zh?"百字":"100 chars"}`}
            {charge.voice.billingUnit==="seconds" && ` · ${charge.voice.billingRate}/10s`}
          </td>:<><td>{charge.inputTokens}</td><td>{charge.cachedInputTokens}</td><td>{charge.outputTokens}</td></>}<td>{charge.refundedAt ? (zh?`已退 ${charge.creditsCharged}`:`${charge.creditsCharged} refunded`):charge.creditsCharged}</td></tr>)}</tbody>
        </table> : <p>{zh ? "本版无导演步骤扣费" : "No director step charges"}</p>}
      </div>
    </>}
  </details>;
}

export default function AnimationStudio({ sessionId }) {
  const zh = useLocale().startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const [ask,decision] = useDecision(zh);
  const [shelf,showShelf]=useState(false);
  const pageVisible=usePageVisible();
  const [observed,observe]=useState(null);
  const [foreground,inFront]=useState(false);
  useEffect(()=>{
    function update(){
      const active=!document.hidden && navigator.onLine!==false;
      if (!active) observe(null);
      inFront(active);
    }
    const hide=()=>{observe(null);inFront(false);};
    const timer=setTimeout(update,0);
    document.addEventListener("visibilitychange",update);
    window.addEventListener("pageshow",update);
    window.addEventListener("pagehide",hide);
    window.addEventListener("online",update);window.addEventListener("offline",hide);
    return ()=>{
      clearTimeout(timer);document.removeEventListener("visibilitychange",update);
      window.removeEventListener("pageshow",update);window.removeEventListener("pagehide",hide);
      window.removeEventListener("online",update);window.removeEventListener("offline",hide);
    };
  },[]);
  const [catalog,setCatalog] = useState(null);
  const [modelChoice,chooseModel] = useState(null);
  const [catalogRevision,refreshCatalog] = useState(0);
  useEffect(() => {
    const cancel = new AbortController();
    api("/api/animation/agent?catalog=1",{signal:cancel.signal}).then(data=>{
      if (!cancel.signal.aborted) setCatalog(data);
    }).catch(()=>{if (!cancel.signal.aborted) setCatalog({models:[]});});
    return ()=>cancel.abort();
  },[sessionId,catalogRevision]);
  const [scriptEdits,setScriptEdits] = useState(null);
  const [playRequest,playNow]=useState(null);
  const [versionViewer,viewVersion]=useState(null);
  function showVersion(version) {
    viewVersion(version?{version,time:player.current?.time() || 0}:null);
  }
  const router=useNavigationRouter();
  const [vector,showVector]=useState(false),[voiceCopy,setVoiceCopy]=useState("");
  const copyKey=useRef(null);
  const [designOpen,showDesign]=useState(false);
  const [styleDraft,setStyleDraft]=useState(null);
  const [reframe,showFrame]=useState(false);
  const [voiceCenter,showVoices]=useState(false);
  const [view, setView] = useState(null);
  const player = useRef(null);
  const [recovery,recover]=useState(null);
  const [mixState, setMixState] = useState(null);
  const [reviewHost,setReviewHost]=useState(null);
  const [mixOpen, setMixOpen] = useState(null);
  const [background, setBackground] = useState(false);
  const [sharedLink, setSharedLink] = useState(null);
  const [streaming, setRendering] = useState(false);
  const exportQueue=useFilmExports(sessionId);
  const renderController = useRef(null);
  useEffect(() => () => renderController.current?.abort(), []);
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
  const [editIndex, setEditIndex] = useState(null);
  const [selection,setSelection]=useState([]),[multi,setMulti]=useState(false);
  const [cutReview,setCutReview]=useState(null);
  const [workingDraft,stageDraft]=useState(null);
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
  const session = snapshot?.session, run = snapshot?.run, fileId = snapshot?.fileId;
  const runId = run?.id, paused = run?.status === "paused", completed = run?.status === "completed";
  const models = catalog?.models || [];
  const modelId = modelChoice?.runId === runId && modelChoice ? modelChoice.id : run?.channel;
  const director = modelId ? models.find(model=>model.id===modelId) : models[0];
  function termsText(model) {
    const rates = [model.pricing.inputTokensPer1M,model.pricing.cachedInputTokensPer1M,model.pricing.outputTokensPer1M].join(" / ");
    return t(`${model.label} · 每百万 token 输入 / 缓存 / 输出 ${rates} 积分。每版最多 ${model.maxSteps} 步，最低余额 ${model.minBalance} 积分。`,`${model.label} · ${rates} credits per million input / cached / output tokens. Up to ${model.maxSteps} steps per version. Minimum balance ${model.minBalance}.`);
  }
  async function changeDirector(id) {
    const model = models.find(item=>item.id===id);
    if (!model || running || sending || run.busy || run.pendingEdit || run.usage.timing) return;
    if (paused || run.status === "waiting_input") {
      const count = file?.scenes?.filter(s=>s.ready).length || 0;
      const next=file?.scenes?.find(s=>!s.ready || run.usage.pendingVisuals?.includes(s.index));
      const range=next?t(`下一张待制作画面：第 ${next.index} 镜。`,`Next unfinished visual: shot ${next.index}.`):"";
      const old=models.find(entry=>entry.id===run.channel);
      const capability=m=>[m.vision?t("识图","Vision"):null,m.webSearch?t("联网","Web"):null,
        t(`最多自查 ${m.reviewFrames} 帧`,`Review up to ${m.reviewFrames} frames`)].filter(Boolean).join(" · ");
      const compare=[old && `${t("当前","Current")} · ${termsText(old)} ${capability(old)}`,`${t("切换到","Switch to")} · ${termsText(model)} ${capability(model)}`].filter(Boolean).join("\n");
      const native=run.usage.recordingEnabled && !run.usage.recording && model.id!==run.channel;
      const warning=native?t("旧版项目需要先处理未完成的旁白。切换导演不会替换已保存的录音。","Resolve unfinished narration on this older project first. Switching directors keeps saved takes."):"";
      if (!await ask(`${compare}\n${warning}\n${range}${t(`已保存 ${count} 镜。仅后续步骤使用新模型，不改已有画面和声音，不会自动继续或离页计费。`,`Keep ${count} finished shots and existing audio. Only future steps use this director. No automatic resume or background billing.`)}`,t("切换导演模型","Change director"))) return;
      return command("director",{model:id,terms:model.terms,revision:run.revision});
    }
    chooseModel({runId,id});
  }
  const activeExport=exportQueue.jobs.find(j=>j.runId===runId && ["queued","running"].includes(j.status));
  const rendering=streaming || !!activeExport || exportQueue.submitting;
  const candidate=run?.status==="candidate";
  const pendingCost = run?.usage?.pendingCost || 0;
  const savedFile=loaded?.runId===runId && loaded?.id===fileId && (!completed || loaded.finished);
  const file=savedFile?loaded:null;
  // A newer file can take seconds to decode. Keep the current player mounted
  // during this gap, but never enable a stale version's export/edit actions.
  const stageFile=file || (loaded?.runId===runId && loaded?.preview?loaded:null);
  const selectedShots=file?.scenes?.filter(s=>selection.includes(s.shotId)) || [];
  const selectionTime=selectedShots.map(s=>`${s.start.toFixed(1)}–${(s.start+s.duration).toFixed(1)}s`).join(" · ");
  function selectShot(index,mode) {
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
          : (zh ? "有修改尚未保存，确定离开？" : "Discard unsaved changes and leave?");
        if (mediaBusy || !await ask(prompt)) throw new Error("NAVIGATION_CANCELLED");
      },
    });
    return () => { unregister(); window.removeEventListener("beforeunload", warn); };
  }, [dirty, unsavedShots, mediaBusy, recording, zh, ask,workingDraft]);
  const running = run?.status === "running", steps = run?.steps, messageCount = session?.messages.length;

  useEffect(() => {
    const controller = new AbortController();
    api(snapshotUrl(sessionId), { signal: controller.signal })
      .then(next=>{if (!controller.signal.aborted) setSnapshot(next);})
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
        return { ...next, content: null, mediaLocations:error.locations, mediaError: error.code || "ANIMATION_MEDIA_MISSING" };
      }))
      .then(next => {
        if (controller.signal.aborted) return;
        const time=player.current?.time();
        setFile({...next,runId,finished:completed,initialTime:time ?? 0});setFileError(null);
      })
      .catch(failure => { if (!controller.signal.aborted) setFileError({ id: fileId, code: failure.code }); });
    return () => controller.abort();
  }, [fileId, sessionId, runId, completed, reload, width, height, duration]);

  // Only this foreground loop can initiate an interactive paid step. Hidden
  // tabs stop scheduling even when the account opted into the separate worker.
  // On resume always read the authoritative cursor before considering a POST.
  const interactive=pageVisible && foreground;
  useEffect(()=>{
    if (!interactive || !running || sending || conflict || observed===runId || hold || run?.busy) return;
    const controller=new AbortController();
    const {signal}=controller;
    const timer=setTimeout(()=>{
      api(snapshotUrl(sessionId),{signal}).then(next=>{
        if (signal.aborted) return;
        setSnapshot(next);observe(next.run?.id);setRetries(0);setHold(null);
      }).catch(error=>{if(!signal.aborted)setHold({code:error.code || "REQUEST_FAILED",wait:true});});
    },0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[interactive,running,runId,sessionId,sending,conflict,observed,hold,run?.busy]);
  useEffect(()=>{
    if (!interactive || !running || sending || conflict || hold || run?.busy || observed!==runId) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      if (document.hidden || navigator.onLine===false || inFlight.current) return;
      api("/api/animation/agent?action=step",{method:"POST",timeoutMs:245000,body:{sessionId,runId,steps},signal:controller.signal})
        .then(next=>{if (!controller.signal.aborted) {setSnapshot(next);setRetries(0);}})
        .catch(failure=>{
          if (controller.signal.aborted) return;
          const wait=transient(failure) && retries<MAX_AUTO_RETRIES;
          if (wait) setRetries(count=>count+1);
          setHold({code:failure.code || "REQUEST_FAILED",wait});
        });
    },Math.max(0,Math.min(9000,(run?.usage.retryAt || 0)-Date.now()+100)));
    return ()=>{clearTimeout(timer);controller.abort();};
  },[interactive,observed,running,runId,steps,hold,retries,sessionId,sending,conflict,run?.usage.retryAt,run?.revision,run?.busy]);
  useEffect(()=>{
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
          setHold(next.run?.busy?{...hold,wait:true}:null);
        })
        .catch(failure=>{if (!controller.signal.aborted) setHold({code:failure.code || "REQUEST_FAILED",wait:false,refresh:true,checkEdits:hold?.checkEdits});});
    },3000);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[interactive,hold,sessionId,paused,running,run?.busy,runId,run?.revision,sending,steps,conflict]);

  function adoptLatest(next) {
    setSnapshot(next);setConflict(null);setEditIndex(null);setSelection([]);setMixIndex(0);setMixOpen(null);setMixState(null);recover(null);
    setScriptEdits(null);setCutReview(null);showVector(false);showFrame(false);stageDraft(null);showVoices(false);setHold(null);setRetries(0);
    setView(null);setTab("preview");
  }
  const follow = useRef(true);
  useEffect(() => { const node = messages.current; if (node && follow.current) node.scrollTop = node.scrollHeight; }, [messageCount, mobilePreview]);

  async function command(action, args = {}) {
    if (sending || inFlight.current || !run || conflict) return;
    if (action==="arrange" && args.rows && planProblem(args.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    if (action==="resume" && ["ANIMATION_INTERRUPTED","ANIMATION_MODEL_TIMEOUT","ANIMATION_MODEL_FAILED","VOICE_PROVIDER_REJECTED"].includes(run.errorCode) && !args.skipVoice && !args.skipReview && !args.skipResearch) {
      if (!await ask(t("上一次请求的结果可能尚未确认。继续会发起一次新的服务请求并按实际用量收费，已经保存的片段不会重复生成。","The previous result may be unknown. Continuing makes a new billable request without regenerating saved clips."),t("确认重新请求","Confirm retry"))) return;
    }
    if (action==="resume" && ["ANIMATION_PLAN_REVIEW","ANIMATION_ART_REVIEW"].includes(run.errorCode)) {
      if (!director || director.id!==run.channel) return setHold({code:"ANIMATION_NOT_CONFIGURED"});
      if (!await ask(`${termsText(director)}\n${t("继续将重新请求未通过检查的内容，按实际用量计费。","Retry the rejected content at the current usage rates.")}`,t("确认重试","Confirm retry"))) return;
      args={...args,terms:director.terms};
    }
    if (action==="stageEdit" && !args.redraw && workingDraft?.runId!==runId) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
    if (action==="resume" && run.usage.operation==="productionEdit" && !run.steps) {
      if (!director || director.id!==run.channel || !file) return setHold({code:!director || director.id!==run.channel?"ANIMATION_NOT_CONFIGURED":"ANIMATION_MEDIA_MISSING"});
      const lines=args.skipVoice?[]:file.scenes.filter(s=>s.narration && !s.voiceId && run.usage.voicePending);
      const voice=run.usage.recording;
      const shots=run.usage.pendingVisuals || [];
      const estimate=animationEstimate({animationPricing:director.pricing,animationMaxOutputTokens:director.maxOutputTokens},shots.length,voice?0:lines.length,director.reviewFrames>0,director.maxSteps);
      const price=shots.length?t(`画面 ${shots.join("、")}，导演预计 ${estimate.join("–")} 积分，按实际用量结算。`,`Visuals ${shots.join(", ")}: director estimate ${estimate.join("–")} credits, billed by usage.`):t("不重做画面。","No visual regeneration.");
      if (lines.length && !voice) return setHold({code:"ANIMATION_LIBRARY_CHANGED"});
      const label=catalog?.voices?.find(p=>p.provider===voice?.provider)?.voices.find(v=>v.id===voice?.id)?.label || t("旁白","Narration");
      const recording=!lines.length?"":t(`${label} · ${lines.length} 段旁白，最多 ${speechTotal(voice,lines)} 积分。`,`${label} · ${lines.length} clips, up to ${speechTotal(voice,lines)} credits.`);
      if (!await ask([price,recording,termsText(director)].filter(Boolean).join("\n"),t("按新修订继续制作并计费？","Resume billing for the revised shots?"))) return;
      args={...args,revisionApproved:true,terms:director.terms,...(voice?{amount:speechTotal(voice,lines)}:{})};
    }
    if (action==="mix" && unsavedShots && !pendingScript) {
      if (planProblem(history.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
      args={...args,rows:history.rows};
      const removed=persisted.filter(shot=>!history.rows.some(row=>(row.source || row.shotId)===shot.shotId));
      if (!await ask(t(`一起保存分镜和混剪修改？新版共 ${history.rows.length} 镜，目标 ${planSeconds(history.rows)} 秒。${removed.length?`移除 ${removed.map(s=>s.index).join("、")} 镜及对应素材修改。`:""}原版保留，0 积分。`,`Save the board and mix together? ${history.rows.length} shots, target ${planSeconds(history.rows)}s. ${removed.length} removed shots and their edits will be omitted. Keep original · 0 credits.`),t("保存全部修改","Save all edits"))) return;
    }
    if (["message", "narrate", "arrange", "mix", "reframe"].includes(action)) {
      const discarding = (dirty && action !== "mix" && !(action==="narrate" && args.correction)) || (unsavedShots && action!=="arrange" && !args.rows && !args.approve);
      if ((mediaBusy && action!=="mix") || (discarding && !await ask(t("将放弃未保存的修改，继续吗？", "Discard unsaved edits and continue?")))) return;
    }
    if (inFlight.current) return;
    inFlight.current = true; observe(null);setSending(true);
    try {
      if (action === "message" && run.status !== "waiting_input" && !args.restore) {
        if (!director) throw Object.assign(new Error(),{code:"ANIMATION_NOT_CONFIGURED"});
        const scope=args.shotIds ? file.scenes.filter(s=>args.shotIds.includes(s.shotId)).map(s=>s.index).join(", ") : args.scene;
        const count=args.shotIds?.length || (args.scene?1:file?.scenes?.length || 1);
        const estimate=animationEstimate({animationPricing:director.pricing,animationMaxOutputTokens:director.maxOutputTokens},count,0,director.reviewFrames>0,director.maxSteps);
        const price=t(`画面制作预估 ${estimate.join("–")} 积分，按实际用量结算，非上限。`,`Estimated visual work: ${estimate.join("–")} credits. Billed by usage, not a cap.`);
        const impact = scope ? t(`只改第 ${scope} 镜画面。保护原配乐、人声、字幕与其余镜头。`,`Edit shots ${scope}: visuals only. Keep score, speech, captions and other shots.`) : t("范围：全片。新建版本，原版保留。","Scope: full project. Keep the original version.");
        const image=args.imageFrom?`\n${imageMention(args.imageFrom,args.imageSlot,zh)} · ${t("替换本镜主配图并绘制候选版，不修改源图。","Replace the shot’s main image and draw a candidate. Source unchanged.")}`:"";
        const consent=args.background?t("\n已允许关页后继续生成并计费。","\nProduction and billing can continue after leaving this page."):"";
        if (!await ask(`${impact}${image}\n${termsText(director)}\n${price}${consent}`,t("确认修改范围和费用","Review changes and pricing"),t("制作新版","Create version"))) return;
        args = {...args, model:director.id,terms:director.terms};
      }
      if (["resume", "cancel", "settle"].includes(action)) args = { ...args, revision: run.revision };
      if (action === "resume" && (!args.skipVoice || run.usage.voiceLead) && !args.revisionApproved && run.errorCode === "ANIMATION_TERMS_CHANGED") {
        const { models } = await api("/api/animation/agent?catalog=1");
        const model = run.channel ? models.find(item => item.id === run.channel) : models[0];
        if (!model) throw Object.assign(new Error(), { status: 503, code: "ANIMATION_NOT_CONFIGURED" });
        const { inputTokensPer1M, cachedInputTokensPer1M, outputTokensPer1M } = model.pricing;
        const rates = `${inputTokensPer1M} / ${cachedInputTokensPer1M} / ${outputTokensPer1M}`;
        const limits = t(`最低余额 ${model.minBalance} 积分 · 每版最多 ${model.maxSteps} 步 · 自查最多 ${model.reviewFrames} 帧`,
          `Minimum balance: ${model.minBalance} credits · Up to ${model.maxSteps} steps per version · Up to ${model.reviewFrames} review frames`);
        if (!await ask(`${model.label} · ${t("每百万 token 积分（输入 / 缓存 / 输出）", "Credits per million tokens (input / cached / output)")}: ${rates}\n${limits}\n${t("确认继续计费？", "Resume billing?")}`)) return;
        args = { ...args, terms: model.terms };
      }
      if (["vectorCopy","legacyCopy"].includes(action)) {
        const body={sessionId,runId,steps,revision:run.revision,...(action==="vectorCopy"?{narration:voiceCopy.trim()}:{}),zh};
        const digest=JSON.stringify(body);
        if (copyKey.current?.digest!==digest) copyKey.current={digest,key:requestKey()};
        const copy=await api(`/api/animation/agent?action=${action}`,{method:"POST",body,key:copyKey.current.key});
        router.push(`/animation/${copy.sessionId}`); return;
      }
      const next = await api(`/api/animation/agent?action=${action}`, { method: "POST", body: { sessionId, runId, steps, ...args } });
      if (action==="stageEdit") {stageDraft(null);setMobilePreview(false);follow.current=true;if (args.redraw) {setSelection([]);setEditIndex(null);setMulti(false);}}
      if (action==="resolveEdit" && args.apply) {setView({id:next.run.id,board:next.run.status!=="completed"});setSelection([]);setEditIndex(null);setMulti(false);setMobilePreview(false);}
      if (action==="vector" && args.checkOnly) return next.ok;
      if (action==="vector") showVector(false);
      if (action==="replaceVoice" && next.run?.status!=="paused") setView({id:next.run.id,board:false,fileId:next.fileId,time:0});
      setSnapshot(next); setHold(null); setRetries(0);
      if (action === "feedback" && args.share !== undefined) {
        if (next.link) {
          const url = new URL(next.link, window.location.origin).href;
          setSharedLink({ runId, url });
          try { await navigator.clipboard.writeText(url); } catch { /* Manual copy stays available. */ }
        } else if (sharedLink?.runId === (args.runId || runId)) setSharedLink(null);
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
      if (action === "message") { setStyleDraft(null);rememberMention(null);setSelection([]); setMulti(false); if (!args.approve && !args.restore && !args.restyle) setInput(current => current === input ? "" : current); setEditIndex(null); setBackground(false); setTab("preview"); }
      return true;
    } catch (failure) {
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
  function send(text, args) {
    if (!args && text.length>2000) return;
    if (recording || sending || candidate || run?.pendingEdit || !text.trim() || running || paused) return;
    if (!args && completed && session.kind==="html" && !file) return setHold({code:"ANIMATION_MEDIA_MISSING"});
    if (!args && canMix && !text.trim().startsWith("@")) {
      const intent=editIntent(text,file.scenes,selection);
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
          if (intent.scope.some(i=>file.scenes[i-1].locked)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
          return command("message",{text:text.trim(),shotIds:ids,revision:run.revision,background});
        }
        if (intent.action==="voice") {
          setSelection(ids);setEditIndex(intent.scope[0] || null);
          return showVoices({scope:intent.mode});
        }
        if (intent.action==="frame") return dirty || unsavedShots?setHold({code:"ANIMATION_EDIT_CONFLICT"}):showFrame(true);
        const index=intent.scope[0] || 1;
        selectShot(index);setMobilePreview(true);return openMixer(index,intent.action);
      }
    }
    // A missing preview must not turn a scoped instruction into a project-wide edit.
    const request = !args && run?.status !== "waiting_input"
      ? sceneRequest(text, completed && file?.mode === "scenes" ? file.scenes : null, editIndex)
      : { text: text.trim() };
    if (!args && request?.imageFrom && mention && text.includes(mention.tag) && mention.runId!==runId) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
    if (!args && selection.length>1 && run.status!=="waiting_input") {
      if (!request || /^@/.test(text.trim()) || selectedShots.length!==selection.length || selectedShots.some(s=>s.locked)) return setHold({code:"ANIMATION_SCENE_REFERENCE"});
      return command("message",{text:request.text,background,shotIds:selection,revision:run.revision});
    }
    if (!request || (request.scene && file?.scenes?.[request.scene-1]?.locked)) return setHold({ code: "ANIMATION_SCENE_REFERENCE" });
    if (!args && request.scene && !request.imageFrom && file?.scenes?.[request.scene-1]?.shotId) {
      return command("message",{text:request.text,shotIds:[file.scenes[request.scene-1].shotId],background,revision:run.revision});
    }
    return command("message", { ...request, background,revision:run.revision, ...args });
  }

  function editScene(index, repair = false) {
    closePanel();setCollapsed(false); setMobilePreview(false); selectShot(index);
    if (repair) setInput(t("调整字号、换行和留白，确保画面内文字完整可见。", "Fix type size, wrapping and margins to keep all text inside the frame."));
    requestAnimationFrame(() => editor.current?.focus());
  }

  async function renderVideo() {
    if (renderController.current) { renderController.current.abort(); return; }
    if (activeExport) return exportQueue.cancel(activeExport.id);
    if (exportQueue.submitting) return;
    if (!exportQueue.checked) {
      exportQueue.refresh();
      return;
    }
    const info=`V${run.version} · ${session.ratio} · ${width} × ${height} · ${duration}s · MP4 · 24 fps`;
    const kinds=new Set(file.tracks?.filter(track=>track.volume>0).map(track=>track.kind));
    const audio=[kinds.has("speech")?t("整轨旁白","Full narration"):kinds.has("voice")?t("逐镜配音","Shot voices"):t("无人声","No narration"),
      kinds.has("music") && t("背景音乐","Music"),kinds.has("score") && t("原创乐谱","Score"),kinds.has("effects") && t("音效","Effects")].filter(Boolean).join(" · ");
    const captions=file.captions!=="off" && file.scenes?.some(s=>s.narration || s.subtitles?.length) ? t("含字幕","Captions") : t("无字幕","No captions");
    const mode=exportQueue.online?t("云端排队，关页后继续，文件保留 7 天。","Cloud queue. Continues after leaving. Download within 7 days."):t("同步渲染，请保持页面打开。","Direct render. Keep this page open.");
    const warning=dirty || unsavedShots ? t("未保存的修改不在此版本中。","Unsaved edits are not included."):"";
    if (!await ask(`${info}\n${audio} · ${captions}\n${mode} ${warning}`,t("确认导出版本","Confirm export version"),t("开始导出","Export"))) return;
    if (exportQueue.online) {setHold(null);return exportQueue.request(run);}
    const controller = new AbortController();
    renderController.current = controller; setRendering(true); setHold(null);
    const timer = setTimeout(() => controller.abort(new Error("REQUEST_TIMEOUT")), 660000);
    try {
      const result = await fetch("/api/animation/export", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, runId, steps }), signal: controller.signal });
      if (!result.ok) {
        const body=await result.json().catch(()=>({}));
        throw Object.assign(new Error(),{code:body.code || "ANIMATION_RENDER_UNAVAILABLE"});
      }
      if (!result.headers.get("content-type")?.startsWith("video/mp4")) throw new Error();
      const blob = await result.blob();
      const length = Number(result.headers.get("content-length"));
      if (!blob.size || length && blob.size !== length) throw new Error("INCOMPLETE_VIDEO");
      controller.signal.throwIfAborted();
      downloadBlob(blob, `${session.name}.mp4`);
    } catch (failure) {
      if (!controller.signal.aborted || controller.signal.reason?.message === "REQUEST_TIMEOUT") setHold({ code: failure.code || "ANIMATION_RENDER_UNAVAILABLE" });
    } finally { clearTimeout(timer); renderController.current = null; setRendering(false); }
  }

  function download() {
    if (!file?.content || !session || !completed || deliveryState(run,file)!=="ready") return;
    downloadBlob(new Blob([file.content], { type: `${file.mimeType};charset=utf-8` }), `${session.name || "animation"}.${session.kind}`);
  }

  if (loadError) return <main className="mx-auto max-w-prose px-4 py-10 space-y-3" role="alert"><p className="text-sm text-primary-text">{animationMessage(loadError, zh)}</p><Link href="/video" className="text-sm text-primary">{t("返回视频工作台", "Back to video workspace")}</Link></main>;
  if (!session) return <main className="mx-auto max-w-prose px-4 py-10"><p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin" />{t("加载中…", "Loading…")}</p></main>;

  const last = session.messages.at(-1);
  const options = run?.status === "waiting_input" && last?.kind === "question" ? last.options || [] : [];
  const plan = session.messages.findLast(message => message.plan?.scenes)?.plan;
  const pendingScript = run?.status === "waiting_input" && last?.kind === "script";
  const boardFile = pendingScript ? null : file || (loaded?.runId === runId ? loaded : null);
  const persisted = boardFile?.scenes?.length ? boardFile.scenes : plan?.scenes || [];
  const editingId = pendingScript ? last.id : fileId;
  const editable = !run?.pendingEdit && (pendingScript || (completed && file?.mode === "scenes"));
  const history = scriptEdits && scriptEdits.id===editingId ? scriptEdits : {id:editingId,past:[],future:[],
    rows:pendingScript ? editableShots(persisted) : persisted.map(({shotId,title,duration,transition,locked})=>({shotId,title,duration,transition:transition || "cut",locked:!!locked}))};
  const update = rows=>setScriptEdits({...editHistory(history,rows),id:editingId});
  const travel = undo=>setScriptEdits({...travelHistory(history,undo),id:editingId});
  const scenes = !editable ? persisted : pendingScript ? history.rows : history.rows.map(row=>({
    ...persisted.find(s=>s.shotId===(row.source || row.shotId)), ...row,
  }));
  const narration = scenes.map(s=>s.narration || "");
  const editCopy = pendingScript && !sending ? (i,value)=>update(scenes.map((s,j)=>i===j ? {...s,narration:value,sources:[]} : s)) : null;
  function reviewPrice() {
    closePanel();setCollapsed(false);setMobilePreview(false);
    requestAnimationFrame(()=>{
      approvalSummary.current?.scrollIntoView({block:"center"});
      approvalSummary.current?.focus({preventScroll:true});
    });
  }
  const edits = editable ? {history,update,travel,combined:dirty,reviewPrice,finished:!pendingScript,disabled:sending || recording || mediaBusy,
    reset:()=>setScriptEdits(null),dirty:unsavedShots,save:async()=>{
      if (dirty) {setTab("mix");setMobilePreview(true);return;}
      const removed = persisted.filter(s=>!history.rows.some(row=>row.shotId===s.shotId)).length;
      const info=t(`${scenes.length} 镜 · ${planSeconds(history.rows)} 秒 · 移除 ${removed} 镜。关联字幕、逐镜配音和乐谱随动。保留原版，不调用模型，0 积分。`,`${scenes.length} shots · ${planSeconds(history.rows)}s · ${removed} removed. Captions, per-shot audio and score follow the shots. Keep the original. No model calls, 0 credits.`);
      if (await ask(info,t("保存新的分镜顺序与时长","Save timeline changes"))) command("arrange",{rows:history.rows,revision:run.revision});
    }} : null;
  const missing = file?.speechAsset ? 0 : file?.scenes?.filter(scene => scene.narration && !scene.voiceId).length || 0;
  const board = pendingScript || !stageFile?.preview || (session.kind === "svg" && running && !run.steps) || (session.kind === "html" && scenes.length > 0 && (view?.id === runId ? view.board : !completed && !candidate));
  const reviews=(completed || candidate) && file?speechWarnings(file,run.usage):[];
  const deliverable=deliveryState(run,file)==="ready";
  const recordType = deliverable && recordingType(Boolean(file.tracks?.length));
  const status = !run ? "" : running ? (hold?.wait ? t("等待上一步完成…", "Waiting for the previous step…") : productionPhase(run, scenes, session, zh))
    : paused ? (run.errorCode ? animationMessage(run.errorCode, zh) : run.busy ? t("当前步骤结束后暂停", "Pausing after this step") : t("已暂停", "Paused"))
    : run.status === "waiting_input" ? t("等待你的回复", "Waiting for your reply")
    : candidate ? t("候选版待确认","Review candidate")
    : run.status === "completed" && reviews.length ? t("旁白待复听","Listen to flagged speech")
    : run.status === "completed" ? (deliverable?t("可交付","Ready"):t("检查交付素材","Checking media")) : animationMessage(run.errorCode, zh);


  const canMix = completed && !run.pendingEdit && file?.mode === "scenes";
  const canRetake=paused && !run.busy && !pendingCost && !run.pendingEdit && !run.usage.timing && file?.mode==="scenes" &&
    !["revoice","nativeBackfill"].includes(run.usage.operation) && (!run.usage.scoped || run.usage.operation==="productionEdit");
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
  const openMixer = (index, lane, target) => {
    if (!canMix || recording) return;
    if (index && !mediaBusy) setMixIndex(index - 1);
    if (lane==="voice" && target?.fromTimeline && !dirty && !unsavedShots) {
      showVoices({scope:"shot",index,at:target.time});return;
    }
    setMixTarget(lane ? { ...target,lane,index } : null);
    setMixOpen(file.id); setTab("mix");
  };
  async function endProduction() {
    const visual=scenes.filter(s=>s.ready).length;
    const takes=scenes.filter(s=>s.voiceId).length;
    const missing=run.usage.speech && !file?.speechAsset?scenes.filter(s=>s.narration && !s.voiceId && (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId))).length:0;
    const saved=session.kind==="svg"?t("已保存的矢量文件会保留。","Saved SVG files will be kept."):
      t(`保留已保存的 ${visual} 个画面和 ${takes} 段逐镜旁白。`,`Keep ${visual} saved visuals and ${takes} shot recordings.`);
    const remaining=missing?t(`剩余 ${missing} 段旁白不会继续录制。`,`The remaining ${missing} voice clips will not be recorded.`):"";
    const held=pendingCost?t(`放弃本步未结算的结果，不扣这 ${pendingCost} 积分。`,`Discard the unsettled result without charging these ${pendingCost} credits.`):"";
    const revision=run.pendingEdit?t("已暂存但尚未应用的修订会被舍弃。","The unapplied revision will be discarded."):"";
    const timing=run.usage.timing?t("待调整的录音尚未写入时间轴。","The take awaiting timing is not on the timeline."):"";
    if (await ask([saved,remaining,held,revision,timing,t("已发出的请求可能结算。结束本轮不会把未完成的影片标成可交付。","Requests already sent may settle. An unfinished film will not be marked ready.")].filter(Boolean).join("\n"),t("结束本轮？","End production?"),t("结束并保留","End and keep"),t("返回继续制作","Keep editing"))) return command("cancel");
  }
  function switchView(nextBoard) {
    const time=player.current?.time() ?? (view?.id===runId ? view.time : 0);
    setView({id:runId,fileId,board:nextBoard,time});
    closePanel();
  }
  const mobileViews={active:board?"board":"canvas",
    leave:()=>{player.current?.pause();closePanel();},
    items:[
      {id:"canvas",title:t("画布","Canvas"),disabled:pendingScript || !file?.preview,open:()=>switchView(false)},
      ...(session.kind==="html"?[{id:"board",title:t("分镜","Board"),open:()=>switchView(true)}]:[]),
    ]};
  const saveState=sending?t("正在处理…","Working…"):hold?.code?t("请检查最新操作","Check last action"):dirty || unsavedShots?t("有待应用修改","Unsaved changes"):run?.pendingEdit?t("修订待确认","Revision pending"):t("已保存","Saved");
  const actions=<div className="an-header-actions">
    <span>{saveState}</span>
    {dirty && <button type="button" onClick={()=>{setTab("mix");setMobilePreview(true);}}>{t("查看并保存","Review edits")}</button>}
    {pendingScript && editable && <button type="button" className="an-header-export" disabled={sending} onClick={reviewPrice}>{t("核价与确认","Review & approve")}</button>}
    {!dirty && unsavedShots && !pendingScript && <button type="button" disabled={sending || recording} onClick={()=>{setView({id:runId,board:true});setMobilePreview(true);edits?.save();}}>{t("保存新版","Save")}</button>}
    {deliverable && file.mode!=="legacy" && <button type="button" disabled={sending || recording} onClick={async()=>{
      if (await ask(t(`分享已保存的 V${run.version}。持有链接的人可查看和保存画面与音轨；7 天后过期，再次分享将撤销旧链接。`,`Share saved V${run.version} for seven days. Anyone with the link can save the film and audio. A new link revokes the last one.`))) command("feedback",{share:true});
    }}>{t("分享","Share")}</button>}
    {deliverable && snapshot.serverExport && file.mode!=="legacy" && <button type="button" disabled={recording || sending} className="an-header-export" onClick={renderVideo}><Download size={14}/>{rendering?t("取消导出","Cancel export"):t("导出 MP4","Export MP4")}</button>}
  </div>;
  const reviewing=pendingScript && !run.pendingEdit;
  const panelTabs=["voice","music","effects","captions","style"];
  const tools=reviewing?[...panelTabs,"settings"]:canMix?["assets",...panelTabs,"settings"]:["settings"];
  const lanes={assets:"references",voice:"voice",music:"music",effects:"effects",captions:"text"};
  const mixing=canMix && mixOpen===file.id && tab==="mix";
  const styling=canMix && styleDraft?.fileId===file.id && !!director;
  const showPanel=tab==="settings" || (tab==="code" && !!file?.sources) || (reviewing && panelTabs.includes(tab)) || (styling && tab==="style");
  const activeTool=mixing?mixerSection(mixTarget?.lane):showPanel?tab:"";
  const styleBlocked=!director || sending || mediaBusy || dirty || unsavedShots;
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
    setMobilePreview(true);
    openMixer(editIndex || Math.min(mixIndex+1,file.scenes.length),lanes[id],{fromRail:true});
  }
  return <AnimationWorkspace tool={activeTool} closeTool={closePanel} canvasId={!board && !(fileId && fileError?.id===fileId) && stageFile?.id} views={mobileViews} actions={actions} {...{ zh, mobilePreview, setMobilePreview }} kind={session.kind} title={session.name} version={run?.version} collapsed={collapsed} setCollapsed={setCollapsed} locked={recording}>
    {decision}
    {sharedLink?.runId===runId && sharedLink && <Modal label={t("分享链接","Share link")} className="ad-confirm" onClose={()=>setSharedLink(null)}>
      <h2>{t("本版分享链接","Share this version")}</h2>
      <input className="w-full rounded-xl border border-divider p-3" readOnly value={sharedLink.url} onFocus={e=>e.currentTarget.select()} aria-label={t("分享链接","Share link")}/>
      <footer><button type="button" onClick={()=>command("feedback",{share:false})}>{t("撤销分享","Revoke")}</button><button type="button" onClick={()=>setSharedLink(null)}>{t("完成","Done")}</button></footer>
    </Modal>}
    {shelf && <StudioTemplates account={catalog?.account} kind={session.kind} zh={zh} close={()=>showShelf(false)} applyStyle={instruction=>{
      showShelf(false);
      if (session.kind==="svg") {
        const note=t(`仅调整矢量动效风格，保留原图形主题与节奏：${instruction}`,`Change only the vector style, keeping the subject and timing: ${instruction}`);
        if (input.length+note.length+1>2000) {setHold({code:"ANIMATION_STYLE_SPACE"});return;}
        setInput(current=>[current,note].filter(Boolean).join("\n"));
        setCollapsed(false);setMobilePreview(false);return;
      }
      if(canMix && !styleBlocked) {
        setStyleDraft({fileId:file.id,initial:instruction,key:requestKey()});
        setTab("style");
      }
    }}/>}
    {designOpen && run && <DesignLock initial={run.usage.design} zh={zh} busy={sending} close={()=>showDesign(false)} submit={async design=>{
      if (await command("design",{design,revision:run.revision})) showDesign(false);
    }}/>}
    {workingDraft && <ShotRevision draft={workingDraft} update={stageDraft} busy={sending} error={hold?.code} zh={zh} close={()=>{stageDraft(null);observe(null);setHold(null);}} save={data=>command("stageEdit",data)}/>}
    {cutReview && <TimelineReview edit={cutReview} session={session} zh={zh} busy={sending} error={hold?.code} close={()=>setCutReview(null)} apply={cutReview.legacy?()=>command("legacyCopy"):cutReview.mix?null:()=>command("arrange",{...(cutReview.laneEdit?{laneEdit:cutReview.laneEdit}:cutReview.splice?{splice:cutReview.splice}:{rows:cutReview.rows}),revision:cutReview.cursor.revision})}/>}
    {versionViewer && <VersionViewer {...{session,zh}} initial={versionViewer.version} initialTime={versionViewer.time} activeVersion={run.version} latest={(candidate || completed) && file ? {...file,width,height,duration,ratio:session.ratio}:null} versions={snapshot.versions} close={()=>showVersion(null)} restore={!candidate && !running && !paused && run.status!=="waiting_input" && !sending ? v=>{showVersion(null); send(t(`恢复第 ${v} 版`,`Restore V${v}`),{restore:v});}:null}/>}
    {vector && file && <VectorEditor {...{file,session,run,zh}} busy={sending} initial={editIndex} close={()=>showVector(false)} save={args=>command("vector",args)}/>}
    {reframe && file && <ReframeDialog {...{file,session,run,zh}} busy={sending} initial={editIndex} close={()=>showFrame(false)} save={args=>command("reframe",args)}/>}
    {voiceCenter && file && <VoiceCenter key={runId} {...{file,run,sessionId,zh,catalog}} correction={voiceCenter.correction} current={voiceCenter.index || editIndex} at={voiceCenter.at} openMedia={canMix?(index,lane)=>{
      showVoices(false);selectShot(index);setMobilePreview(true);openMixer(index,lane);
    }:null} preferredScope={voiceCenter.scope} initialShots={selection} close={()=>showVoices(false)} busy={sending} refresh={()=>refreshCatalog(v=>v+1)} submit={command}/>}
    {conflict && <Modal label={t("检测到其他修改","Project changed")} className="ad-confirm" onClose={()=>setConflict(null)}>
      <h2>{t("其他窗口更新了工程","Another window updated this project")}</h2>
      <p>{t(`当前 V${run.version}，云端 V${conflict.run.version}。未覆盖你的本地输入。载入云端会放弃未保存的工程修改。`,`Local V${run.version}, saved V${conflict.run.version}. Your draft is intact. Loading the saved version discards unsaved edits.`)}</p>
      <footer><button type="button" onClick={()=>setConflict(null)}>{t("保留本地草稿","Keep local draft")}</button><button type="button" onClick={()=>adoptLatest(conflict)}>{t("载入已保存版本","Load saved version")}</button></footer>
    </Modal>}
    <ToolRail zh={zh} active={activeTool} tools={tools} locked={recording} choose={openTool}
      disabled={canMix?[...(mediaBusy || sending?Object.keys(lanes):[]),...(styleBlocked?["style"]:[])]:[]}/>
    <Inspector active={activeTool} close={closePanel} zh={zh} mixing={mixing}>
      {activeTool==="code" && <AnimationSource key={file.id} sources={file.sources} zh={zh}/>}
      <div ref={setReviewHost} hidden={!reviewing}/>
      {styling && <div hidden={activeTool!=="style"}>
        <StyleRevision key={styleDraft.key || file.id} initial={styleDraft.initial} disabled={styleBlocked} zh={zh} styles={director.styles} selected={selectedShots} scenes={file.scenes} close={()=>{setStyleDraft(null);closePanel();}} apply={(items,text)=>{
          command("message",{text,shotIds:items.map(s=>s.shotId),revision:run.revision,restyle:true,background});
        }}/>
      </div>}
      {canMix && mixOpen===file.id && <div className="vs-mix" hidden={!mixing}>
        <AnimationMixer openVoices={index=>showVoices({index})} combined={unsavedShots} height={height} locate={use=>{
          selectShot(use.index+1);
          const scene=file.scenes[use.index];
          const part=use.panel!=null && JSON.parse(file.sources[`scenes/${scene.index}.json`]);
          const offset=part?part.pieces.slice(0,use.panel).reduce((n,p)=>n+p.length,0):use.start || 0;
          player.current?.seek(scene.start+offset);
          openMixer(scene.index,use.lane || (use.layerId?"layer":"image"),use.layerId?{layerId:use.layerId}:{});
        }} correctVoice={!unsavedShots?(index,correction)=>showVoices({index,scope:"shot",correction}):null} recovered={recovery?.id===file.id?recovery.mix:null} playhead={()=>player.current?.time() ?? file.scenes[mixIndex]?.start ?? 0} review={(mix,index)=>{
          if (unsavedShots && planProblem(history.rows,true)) return setHold({code:"ANIMATION_EDIT_CONFLICT"});
          const rows=unsavedShots?history.rows:null;
          const focus=rows?Math.max(0,rows.findIndex(row=>row.shotId===file.scenes[index].shotId)):index;
          const start=rows?planSeconds(rows.slice(0,focus)):file.scenes[index].start;
          setHold(null);setCutReview({mix:rows?{...mix,rows}:mix,start,note:rows?t("分镜与混剪一起预览","Combined board and mix"):file.scenes[index].title,cursor:{sessionId,runId,steps,revision:run.revision}});
        }} width={width} seek={(i,time)=>{ selectShot(i+1); setView({id:runId,board:false,fileId:file.id,time:file.scenes[i].start+time}); setTab("preview"); player.current?.seek(file.scenes[i].start+time); }} targetLane={mixTarget} index={Math.min(mixIndex, file.scenes.length - 1)} setIndex={i=>{selectShot(i+1); player.current?.seek(file.scenes[i].start);}} key={recovery?.id===file.id?recovery.key:file.id} sessionId={sessionId} runId={runId} usage={run.usage} file={file} zh={zh} save={mix => command("mix", {...mix,revision:run.revision})} disabled={sending} onState={setMixState} active={mixing} />
      </div>}
      <div hidden={activeTool!=="settings"} className="vs-fields">
        <h3>{t("导演与项目","Director & project")}</h3>
        <div className="an-director-choice">
          <Choice zh={zh} aria-label={t("导演模型","Director")} value={director?.id || ""} disabled={sending || running || !!pendingCost || run?.busy || !!run?.pendingEdit || !!run?.usage.timing || candidate || (paused && run.usage.operation==="revoice") || recording || !models.length} onChange={e=>changeDirector(e.target.value)}>
            {!director && <option value="" disabled>{t("请选择导演模型","Select a director")}</option>}
            {models.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
          </Choice>
          {run && <button type="button" disabled={running || candidate || sending || recording || !!pendingCost || run.busy || !!run.pendingEdit || !!run.usage.timing || !["paused","completed","waiting_input"].includes(run.status)} onClick={()=>showDesign(true)}>{t("视觉约束","Design locks")} {run.usage.design?.color || (run.usage.design?.subject?"✓":"")}</button>}
          {catalog && !models.length && <button type="button" onClick={()=>refreshCatalog(v=>v+1)}>{t("重新加载","Reload")}</button>}
          {paused && run.usage.operation==="revoice"?<small>{t("当前只换声，不调用画面导演。","Voice-only pass. No visual director is called.")}</small>:running ? <small>{t("暂停后换模型","Pause to switch")}</small> : director && <details><summary>{completed && director.id!==run.channel ? t("下次修改使用 · 费率","Next edit · rates") : t("能力与费率","Details & rates")}</summary><p>{termsText(director)} {director.webSearch && t("支持联网。","Web access available.")} {t(`自查最多 ${director.reviewFrames} 帧。`,`Review up to ${director.reviewFrames} frames.`)}</p></details>}
        </div>
        {completed && file?.mode==="legacy" && <div className="an-script-note">
          <p>{t("旧版工程保留原始预览与下载。可尝试将简单 GSAP 时间轴转为一个可拆分的镜头。复杂脚本不能无损迁移。","Original preview and download stay available. Simple GSAP timelines can be converted to an editable shot; complex scripts cannot be migrated losslessly.")}</p>
          <button type="button" className="text-primary" disabled={sending || recording} onClick={()=>{
            setHold(null);setCutReview({legacy:true,start:0,cursor:{sessionId,runId,steps,revision:run.revision}});
          }}>{t("预览升级副本 · 免费","Preview upgrade · free")}</button>
        </div>}
        {completed && file?.mode==="svg" && <div className="an-director-choice">
          <button type="button" disabled={sending || recording} onClick={()=>showVector(true)}>{t("编辑矢量动效","Edit vector motion")}</button>
          <details><summary>{t("添加讲解","Add narration")}</summary>
            <textarea rows={3} maxLength={400} aria-label={t("讲解文案","Voice script")} placeholder={t("写下解说词，保留原 SVG","Enter narration, keep the SVG")} value={voiceCopy} onChange={e=>setVoiceCopy(e.target.value)}/>
            <button type="button" disabled={sending || recording || !voiceCopy.trim()} onClick={()=>command("vectorCopy")}>{t("创建 HTML 副本后选音色 · 免费复制","Copy to HTML, then choose voice · free copy")}</button>
          </details>
        </div>}
        <h3>{t("用量与计费","Usage & billing")}</h3>
        {!running && !paused && run?.status !== "waiting_input" && <label className="flex items-center gap-2 text-xs text-secondary-text"><input type="checkbox" disabled={!catalog?.backgroundReady && !background} checked={background} onChange={e => setBackground(e.target.checked)} />{catalog?.backgroundReady?t("允许下一版关页后继续生成并计费", "Allow background generation and billing for the next version"):t("后台制作暂不可用，请保持页面打开。","Background worker offline. Keep this page open.")}</label>}
        {(paused || run?.status==="waiting_input") && !run.busy && !pendingCost && !run.pendingEdit && !run.usage.timing && <ProductionLimits key={`${run.id}:${run.revision}`} run={run} zh={zh} busy={sending} ready={catalog?.backgroundReady} save={args=>command("limits",args)}/>}
        {run && <AnimationStatement key={run.id} sessionId={sessionId} run={run} zh={zh} />}
      </div>
    </Inspector>
    <section className="an-chat">
      <h1 className="an-heading">{t("创作对话", "Creative chat")}<small>{session.kind.toUpperCase()} · {session.ratio} · {duration}s</small></h1>
      <div className="an-messages" ref={messages} onScroll={e=>{const n=e.currentTarget; follow.current=n.scrollHeight-n.scrollTop-n.clientHeight<64;}} aria-live="polite">
        {groupProduction(session.messages).map(message => message.events ? <ProductionLog key={message.id} events={message.events} zh={zh} labels={TOOL_LABELS}/> : <article key={message.id} data-user={message.role === "user"}>
          {message.scene && <p className="mb-1 text-xs text-secondary-text">{t(`第 ${[message.scene].flat().join("、")} 镜`, `Scene ${[message.scene].flat().join(", ")}`)}{message.imageFrom && ` · ${imageMention(message.imageFrom,message.imageSlot,zh)}`}</p>}
          <DirectorMessage message={message} zh={zh}/>
          {message.plan && <div className="an-script-note"><strong><Clapperboard size={15}/>{message.plan.title || t("分镜脚本", "Storyboard")}</strong>
            <p>{message.plan.scenes.length} {t("镜", "shots")} · {message.plan.scenes.reduce((n,s) => n+s.duration,0)}s · {message.plan.captions === "off" || !message.plan.scenes.some(s => s.narration) ? t("无字幕", "No captions") : t("同步字幕", "Captions")}</p>
            <details><summary>{t("内容提纲", "Outline")}</summary>{message.plan.scenes.map((scene,i) => <p key={i}>{i+1}. {scene.title} · {scene.duration}s</p>)}</details>
            {message.plan === plan && <button type="button" disabled={recording} onClick={() => { switchView(true);setMobilePreview(true); }}>{t("查看分镜板 ↗", "View storyboard ↗")}</button>}
          </div>}
          {message.estimate && !(pendingScript && message === last) && <p className="mt-2 text-xs text-secondary-text">{t(`后续制作约 ${[...new Set(message.estimate)].join("–")} 积分，按实际用量结算，非上限。`, `Est. ${[...new Set(message.estimate)].join("–")} more credits. Not a cap.`)} {message.autoApproved && t("已自动确认", "Auto-approved")}</p>}
          {message.voiceSteps > 0 && !message.sound && <p className="mt-1 text-xs text-secondary-text">{t(`含 ${message.voiceSteps} 段解说，录制前请核对音色与积分。`, `Includes ${message.voiceSteps} narration clips. Check the voice and price before recording.`)}</p>}
          {message.threshold && <p className="mt-2 text-xs text-secondary-text">{t(`本版已达到 ${message.threshold} 积分暂停线，继续后不再自动暂停。`, `Reached ${message.threshold} credits. Resuming clears the threshold.`)}</p>}

        </article>)}
        {run && !candidate && <ProductionCard {...{file,run,session,zh,status}} disabled={sending || recording || rendering}
          preview={time=>{setMobilePreview(true);setTab("preview");setView({id:runId,board:false,fileId:file.id,time});playNow({id:file.id,time});}}
          review={()=>{setMobilePreview(true);setTab("preview");setView({id:runId,board:true});}}
          resolveTiming={async choice=>{
            if (choice==="retry" && !await ask(t("放弃的录音已结算，不自动退款。之后可更换音色或语速，继续制作需再次确认。","The settled take will not be refunded. Choose a different voice or speed before recording again."))) return;
            command("timing",{choice,revision:run.revision});
          }}
          pause={()=>command("pause")} resume={()=>command("resume")} retry={()=>setReload(n=>n+1)} changeVoice={()=>showVoices(true)}
          exportVideo={snapshot.serverExport && file?.mode!=="legacy" && deliverable ? renderVideo : null}/>}
        {run?.pendingEdit && <PendingRevision {...{run,file,zh}} busy={sending} resolve={apply=>command("resolveEdit",{nonce:run.pendingEdit.nonce,revision:run.revision,apply})}/>}
        {!run?.pendingEdit && run?.status === "waiting_input" && last?.kind === "script" && <ScriptApproval panel={activeTool} openPanel={openTool} host={reviewHost} summaryRef={approvalSummary} key={last.id} {...{sessionId,run}} question={{...last,plan:{...last.plan,scenes}}} revision={run.revision} intent={directBrief(session.messages[0]?.text)} channel={run.channel} narration={narration} send={send} sending={sending} zh={zh} />}
        {canMix && !run.usage.speech && missing > 0 && <div className="an-script-note">
          <p>{t(`本版含 ${missing} 段未配音文稿，可按需增加旁白`, `${missing} unvoiced lines. Add speech if desired`)}</p>
          {file.voiceSuggestion && <p>{t(`已保留建议音色「${file.voiceSuggestion.label}」，尚未授权录制。`,`Suggested voice: ${file.voiceSuggestion.label}. No recording authorized.`)}</p>}
          <button type="button" disabled={sending || recording || mediaBusy} onClick={() => showVoices(true)}>{t("在声音中心补录 →", "Record missing narration →")}</button>
        </div>}
        {!!reviews.length && <ReviewTakes key={runId} {...{reviews,file,zh}} disabled={sending || recording || !!file.mediaError} replace={!candidate?index=>{selectShot(index);showVoices({index,scope:"shot"});}:null}
          confirm={shotId=>command("heard",{revision:run.revision,shotId,confirmed:true})}/>}
        {candidate && <div className="an-script-note">
          {!!run.usage.reusedShots?.length && <p>{t(`第 ${run.usage.reusedShots.join("、")} 镜已复用试听，未重复扣费。`,`Shots ${run.usage.reusedShots.join(", ")} use saved samples at no extra charge.`)}</p>}
          <strong>{t("预览候选版，再决定是否应用","Review the candidate before applying")}</strong>
          <p>{t(`原版已保留。已消耗 ${run.usage.credits} 积分，放弃不退款。`,`Original preserved. ${run.usage.credits} credits used; discarding does not refund them.`)}</p>
          <div className="an-shot-tools">
            <button type="button" onClick={()=>showVersion(run.usage.fromVersion)}>{t("对比原版","Compare original")}</button>
            <button type="button" disabled={sending} onClick={()=>command("candidate",{revision:run.revision,apply:false})}>{t("保留原版","Keep original")}</button>
            <button type="button" disabled={sending || !!reviews.length || !file?.preview || !!file.mediaError} onClick={()=>command("candidate",{revision:run.revision,apply:true})}>{t("应用新版","Apply candidate")}</button>
          </div>
        </div>}
        {options.length > 0 && <div className="flex flex-wrap gap-2">{options.map(option => <button key={option} type="button" disabled={sending} onClick={() => send(option)} className="rounded-[10px] border border-divider px-3 py-1.5 text-xs text-primary-text hover:border-primary/50">{option}</button>)}</div>}
      </div>
      <footer className="an-footer space-y-2">
        <div className="an-billing space-y-2">
        <p className="flex items-center justify-between gap-2 text-xs text-secondary-text"><span className="flex items-center gap-1.5">{running && <LoaderCircle size={12} className="animate-spin" />}{status}</span>{run && <span>{t(`本版已用 ${run.usage.credits} 积分`, `${run.usage.credits} credits this version`)}</span>}</p>

        {running && !run.usage.background && <p className="text-xs text-secondary-text">{t("仅在本页可见时继续。切到后台会停止发起新步骤，已发出的请求仍可能结算。","New steps start only while this page is visible. In-flight requests may still be billed.")}</p>}
        {run?.usage.background && running && <p className="text-xs text-secondary-text">{t("已允许后台续跑，离开后仍可能产生费用。", "Background processing enabled. Usage may accrue after leaving.")}</p>}
        {(paused || run?.status === "waiting_input") && !run.busy && <button type="button" className="text-xs text-secondary-text underline" disabled={sending} onClick={endProduction}>{t("结束本轮", "End run")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && !run.usage.timing && run.usage.voicePending && !["revoice","nativeBackfill"].includes(run.usage.operation) && <button type="button" className="text-xs text-primary" disabled={sending} onClick={async () => {if(await ask(t("保留已录音频，明确放弃剩余人声？这不会补录缺段。","Keep existing clips and explicitly waive the missing narration?")))command("resume", { skipVoice: true });}}>{run.usage.voiceLead ? t("跳过人声，继续制作画面并计费", "Skip speech and resume billed visuals") : t("保留已有声音，跳过剩余旁白并完成", "Keep existing audio and finish without remaining narration")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && run.usage.researchPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipResearch: true })}>{t("跳过联网调研，继续制作", "Skip research and continue")}</button>}
        {paused && !pendingCost && !run.busy && !run.pendingEdit && run.usage.reviewPending && <button type="button" className="text-xs text-primary" disabled={sending} onClick={() => command("resume", { skipReview: true })}>{t("跳过自查，继续生成并计费", "Skip visual review and resume billing")}</button>}
        {background && !running && !paused && run?.status!=="waiting_input" && <button type="button" className="vs-review-link" onClick={()=>openTool("settings")}>{t("下一版已授权后台计费 · 修改","Background billing enabled · Edit")}</button>}
        {paused && pendingCost > 0 && <div className="space-y-2 rounded-lg bg-primary-muted p-3 text-xs text-primary-text">
          <p>{t("模型已返回，结果暂存。充值后按原价结算本步，不会再次调用模型或自动开始下一步。", "The result is on hold. Top up and settle at the original rate, without repeating the request or starting the next step.")}</p>
          <button type="button" className="rounded-lg bg-primary px-3 py-2 text-primary-btn-text" disabled={sending} onClick={() => command("settle")}>{t(`结算并取回结果 · ${pendingCost} 积分`, `Release result · ${pendingCost} credits`)}</button>
        </div>}
        {(running || paused && !pendingCost) && <div className="flex items-center justify-between gap-3 text-xs text-secondary-text">
          <span>{run.usage.pauseAt > 0 ? t(`达到 ${run.usage.pauseAt} 积分后暂停`, `Pause at ${run.usage.pauseAt} credits`) : t("已发出的调用仍会结算", "In-flight calls are billed")}</span>
          {paused && run.busy && <small>{t("正在保存在途结果","Saving outstanding work")}</small>}
        </div>}
        {hold && !hold.wait && <p role="alert" className="flex items-center justify-between gap-2 rounded-[10px] border border-divider px-3 py-2 text-xs text-primary-text"><span>{animationMessage(hold.code, zh)}</span>{(running || hold.refresh) && <button type="button" className="shrink-0 text-primary" onClick={() => { observe(null);setRetries(0); setHold(hold.refresh?{...hold,wait:true}:null); }}>{t("重试", "Retry")}</button>}</p>}
        </div>
        <form className="an-composer" onSubmit={event => { event.preventDefault(); void send(input); }}>
        <div className="vs-pills vs-chat-tools">
          <button type="button" disabled={recording} onClick={()=>openTool("settings")}>{director?.label || t("导演模型","Director")}</button>
          {reviewing && <><button type="button" onClick={()=>openTool("voice")}>{t("旁白","Voice")}</button><button type="button" onClick={()=>openTool("style")}>{t("风格","Style")}</button></>}

        {canMix && <button type="button" className="text-xs text-primary" disabled={recording || sending || mediaBusy || unsavedShots || dirty} onClick={()=>showFrame(true)}>{session.ratio} · {t("画幅","Frame")}</button>}
        {canMix && <button type="button" className="text-xs text-primary" disabled={recording || styleBlocked} onClick={()=>openTool("style")}>{t("风格","Style")}</button>}
        {canMix && <button type="button" className="text-xs text-primary" disabled={recording || sending || mediaBusy} onClick={()=>openTool("voice")}>{t("音色","Voice")}</button>}
        </div>
        {canMix && editIndex && <button type="button" className="rounded-full bg-primary-muted px-3 py-1 text-xs text-primary" title={selectionTime} onClick={() => selectShot(null)}>{t(`仅修改第 ${selectedShots.map(s=>s.index).join("、") || editIndex} 镜`, `Only shots ${selectedShots.map(s=>s.index).join(", ") || editIndex}`)} {selectedShots.length===1 && selectionTime} ×</button>}
        {canMix && editIndex && selection.length===1 && <ImageMention key={runId} scenes={file.scenes} zh={zh} disabled={sending || mediaBusy || recording} insert={({tag})=>{
          rememberMention({runId,tag});
          setInput(value=>{
            const prompt=value.trimStart().replace(/^@(?:分镜|scene)\s*\d+\s*[:：,，]?\s*/i,"");
            const prior=readMention(prompt);
            return `${tag} ${prompt.slice(prior?.tag.length || 0)}`;
          });
          requestAnimationFrame(()=>editor.current?.focus());
        }}/>}
          {input.trim() && (running || paused || candidate || run?.pendingEdit || recording) && <small role="status" className="text-secondary-text">{recording?t("录制结束后可发送。","Finish recording to send."):candidate?t("先应用或放弃候选版，输入仍保留。","Apply or discard the candidate before sending."):run?.pendingEdit?t("请先处理已保存的修订。","Resolve the saved revision first."):paused?t("请先继续或结束本轮，修改要求仍保留。","Resume or end this run before sending. Your text is kept."):t("制作中，可先写草稿。上一步完成后再发送。","Draft while production runs. Send after the current run ends.")}</small>}
          {input.length>2000 && <small role="alert">{t("含素材引用最多 2000 字，请精简。","Keep the prompt including mentions under 2,000 characters.")}</small>}
          <div className="an-reply">
          <textarea ref={editor} onKeyDown={sendOnEnter} rows={2} maxLength={2000} value={input} disabled={recording} onChange={event => setInput(event.target.value)} aria-label={t("修改要求", "Your request")} placeholder={running ? t("制作中，可以先写下一条修改要求…", "Producing. Draft your next edit…") : run?.status === "waiting_input" ? t("回复 Agent 的问题…", "Answer the agent…") : completed && file?.mode === "scenes" ? t("输入修改要求，或 @分镜2 只修改一镜…", "Describe changes or use @scene2 for a single scene…") : t("继续说说想怎么改…", "Describe the changes you want…")} className="min-w-0 flex-1 resize-none rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text focus:outline-none focus:border-primary/50" />
          <button type="submit" disabled={candidate || !!run?.pendingEdit || recording || running || paused || sending || !input.trim() || input.length>2000} aria-label={t("发送", "Send")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-btn-text disabled:opacity-40">{sending ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUp size={16} />}</button>
          </div>
        </form>
      </footer>
    </section>
    <section className="an-output">
      <div className="an-toolbar">
    {catalog?.account && editable && <ProjectDraft key={`${catalog.account}:${runId}:${editingId}`} account={catalog.account} sessionId={sessionId} run={run}
      script={pendingScript} ids={persisted.map(s=>s.shotId)} rows={unsavedShots?history.rows:null} mix={dirty?mixState.draft:null}
      index={mixIndex} disabled={recording || sending || mediaBusy} zh={zh} apply={draft=>{
        const base=pendingScript?editableShots(persisted):arrangementRows(persisted);
        setScriptEdits(draft.rows?{id:editingId,past:[base],rows:draft.rows,future:[]}:null);
        setMobilePreview(true);setView({id:runId,board:!draft.mix});setMixState(draft.mix?{id:fileId,busy:false,dirty:true,draft:draft.mix}:null);
        if (draft.mix) {
          const i=Math.max(0,Math.min(Number.isInteger(draft.index)?draft.index:0,persisted.length-1));
          recover({id:fileId,mix:draft.mix,key:requestKey()});selectShot(i+1);openMixer(i+1);
        } else {recover(null);setMixOpen(null);setTab("preview");}
      }}/>}


        {(canMix || canRetake) && <button type="button" aria-pressed={multi} disabled={recording || sending} onClick={()=>setMulti(v=>!v)}>{t("多选","Select")} {selectedShots.length || ""}</button>}
        {canRetake && <button type="button" disabled={sending || !selectedShots.length || selectedShots.some(s=>!s.ready || s.locked)} onClick={stageRetakes}>{t("重绘已选镜头","Redraw selection")}</button>}
        {canMix && selectedShots.length>0 && <button type="button" disabled={recording || sending || dirty || unsavedShots} onClick={()=>{
          const lock=selectedShots.some(s=>!s.locked);
          reviewTimeline({rows:arrangementRows(file.scenes).map(row=>selection.includes(row.shotId)?{...row,locked:lock}:row),start:selectedShots[0].start,note:lock?t("锁定所选镜头","Lock shots"):t("解锁所选镜头","Unlock shots")});
        }}>{selectedShots.some(s=>!s.locked)?t("锁定","Lock"):t("解锁","Unlock")}</button>}
        {scenes.length ? <>
          <button type="button" className="an-desktop-view" disabled={recording} aria-pressed={board} onClick={() => switchView(true)}>{t("分镜", "Board")}</button>
          <button type="button" className="an-desktop-view" disabled={pendingScript || !file?.preview || recording} aria-pressed={!board} onClick={() => switchView(false)}>{t("预览", "Play")}</button>
        </> : <strong>{t("预览", "Preview")}</strong>}<span className="an-wide">{width} × {height}</span>
        <div className="an-end" />
        {completed && file?.mode!=="legacy" && <button type="button" disabled={recording || styleBlocked || !catalog?.account || (session.kind!=="svg" && !canMix)} onClick={()=>{closePanel();showShelf(true);}}>{t("模板库","Templates")}</button>}
        {snapshot.versions?.length>0 && <button type="button" disabled={recording} onClick={()=>showVersion(snapshot.versions.find(v=>v!==run.version) || run.version)}>{t("历史版本","History")}</button>}

        {file?.sources && <button type="button" disabled={recording} aria-label={t("代码", "Code")} aria-pressed={activeTool==="code"} aria-expanded={activeTool==="code"} onClick={() => setTab(tab === "code" ? "preview" : "code")}><CodeXml size={16}/><span className="an-wide">{t("代码", "Code")}</span></button>}
        {(completed || snapshot.shared?.length > 0 || snapshot.versions?.some(v => v !== run?.version)) && <Flyout label={t("更多", "More")} icon={<Ellipsis size={16}/>}>
        {snapshot.versions?.some(v => v !== run?.version) && <Choice zh={zh} aria-label={t("恢复版本", "Restore version")} value="" disabled={candidate || recording || running || paused || sending || run?.status === "waiting_input"} className="ml-auto rounded-lg border border-divider bg-bg-card p-2 text-xs" onChange={async event => {
          const version = Number(event.target.value);
          if (version && await ask(t(`以第 ${version} 版新建一个副本？当前版本将保留。`, `Restore v${version} as a new copy? Your current version will be preserved.`))) send(t(`恢复第 ${version} 版`, `Restored v${version}`), { restore: version });
        }}><option value="">{t("恢复版本", "Restore version")}</option>{snapshot.versions.filter(v => v !== run?.version).map(v => <option key={v} value={v}>V{v}</option>)}</Choice>}
      {snapshot.shared?.length > 0 && <div className="flex flex-wrap gap-2 text-xs text-primary">{snapshot.shared.map(item => <button type="button" key={item.runId} disabled={sending} onClick={() => command("feedback", { runId: item.runId, share: false })}>{t(`取消分享 V${item.version}`, `Revoke V${item.version}`)}</button>)}</div>}
      {completed && file && <div className="flex flex-wrap items-center gap-3 text-xs text-secondary-text">
        <button type="button" disabled={sending} aria-pressed={Boolean(run.usage.favorite)} onClick={() => command("feedback", { favorite: !run.usage.favorite })} className="aria-pressed:text-primary">{run.usage.favorite ? t("★ 已收藏", "★ Saved") : t("☆ 收藏", "☆ Save")}</button>
        <span>{t("本版评分", "Rate version")} {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={`px-1 text-base ${run.usage.rating >= n ? "text-primary" : "opacity-50"}`} aria-label={`${n}/5`} disabled={sending} onClick={() => command("feedback", { rating: n })}>★</button>)}</span>
        {deliverable && file.mode !== "legacy" && <button type="button" className="text-primary" disabled={sending} onClick={async () => {
          if (await ask(t("持有链接的任何人都可以查看并保存本版画面和音轨。链接 7 天后过期，重新分享会使之前的链接失效。", "Anyone with the link can view and save this version including audio for 7 days. Creating a new link revokes the previous link."))) command("feedback", { share: true });
        }}>{t("分享此版", "Share version")}</button>}

      </div>}
        </Flyout>}
        {deliverable && <Flyout primary label={rendering ? t("导出中", "Exporting") : t("导出", "Export")} icon={<Download size={14}/>}>
        {snapshot.serverExport && completed && file && file.mode !== "legacy" && <button type="button" onClick={renderVideo} className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-xs text-primary-btn-text">{rendering ? t("取消导出", "Cancel export") : t("导出 MP4", "Export MP4")}</button>}
        {recordType ? <>
          <button type="button" data-dismiss disabled={recording || rendering} onClick={() => {
            if (board || tab !== "preview") { setView({ id:runId, board:false }); setTab("preview"); return; }
            player.current?.record();
          }}>{board || tab !== "preview" ? t("切到预览后录制", "Switch to preview to record") : t("本机录制", "Record locally")} {recordType.includes("mp4") ? "MP4" : "WebM"}</button>
          <p>{t("本机录制需共享当前标签页，保留工程音轨。", "Local recording requires sharing this tab. Project audio is included.")}</p>
        </> : !snapshot.serverExport && <p>{t("未启用云端 MP4，当前浏览器无法录制此预览。", "Cloud MP4 unavailable. This preview cannot be recorded here.")}</p>}
        {completed && file?.notices && <button type="button" onClick={()=>downloadBlob(new Blob([file.notices],{type:"text/plain;charset=utf-8"}),`${session.name}-credits.txt`)}>{t("下载素材署名与许可","Download credits & licenses")}</button>}
        {session.kind === "svg" && completed && file?.preview && <button type="button" className="rounded-lg border border-divider px-3 py-2 text-xs text-primary-text" onClick={() => downloadBlob(new Blob([standaloneDocument(file.preview, width, height, file.tracks,file.notices)], { type: "text/html;charset=utf-8" }), `${session.name}.html`)}>{t("下载 HTML", "Download HTML")}</button>}
        {file.scenes?.some(scene => scene.narration || scene.subtitles?.length) && <>
          <button type="button" onClick={() => downloadBlob(new Blob([subtitleFile(file.scenes,width)], { type:"application/x-subrip;charset=utf-8" }), `${session.name}.srt`)}>{t("下载字幕 SRT", "Download SRT")}</button>
          <button type="button" onClick={() => downloadBlob(new Blob([file.scenes.map(scene => scene.narration).filter(Boolean).join("\n\n")], { type:"text/plain;charset=utf-8" }), `${session.name}.txt`)}>{t("下载逐字稿 TXT", "Download transcript")}</button>
        </>}
        <button type="button" onClick={download} disabled={!completed || !file?.content} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-divider px-3 text-xs text-primary-text disabled:opacity-40"><Download size={14} />{session.kind === "html" ? t("下载 HTML", "Download HTML") : t("下载 SVG（无声）", "Download SVG (silent)")}</button>
        </Flyout>}
      </div>
      {canMix && !board && <details className="px-3 text-xs text-secondary-text"><summary>{t("剪辑快捷操作","Timeline shortcuts")}</summary>
        <p>{t("画面：拖动排序，拖边调整相邻镜头，Shift 多选。字幕和声音：拖动移动、拖边裁剪，方向键微调；Alt 调左边、Shift 调右边。拖动音效默认按重音吸附动作，按住 Alt 暂停吸附。M 静音、S 独听仅影响试听。","Drag shots to reorder or edges to roll a cut. Shift selects a range. Drag audio and captions to move or trim. Arrows nudge; Alt/Shift trim start/end. Effects snap by accent; hold Alt while dragging to bypass. M and S affect monitoring only.")}</p></details>}
      <ExportPanel exports={exportQueue} run={run} zh={zh} retry={deliverable && !rendering && snapshot.serverExport ? renderVideo:null}/>
      {unsavedShots && !pendingScript && !board && <button className="text-xs text-primary" onClick={()=>switchView(true)}>{t("分镜修改待保存，预览和导出仍使用原版。返回分镜","Shot edits are pending. Preview and export still use the saved version. Back to board")}</button>}
      {dirty && tab !== "mix" && <button className="text-xs text-primary" disabled={recording} onClick={() => setTab("mix")}>{t("素材修改尚未保存，预览和导出仍使用上一版。返回编辑", "Unsaved media edits are not in preview or exports. Return to editor")}</button>}
      {hold && !hold.wait && !running && <p role="alert" className="text-xs text-primary">{animationMessage(hold.code,zh)} <button type="button" onClick={()=>setHold(null)}>{t("关闭","Dismiss")}</button></p>}
      {!file && stageFile && <p role="status" className="text-xs text-secondary-text">{t("新片段载入中，当前仍在预览上一个保存点。","Loading the new cut. Preview shows the previous checkpoint.")}</p>}
      {file?.mediaError && <MediaFailure {...{file,zh}} disabled={sending || mediaBusy || recording} retry={()=>setReload(value=>value+1)} open={canMix?issue=>{
        const index=issue.index || 1;
        setMobilePreview(true);selectShot(index);
        openMixer(index,issue.panel?"references":issue.lane==="speech"?"voice":issue.lane,issue);
      }:null}/>}
      <div className="an-desk">
      {fileError?.id === fileId && fileId ? <p role="alert" className="m-auto text-sm text-secondary-text">{animationMessage(fileError.code, zh)} <button className="text-primary" type="button" onClick={() => setReload(value => value + 1)}>{t("重试", "Retry")}</button></p>
        : !board ? <AnimationPreview playRequest={playRequest?.id===stageFile.id ? playRequest : null} onPlayed={playNow} ref={player} key={stageFile.id} initialTime={view?.fileId === stageFile.id ? view.time : stageFile.initialTime} onRecording={setRecording} obscured={!!versionViewer || !!voiceCenter || reframe || vector || !!cutReview || designOpen || !!shelf} onMix={canMix ? openMixer : null} selectedScene={editIndex} selectedIds={selection} locks={stageFile.locks} onLane={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? reviewLane:null} onSplice={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? spliceShot : null} editTimeline={canMix && !dirty && !unsavedShots && !sending && !mediaBusy ? reviewTimeline : null} onSelectScene={(canMix || canRetake) && !sending ? selectShot : null} tracks={stageFile.tracks} sources={stageFile.sources} pictures={stageFile.pictures} captions={stageFile.captions} preview={stageFile.preview} width={session.width} height={session.height} duration={session.duration} zh={zh} scenes={run.usage.pendingVisuals?.length && !completed && !candidate?stageFile.scenes.map(s=>run.usage.pendingVisuals.includes(s.index)?{...s,ready:false}:s):stageFile.scenes} svg={session.kind === "svg"} exportName={deliverable && tab==="preview" ? session.name : null} onEdit={completed && !!file && !sending ? editScene : null} />
        : <DirectorBoard selectedIds={selection} selectShot={(canMix || canRetake) && !sending?selectShot:null} revise={(running || paused) && !pendingCost && !run.pendingEdit && !run.usage.timing && (!run.usage.scoped || run.usage.operation==="productionEdit") && !["revoice","nativeBackfill"].includes(run.usage.operation) ? scene=>{
            const original={title:scene.title,narration:scene.narration || "",transition:scene.transition || "cut",composition:scene.composition || "auto"};
            const spoken=run.usage.recordingEnabled;
            const canChangeLine=canReviseLine(scene,file,run.usage);
            setHold(null);stageDraft({...scene,...original,original,base:scene.description,spoken,canChangeLine,runId,nonce:requestKey()});
          }:null} {...{ session, plan, scenes, status, running, zh, editCopy, run, edits }} file={boardFile} onJump={file?.preview && !pendingScript && !unsavedShots ? (time,index) => {
            if ((canMix || canRetake) && !selection.includes(file.scenes[index-1]?.shotId)) selectShot(index);
            setView({ id:runId, board:false, fileId:file.id, time }); setTab("preview");
          } : null}/>}
      </div>
    </section>
  </AnimationWorkspace>;
}
