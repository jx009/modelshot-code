"use client";
import StudioAudio from "./StudioAudio";
import { ProjectTime, RunTime } from "./ProductionTime";
import { elapsedText } from "./production-time";

import {Poster} from "./ShotPoster";
import {savedIntervals} from "@/lib/video/preview-window";
import {speechWarnings,narrationMissing} from "@/lib/video/clip-sources";
import { Play, CircleAlert, LoaderCircle } from "lucide-react";

// The file may lag behind the job snapshot while assets are being decoded.
// Never promote job completion to a delivery promise before the file is ready.
export function deliveryState(run,file) {
  if (!run) return "loading";
  if (run.status!=="running" && (run.usage.pendingCost || run.usage.pendingSave)) return "held";
  if (run.status!=="completed") return run.status;
  if (!file) return "loading";
  if (file.mediaError || !file.preview || !(file.content || file.downloadable)) return "unavailable";
  if (file.mode==="scenes" && narrationMissing(file,{nativeVoice:run.usage.speech,...run.usage})) return "voice";
  if (speechWarnings(file,run.usage).length) return "listen";
  return "ready";
}

// The composer and the delivery card must describe the same saved takes.
// Do not fall back to raw provider voice IDs, even on an older project.
export function narrationLabel(scenes,voices,fullTrack,zh) {
  const t=(cn,en)=>zh?cn:en;
  if (fullTrack) return t("整轨旁白","Full track");
  const takes=scenes.filter(scene=>scene.voiceId);
  if (!takes.length) return null;
  const speakers=new Set(takes.map(({speaker})=>speaker?`${speaker.provider}:${speaker.id}`:""));
  if (speakers.size>1) return t("多音色","Multiple voices");
  const speaker=takes[0].speaker;
  const label=speaker && voices?.find(p=>p.provider===speaker.provider)?.voices?.find(v=>v.id===speaker.id)?.label;
  return label && label!==speaker.id?label:t("旁白","Narration");
}

export default function ProductionCard({file,run,session,zh,status,preview,review,pause,resume,retry,changeVoice,voices,resolveTiming,disabled,fill,startFill,timing,previewFailed}) {
  const t=(cn,en)=>zh?cn:en;
  const state=deliveryState(run,file);
  const progress=run.progress;
  const scenes=progress?.shots || file?.scenes || [];
  const fullTrack=progress?.fullTrack ?? !!file?.speechAsset;
  const captions=progress?.captions ?? file?.captions;
  const duration=progress?.duration ?? session.duration;
  const saved=s=>s.ready && !run.usage.pendingVisuals?.includes(s.index);
  const voiced=s=>s.voiced ?? !!s.voiceId;
  const ready=progress?.ready ?? scenes.filter(saved).length;
  const intervals=file?.preview && !file.mediaError ? savedIntervals(file.scenes || [],run.usage.pendingVisuals) : [];
  const spoken=progress?.spoken ?? scenes.filter(s=>s.narration && voiced(s)).length;

  const lines=progress?.lines ?? scenes.filter(s=>s.narration).length;
  const gaps=scenes.filter(s=>s.narration && !voiced(s) && (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId)));
  const speech=run.usage.voicePending || run.usage.speech || spoken>0;
  const paused=state==="paused",waiting=state==="waiting_input",running=state==="running",finished=state==="ready";
  const fit=paused && run.usage.timing;
  const partial=paused && !fit && run.usage.voicePending && !run.busy;
  const targets=fill?.selected.length?fill.selected:fill?.shots;
  const legacyStop=state==="failed" && run.errorCode==="ANIMATION_STEP_LIMIT";
  const canResume=(paused || (legacyStop && file && !fill)) && !fill?.selected.length &&
    !run.usage.awaitingShots && !fit && !run.busy && !run.pendingEdit;
  if (finished) {
    const first=file.scenes?.find(saved);
    const source=first && file.sources?.[`scenes/${first.index}.json`];
    const narration=narrationLabel(file.scenes || [],voices,file.speechAsset,zh);
    const meta=[`V${run.version}`,`${duration}s`,scenes.length?t(`${scenes.length} 镜`,`${scenes.length} shots`):session.kind.toUpperCase(),narration].filter(Boolean);
    const elapsed = timing && `${t("本版耗时","Production time")} ${elapsedText(timing.elapsed, zh)}`;
    const total=timing?.projectElapsed!=null && t(`项目全程 ${elapsedText(timing.projectElapsed,true)}`,`Project total ${elapsedText(timing.projectElapsed,false)}`);
    return <button className="vs-delivery" type="button" disabled={disabled} onClick={()=>preview(0)} aria-label={[t("播放成片","Play film"), session.name, total, elapsed].filter(Boolean).join(" · ")}>
      <span className="vs-cover">{source && <Poster large {...{source}} scene={first} width={session.width} height={session.height} captions={file.captions} pictures={file.pictures}/>}<i><Play size={13} fill="currentColor"/></i></span>
      <span><small className="vs-ready-time">{t("成片已就绪","Ready to play")}<ProjectTime {...{timing,zh}}/>{elapsed && <span>{elapsed}</span>}</small><strong>{file.title || session.name}</strong><small>{meta.join(" · ")}</small></span>
    </button>;
  }
  const title=fit?t(`第 ${fit.index} 镜 · 旁白已录好，需调整时长`,`Shot ${fit.index} · Timing adjustment needed`):partial && gaps.length ? t(`还差 ${gaps.length} 段旁白`,`${gaps.length} missing voice clips`) :
    state==="listen" ? t("请复听已标记的旁白","Review flagged narration") : state==="unavailable" ? t("素材尚未加载完整","Media unavailable") :
    state==="loading" ? status || t("制作完成，正在加载预览","Production complete · loading preview") : state==="voice" ? t("缺少所选旁白","Missing narration") :
    state==="held" ? t("结果已保存，等待结算","Result held for settlement") :
    fill && (legacyStop || run.usage.awaitingShots) ? (fill.shots.length===1?t(`只差第 ${fill.shots[0].index} 镜画面`,`Only shot ${fill.shots[0].index} is missing`):t(`还有 ${fill.shots.length} 镜待生成`,`${fill.shots.length} visuals remaining`)) : status;
  return <div className="an-production an-state-card" data-state={state} role="status">
    <div>{running || (state==="loading" && !previewFailed)?<LoaderCircle size={15} className="animate-spin"/>:<CircleAlert size={15}/>}<small>{run.usage.illustration || file?.illustration ? t("插画视频","Illustrated film") : session.kind.toUpperCase()} · V{run.version} · {session.ratio} · {duration}s</small></div>
    <strong>{running && run.usage.artPlanning?.directed?t("正在生成插画","Generating illustrations"):title}</strong>
    {run.usage.artPlanning?.directed && run.usage.artProgress && <progress className="w-full" aria-label={t("插画进度","Image progress")} max={run.usage.artProgress.total} value={run.usage.artProgress.done}/>}
    {run.usage.artProgress && <p>{t("插画与参考图","Illustrations & references")} {run.usage.artProgress.done}/{run.usage.artProgress.total} · {run.usage.artProgress.spent} {t("积分","credits")}</p>}
    {running && run.usage.artPlanning?.planned>0 && !run.usage.artPlanning.directed && <p>{t("已规划画面","Pictures planned")} {run.usage.artPlanning.planned}/{run.usage.artPlanning.count}</p>}
    {timing && <RunTime key={run.serverAt} timing={timing} zh={zh}/>}
    {!!scenes.length && !run.usage.artPlanning?.directed && <><p>{t("画面","Visuals")} {ready}/{scenes.length}　{fullTrack?t("整轨旁白","Full narration"):speech && lines>0 && `${t("人声","Speech")} ${spoken}/${lines}`}　{captions && captions!=="off" && t("字幕","Captions")}</p>
      <div className="an-state-bars" role="progressbar" aria-label={t("画面进度","Shot progress")} aria-valuemin={0} aria-valuemax={scenes.length} aria-valuenow={ready}>{scenes.map(s=><i key={s.shotId||s.index} data-state={saved(s) && (fullTrack || !speech || !s.narration || voiced(s))?"ready":saved(s) || voiced(s)?"part":"pending"}/>)}</div></>}
    {intervals.length>0 && ready>0 && ready<scenes.length && <div className="an-saved-intervals">
      <small>{t("可预览范围","Ready to preview")}</small>
      {intervals.map(r=><button type="button" key={r.first} disabled={disabled} onClick={()=>preview(r.start)}>
        {t("镜头","Shots")} {r.first}{r.first!==r.last?`–${r.last}`:""} · {Number(r.start.toFixed(2))}–{Number(r.end.toFixed(2))}s
      </button>)}
    </div>}
    {run.usage.borrowed>0 && <small>{t(`已调配 ${run.usage.borrowed}s 镜头留白，保持全片总长，不裁剪人声。`,`Reallocated ${run.usage.borrowed}s of pauses. Total duration and speech are intact.`)}</small>}
    {fit && <>
      <p>{t(`画面 ${fit.slot}s，录音 ${fit.seconds.toFixed(2)}s。调整时长或语速复用本次录音，不重复扣费。`,`Shot ${fit.slot}s · take ${fit.seconds.toFixed(2)}s. Adjusting speed or duration reuses the saved take without another charge.`)}</p>
      <StudioAudio zh={zh} label={t("待调整录音","Take to adjust")} preload="metadata" src={`/api/assets/${encodeURIComponent(fit.asset)}`}/>
      <div className="an-shot-tools">
        {fit.tempo && <button type="button" disabled={disabled} onClick={()=>resolveTiming("tempo")}>{t(`保留片长 · ${fit.tempo}×`,`Keep length · ${fit.tempo}×`)}</button>}
        {fit.extend && <button type="button" disabled={disabled} onClick={()=>resolveTiming("extend")}>{t(`顺延至 ${session.duration+fit.extend}s`,`Extend to ${session.duration+fit.extend}s`)}</button>}
        <button type="button" disabled={disabled} onClick={()=>resolveTiming("retry")}>{t("放弃这条录音","Discard take")}</button>
      </div>
    </>}
    {run.usage.reusedShots?.length>0 && <p>{t(`已复用试听：${run.usage.reusedShots.join("、")} 镜 · 需完整复听后交付。`,`Reused samples: shots ${run.usage.reusedShots.join(", ")} · full review required.`)}</p>}
    {partial && <p>{status} {t("只补缺段，不重做已保存内容。","Only missing takes will be recorded.")}</p>}
    {fill && <p>{t("只生成所选画面，保留已有画面和配音。","Only selected visuals will be generated. Other artwork and recordings stay intact.")}</p>}
    <div className="an-shot-tools">
      {canResume && <button type="button" disabled={disabled} onClick={resume}>
        {partial?t("补录剩余段落","Retry missing clips"):run.usage.repairingShot?
          t(`从第 ${run.usage.repairingShot} 镜继续修正`,`Resume corrections at shot ${run.usage.repairingShot}`):t("继续制作","Resume")}
      </button>}
      {fill && <button type="button" disabled={disabled || fill.disabled} onClick={()=>startFill(targets)}>
        {targets.length===1?t(`只补第 ${targets[0].index} 镜画面`,`Fill shot ${targets[0].index} only`):fill.selected.length?t(`补生成已选 ${targets.length} 镜`,`Fill ${targets.length} selected shots`):t(`补齐缺少的 ${targets.length} 镜`,`Fill all ${targets.length} missing shots`)}
      </button>}
      {fill && fill.shots.length>1 && <button type="button" disabled={disabled} onClick={review}>{t("选择分镜","Choose shots")}</button>}
      {file?.preview && !file.mediaError && (!scenes.length || ready===scenes.length) && <button type="button" disabled={disabled} onClick={()=>preview(0)}>{t("预览已完成部分","Preview saved work")}</button>}
      {waiting && !run.pendingEdit && <button type="button" disabled={disabled} onClick={review}>{t("查看分镜","Review shots")}</button>}
      {running && <button type="button" disabled={disabled} onClick={pause}>{t("暂停制作","Pause")}</button>}
      {!run.pendingEdit && (partial || state==="voice") && file && <button type="button" disabled={disabled} onClick={changeVoice}>{t("选择音色","Choose voice")}</button>}
      {state==="unavailable" && <button type="button" onClick={retry}>{t("重新加载素材","Reload media")}</button>}
    </div>
  </div>;
}
