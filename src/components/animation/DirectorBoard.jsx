"use client";

import ManuscriptReview from "./ManuscriptReview";
import BoardSection, {BoardField} from "./BoardSection";
import StoryOutline from "./StoryOutline";
import ScreenReview from "./ScreenReview";
import ScriptEditor from "./ScriptEditor";
import {lockedPart,usesEditorialPlan} from "@/lib/video/manuscript";
import {scoreLabel} from "@/lib/video/score-styles";
import {storyboardReview,actionClock,sourceNumbers} from "@/lib/video/storyboard-review";
import Sketch from "./ShotSketch";
import TakePlayer from "./TakePlayer";
import ShotFields, { ShotToolbar } from "./ShotFields";
import { planProblem } from "@/lib/video/shot-plan";
import { useMemo, useState } from "react";
import { downloadBlob } from "@/lib/video/export";
import { editorPlan, filmSpec, SPEC_FILE } from "@/lib/video/film-spec";
import { ListChecks, ChevronDown, AudioLines, Check, Clapperboard, Clock3, Download, Mic, Palette, SlidersHorizontal, Sparkles, Play, FileText, MessageSquareText, LockKeyhole } from "lucide-react";
import { directBrief } from "@/lib/video/animation-director";
import { Poster } from "./AnimationTimeline";
import { LogTime } from "./ProductionTime";

const pad = n => String(n).padStart(2, "0");
const clock = seconds => {
  const n=Math.round(seconds*10);
  return pad(Math.floor(n/600))+":"+pad(Math.floor(n/10)%60)+(n%10?"."+n%10:"");
};

export function productionPhase(run, session, zh) {
  const t = (a, b) => zh ? a : b;
  const { phase, targets = [], shots } = run.progress || {};
  const numbers = targets.join(zh ? "、" : ", ");
  if (run.status==="running" && run.usage?.pendingSave) return t("结果已暂存，正在恢复保存","Saving the returned result");
  if(phase==="illustrating" && run.usage?.artProgress) {
    const {done,total}=run.usage.artProgress;
    return t(`正在绘制插画 · 已完成 ${done}/${total} 张`,`Illustrating · ${done}/${total} pictures ready`);
  }
  if (phase==="queued") return t("排队中，空出名额后自动继续","Queued. Production will resume when a slot opens.");
  if (run.status==="running" && run.usage?.writingIssue==="script_duration") {
    return t("正在按时长调整稿件和配音分段","Fitting the script and voice clips to the available time");
  }
  if (phase==="retry") return t("进度已保存，稍后自动重试","Progress saved. Retrying shortly.");
  if (run.usage?.suggesting) return t("正在生成改稿建议","Preparing script suggestions");
  if (phase==="research") return t("查找资料与出处", "Researching sources");
  const writingStage=run.usage?.writingStage;
  if (writingStage==="write" && run.usage.writingIssue) return t("从已保存的位置继续补写口播稿","Continuing the narration from the saved draft");
  if (writingStage==="review" && run.usage.writingIssue==="script_numbers") return t("对照原文核对并修正稿件数字","Checking and correcting figures against the source");
  if (writingStage==="review" && run.usage.writingIssue==="script_evidence") return t("核对稿件要点和引用","Checking claims and citations");
  if (writingStage==="look") return t("逐张查看操作截图","Reading the screenshots");
  if (writingStage==="match") return t("给每段旁白配上截图和操作","Matching screenshots to the script");
  if (writingStage==="plan") return t("通读要求与原稿，梳理要点","Reading the brief and planning the script");
  if (writingStage==="write") return t("撰写完整口播稿","Writing the narration");
  if (writingStage==="review") return t("核对原意、细节与口播节奏","Reviewing the script and pacing");
  if (writingStage==="board") return t("按定稿设计连续分镜","Storyboarding the approved script");
  if (writingStage==="rebuild") {
    // 几张截图同时画，所以报的是画完了几张。
    const pages=run.usage.pageProgress;
    return pages ? t(`把操作截图重画成页面（已完成 ${pages.done} / ${pages.total} 张）`,`Rebuilding the screenshots as live pages (${pages.done} of ${pages.total} done)`)
      : t("把操作截图重画成页面","Rebuilding the screenshots as live pages");
  }
  if (phase==="voice") return numbers ? t(`正在为第 ${numbers} 镜配音`, `Recording shot ${numbers}`) : t("正在录制解说词", "Recording narration");
  if (run.status==="running" && run.usage?.artPlanning && !run.usage.artPlanning.directed && !run.usage.voicePending) {
    return t("正在设计插画和运镜","Planning illustrations and camera moves");
  }
  if (phase==="review") return t("检查关键帧与文字排版", "Reviewing frames and type");
  if (phase==="script") return t("编写脚本与设计镜头", "Writing the storyboard");
  if (phase==="check") return t("核对画面与时间轴", "Checking timeline");
  if (phase==="repair") return numbers ? t(`正在修正第 ${numbers} 镜画面`,`Correcting shot ${numbers}`) : t("正在修正画面","Correcting visuals");
  if (phase==="visual") {
    if (session.kind === "svg") return t("绘制图形与运动路径", "Drawing and choreographing");
    if (!numbers) return t("正在绘制画面","Drawing visuals");
    const title = targets.length === 1 && shots?.[targets[0]-1]?.title;
    return t(`绘制第 ${numbers} 镜`, `Rendering ${numbers}`) + (title ? ` · ${title}` : "");
  }
  if (phase==="preparing") return t("正在准备下一步","Preparing the next step");
  return t("正在同步制作进度","Syncing production progress");
}

function ReviewSummary({scenes,zh,references,story}) {
  const t=(cn,en)=>zh?cn:en;
  // Counts only. Judgements about wording or framing are not shown: a word
  // pattern cannot tell a weak opening from a deliberate one.
  const {layouts}=storyboardReview(scenes);
  const cited=scenes.filter(s=>sourceNumbers(s.sources,references.length).length).length;
  return <div className="an-board-review">
    <span>{t(`${layouts} 种已识别构图 · ${cited}/${scenes.length} 镜附核查资料`,`${layouts} identified compositions · ${cited}/${scenes.length} shots with references`)}</span>
    <small>{t("参考链接不代表事实已验证。请核对年代、名称和因果关系。","References are not verification. Check dates, names and causal claims.")}</small>
  </div>;
}

function ShotNotes({scene,references,zh,story}) {
  const t=(cn,en)=>zh?cn:en;
  const refs=sourceNumbers(scene.sources,references.length);
  const timing=scene.voiceDuration && actionClock(scene);
  if (!scene.intent && !scene.handoff && !scene.beat && !scene.focusPhrase && !refs.length && !timing && !scene.animation && !scene.acceptance?.length) return null;
  return <details className="an-shot-guidance">
    <summary>{t("导演说明与节奏","Direction & timing")}</summary>
    <dl className="an-facts">
      <BoardField label={t("画面要说明","Show")}>{story?.beats[scene.beat-1]?.proof}</BoardField>
      <BoardField label={t("关键短语","Cue")}>{scene.focusPhrase}</BoardField>
      <BoardField label={t("镜头意图","Intent")}>{scene.intent}</BoardField>
      <BoardField label={t("构图","Layout")}>{scene.layout!==scene.composition && scene.layout}</BoardField>
      <BoardField label={t("动画","Motion")}>{scene.animation!==scene.description && scene.animation}</BoardField>
      {!!scene.acceptance?.length && <BoardField label={t("验收","Checks")}><ul>{scene.acceptance.map((check,i)=><li key={i}>{check}</li>)}</ul></BoardField>}
      <BoardField label={t("衔接","Handoff")}>{scene.handoff}</BoardField>
      {timing && <BoardField label={t("建议动作点（镜内秒）","Suggested action beats (local seconds)")}>{[...timing.beats,timing.settle].join(' / ')}</BoardField>}
    </dl>
    {refs.map(i=><a key={i} href={references[i-1].url} rel="noreferrer" target="_blank">{t("待核资料","Reference")} {i} · {references[i-1].title} ↗</a>)}
  </details>;
}

export default function DirectorBoard({ session, plan, scenes, file, status, running, zh, run, onJump, edits,revise,selectedIds=[],selectShot,selectReady=true,fill,startFill,chatShot,multi }) {
  const [tab, setTranscript] = useState(null);
  const writing=edits && !edits.finished;
  const drafting=writing && plan?.writing?.stage==="approval";
  const transcript=tab ?? Boolean(writing && (drafting || edits.review || edits.suggesting || usesEditorialPlan(plan?.manuscript)));
  const t = (a, b) => zh ? a : b;
  const history = directBrief(session.messages[0]?.text).history;
  const references=run.usage.sources || [];
  const sourceSpec=file?.sources?.[SPEC_FILE];
  const stored=useMemo(()=>sourceSpec?editorPlan(JSON.parse(sourceSpec)):null,[sourceSpec]);
  const brief=stored?.story || stored?.scenes.length ? stored : plan;
  const originals=new Map(brief?.scenes.map(s=>[s.shotId,s]));
  const source=brief?.manuscript;
  const lockCopy=row=>{
    const prior=originals.get(row.shotId);
    return !!(prior?.verbatim || prior?.locked || prior?.captionsLocked || source && lockedPart(source,prior?.sourcePart));
  };
  const direction=brief?.visualDirection;
  function withNotes(row) {
    const prior=originals.get(row.shotId);
    if (!prior || prior.description!==row.description || prior.title!==row.title || prior.composition!==row.composition) return row;
    const same=(prior.narration || "")===(row.narration || "") && (prior.intent || "")===(row.intent || "");
    return {...prior,...row,...(same?{}:{beat:undefined,focusPhrase:undefined})};
  }
  function downloadSpec() {
    const spec=filmSpec({...brief,scenes:scenes.map(withNotes)},{portable:true});
    downloadBlob(new Blob([JSON.stringify(spec,null,2)],{type:"application/json;charset=utf-8"}),SPEC_FILE);
  }
  const style = file?.style || plan?.style || "";
  const colors = direction?.colors ? [direction.colors.background,direction.colors.text,direction.colors.accent] : style.match(/#[a-f0-9]{6}\b/gi);
  const palette = colors?.length >= 3 ? colors : history ? ["#ecdfc6", "#233b39", "#bd4931"] : ["#20263a", "#d1daef", "#ff864c"];
  const progress = edits ? null : run.progress;
  const saved = scene => scene.ready && !run.usage.pendingVisuals?.includes(scene.index);
  const ready = progress?.ready ?? scenes.filter(saved).length;
  const voices = progress?.spoken ?? scenes.filter(scene => scene.narration && scene.voiceId).length;
  const total = progress?.lines ?? scenes.filter(scene => scene.narration).length;
  const count = scenes.reduce((n,scene) => n + Array.from(scene.narration || "").length,0);
  const active = new Set(running ? progress?.targets : []);
  const recording = progress?.phase==="voice";
  const start = scenes.reduce((list, scene) => [...list, list.at(-1) + scene.duration], [0]);
  const duration = progress?.duration ?? session.duration;
  const review = drafting && brief.writing?.review;
  // A session without a title is named after the first 24 characters of the prompt.
  const prompt = session.messages[0]?.text || "";
  const autoName = prompt.length > 24 && session.name === prompt.slice(0, 24);
  const title = file?.title || brief?.title || (autoName && (brief?.writing?.meta?.title || brief?.story?.question)) || plan?.title || session.name;
  return <div className="an-board">
    <header><div className="an-kicker an-board-heading"><Clapperboard size={16}/>{drafting?t("口播稿","Narration"):t("分镜手稿", "Storyboard")}
        <span>{session.ratio}{Number.isFinite(duration) && <time title={duration+"s"}><Clock3 size={13} aria-hidden/>{clock(duration)}</time>}</span>
      </div>
      <h2>{title}</h2>
      {brief?.premise && brief.premise !== title && <p className="an-premise">{brief.premise}</p>}
      {review && <BoardSection icon={ListChecks} title={t("初稿审校","Editorial review")}
        meta={review.checked>0 && t("对照 "+review.checked+" 条原文要点",review.checked+" source points")}>
        <p>{review.note}</p>
        <ol className="an-review-changes">{review.changes.map(item=><li key={item.beat}>
          <strong>{brief.story?.beats[item.beat-1]?.point}</strong>
          <p>{item.reason}</p>
        </li>)}</ol>
        <small>{t("审校针对初稿，个人经历和数字请对照原文确认。","Review applies to the initial draft. Check personal accounts and figures against the source.")}</small>
      </BoardSection>}
      {source && <ManuscriptReview plan={brief} {...{scenes,edits,zh}}/>}
      {writing && (brief?.writing?.screens || brief?.scenes.some(scene=>scene.replay)) && <ScreenReview plan={brief} {...{scenes,edits,zh}}/>}
      {brief?.story && <StoryOutline key={run.id} brief={brief} open={!ready && !transcript} zh={zh} title={title}/>}
      {!drafting && direction && scenes.length>0 && <BoardSection icon={SlidersHorizontal} title={t("全片规格","Film spec")}
        meta={[direction.styleName || brief.genre, Number(start.at(-1).toFixed(3))+"s"].filter(Boolean).join(" · ")}>
        <dl className="an-facts">
          <BoardField label={t("创作目的","Purpose")}>{brief.purpose}</BoardField>
          <BoardField label={t("画面布局","Layout")}>{direction.layout}</BoardField>
          <BoardField label={t("运镜与动效","Motion")}>{direction.motion}</BoardField>
          {brief.arrangement && brief.originalMusic && <BoardField label={t("全片配乐","Film score")}>
            {brief.arrangement.style && <>{scoreLabel(brief.arrangement.style,zh)} · </>}{brief.arrangement.bpm} BPM
            {brief.arrangement.peakPhrase && <> · {t("重音","Accent")}「{brief.arrangement.peakPhrase}」</>}
          </BoardField>}
          {!!brief.acceptanceChecklist?.length && <BoardField label={t("验收清单","Acceptance checklist")}>
            <ul>{brief.acceptanceChecklist.map((item,i)=><li key={i}>{item}</li>)}</ul>
          </BoardField>}
        </dl>
        {(file || edits) && <button type="button" className="an-sheet-download" onClick={downloadSpec}><Download size={14}/>{t("下载","Download")} spec.json</button>}
      </BoardSection>}
      {style && <BoardSection icon={Palette} title={t("美术方向", "Art direction")}>
        <dl className="an-facts">
          <BoardField label={t("目标观众","Audience")}>{brief?.audience}</BoardField>
          <BoardField label={t("视觉风格","Visual style")}>{style}</BoardField>
        </dl>
      </BoardSection>}
      {scenes.length > 0 && <div className="an-milestones">
        {run.usage.sources?.length > 0 && <span>{run.usage.sources.length} {t("条来源", "sources")}</span>}
        <span>{t("脚本", "Script")} · {count} {t("字", "chars")}</span>
        {run.usage.artPlanning?.directed && run.usage.artProgress
          ? <span>{t("插画","Art")} · {run.usage.artProgress.done}/{run.usage.artProgress.total}</span>
          : !drafting && <span>{t("画面", "Visuals")} · {ready}/{scenes.length}</span>}
        {drafting ? null : file?.speechAsset || progress?.fullTrack ? <span>{t("整片人声", "Full narration")}</span> : total>0 && (run.usage.speech || run.usage.voicePending || voices > 0) && <span>{t("人声", "Voice")} · {voices}/{total}</span>}
        {run.usage.reviewed > 0 && <span>{t("复核", "Checked")} · {run.usage.reviewed} {t("帧", "frames")}</span>}
      </div>}
      <div className="an-kicker"><Sparkles size={14}/>{status}</div>
      <div className="an-sequence" aria-hidden>{scenes.map((scene, i) => <i key={i} style={{ flexGrow: scene.duration }} data-ready={!!saved(scene)} data-active={active.has(i+1)}/>)}</div>
      {scenes.length > 0 && <div className="an-board-tabs">
        <button type="button" aria-pressed={!transcript} onClick={() => setTranscript(false)}><Clapperboard size={14}/>{drafting?t("画面备注与时长","Visual notes & timing"):t("分镜卡", "Shots")}</button>
        <button type="button" aria-pressed={transcript} onClick={() => setTranscript(true)}><FileText size={14}/>{writing?t("稿件编辑","Script editor"):t("逐字稿", "Transcript")}</button>
      </div>}
      {writing && !drafting && !transcript && <ReviewSummary zh={zh} scenes={scenes.map(withNotes)} references={references} story={brief?.story}/>}
      {edits && <div className="an-shot-editor-bar">
        <ShotToolbar {...edits} zh={zh}/>
        {!edits.finished && edits.reviewPrice && <button type="button" className="an-primary-action" disabled={edits.disabled} onClick={edits.reviewPrice}>{t("核对声音和费用 →","Review audio & pricing →")}</button>}
        {edits.dirty && <div className="an-shot-tools">
          {!edits.finished && <span>{t("待确认脚本","Pending approval")}</span>}
          <button type="button" disabled={edits.disabled} onClick={edits.reset}>{t("还原修改","Discard edits")}</button>
          {edits.finished && <button type="button" className="an-primary-action" disabled={edits.disabled || !!planProblem(scenes,true)} onClick={edits.save}>{edits.combined?t("去混剪面板一起保存","Review board and mix"):t("保存为新版","Save as new version")}</button>}
        </div>}
      </div>}
    </header>
    {writing && (transcript || edits.review) && <div hidden={!transcript}><ScriptEditor key={edits.review?.id || edits.history.id} edits={edits} originals={originals} source={source} locked={lockCopy} zh={zh} hidden={!transcript}/></div>}
    {transcript && writing ? null : transcript && scenes.length ? <div className="an-manuscript" onPlayCapture={event => {
      for (const node of event.currentTarget.querySelectorAll("audio")) if (node !== event.target) node.pause();
    }}>
      {scenes.map((scene,i) => <article key={scene.shotId || i}>
        <div><time>{clock(start[i])}</time><h3>{scene.title}</h3></div>
        <div><p>{scene.narration}</p>
          {file && (scene.voiceId || file.speechAsset) && <TakePlayer scene={{...scene,start:start[i]}} file={file} zh={zh}/>}
        </div>
      </article>)}
    </div> : <div className="an-frames">
      {!scenes.length && [1,2,3].map(i => <div key={i} className="an-skeleton" data-active={running}><Sketch history={history} index={i} palette={palette}/></div>)}
      {scenes.map((scene,i) => {
        const source = scene.ready && file?.sources?.[`scenes/${scene.index || i+1}.json`];
        const fillable=fill?.shots.find(s=>s.shotId===scene.shotId);
        const locked=scene.locked || file?.scenes?.[i]?.locked;
        const action=edits?.dirty?t("先保存分镜","Save board first"):locked?t("画面已锁定","Visuals locked"):multi?t("多选","Select"):t("对话修改","Edit in chat");
        return <article key={scene.shotId || i} data-fillable={!!fillable} data-active={active.has(i+1) || selectedIds.includes(scene.shotId)}>
          <div className="an-card-top"><b>{pad(i+1)}</b><time>{clock(start[i])} – {clock(start[i+1])}</time>
            {(fillable || source && selectReady) && selectShot && !edits?.dirty && <button type="button" aria-pressed={selectedIds.includes(scene.shotId)} onClick={e=>selectShot(i+1,e.shiftKey?"range":e.ctrlKey || e.metaKey?"toggle":"pick")}>{selectedIds.includes(scene.shotId)?t("已选","Selected"):t("选中","Select")}</button>}
            {source && onJump ? <button type="button" onClick={() => onJump(start[i] + scene.duration * .35,i+1)}><Play size={12}/>{t("定位预览", "View shot")}</button> : source ? <Check size={15}/> : saved(scene) ? t("画面已保存","Visual saved") : fillable ? t("待生成","Missing") : t("构图草案", "Layout draft")}</div>
          <div className="an-frame-art" style={{aspectRatio:`${session.width}/${session.height}`}}>
            {source ? <Poster large source={source} scene={scene} width={session.width} height={session.height} captions={file.captions} pictures={file.pictures}/> : <Sketch {...{history,index:i,scene,palette}}/>}
            {source && chatShot && !fillable && <button type="button" className="vs-chat-shot" disabled={edits?.disabled || edits?.dirty || locked || file.scenes[i]?.shotId!==scene.shotId}
              aria-label={t(`第 ${i+1} 镜 · ${action}`,`Shot ${i+1} · ${action}`)} aria-pressed={selectedIds.includes(scene.shotId)}
              onClick={event=>{
                if (multi || event.shiftKey || event.ctrlKey || event.metaKey) return selectShot?.(i+1,event.shiftKey?"range":"toggle");
                chatShot(i+1);
              }}><span>{locked?<LockKeyhole size={14}/>:multi?<ListChecks size={14}/>:<MessageSquareText size={14}/>}{action}</span></button>}
          </div>
          <div className="an-copy">{edits && <>
            {edits.finished && <label className="an-lock"><input type="checkbox" disabled={edits.disabled} checked={!!scene.locked} onChange={e=>edits.update(edits.history.rows.map((row,k)=>k===i ? {...row,locked:e.target.checked} : row))}/>{t("锁定位置和画面","Lock position & visuals")}</label>}
            <ShotFields {...edits} originals={originals} bound={!!source && !usesEditorialPlan(source) && !edits.finished} verbatim={!!lockCopy(scene)} references={references} rows={edits.history.rows} i={i} zh={zh} locked={scene.locked}/>
          </>}
          {!edits && <h3>{scene.title}</h3>}
          {fillable && <button type="button" className="an-fill-shot" disabled={fill.disabled} onClick={()=>startFill([fillable])}>
            <Sparkles size={14}/>{t(`只生成第 ${scene.index} 镜画面`,`Generate shot ${scene.index} only`)}
          </button>}
          <ShotNotes story={brief?.story} scene={withNotes(scene)} {...{references,zh}}/>
          {source && run.usage.pendingVisuals?.includes(scene.index) && <small>{t("待重绘 · 当前为旧画面","Pending redraw · previous artwork")}</small>}
          {active.has(i+1) && <strong className="text-xs text-primary">{recording?t("正在配音","Recording"):t("正在制作画面","Drawing")}</strong>}
          {revise && scene.shotId && !scene.locked && <button type="button" className="text-xs text-primary" onClick={()=>revise(scene)}>{t("修订本镜","Revise shot")}</button>}
            {(!edits || edits.finished) && scene.narration && <p>{scene.voiced || scene.voiceId || file?.speechAsset || progress?.fullTrack ? <AudioLines size={15}/> : <Mic size={14}/>} {scene.narration}</p>}
            {(!edits || edits.finished) && (scene.narration ? <details><summary>{t("画面与运镜", "Visual direction")} · {scene.duration}s</summary>{scene.description}</details> : <p>{scene.description}</p>)}
          </div>
        </article>;
      })}
    </div>}
  </div>;
}

export function ProductionLog({ log, zh, labels }) {
  const { events } = log;
  const t = (a,b) => zh ? a : b;
  const tools = events.flatMap(event => event.tools || []);
  const shots = new Set(events.flatMap(event => event.shots || []));
  const voices = tools.filter(name => ["native_voice","library_voice"].includes(name)).length;
  const summary = [shots.size && t(`涉及 ${shots.size} 镜`, `${shots.size} shots touched`), tools.includes("review_frames") && t("关键帧复核", "Frames reviewed"), voices && t(`配音 ${voices} 次`, `${voices} recording calls`)].filter(Boolean);
  const names=[...new Set(tools)].filter(name=>Object.hasOwn(labels,name) && !name.startsWith("read_") && !["complete","contract_check"].includes(name));
  if (!summary.length && !names.length) return null;
  return <details className="an-process-history"><summary>
    <ListChecks size={15}/><span>{t("制作记录","Production log")}</span>
    <small>{summary.join(" · ") || t("查看详情","Details")}</small>
    <LogTime log={log} zh={zh}/><ChevronDown size={14}/>
  </summary>
    <ol>{names.map(name=>{
      const count=tools.filter(item=>item===name).length;
      return <li key={name}><span>{t(...labels[name])}</span><small>{t(`${count} 次`,`${count}×`)}</small></li>;
    })}</ol>
    {shots.size>0 && <div className="an-shot-list">{[...shots].map(index=><span key={index}><Check size={12}/>{pad(index)}</span>)}</div>}
  </details>;
}
