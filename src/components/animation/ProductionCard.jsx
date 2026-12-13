"use client";

import {Poster} from "./ShotPoster";
import {savedIntervals} from "@/lib/video/preview-window";
import {speechWarnings,narrationMissing} from "@/lib/video/clip-sources";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";

// The file may lag behind the job snapshot while assets are being decoded.
// Never promote job completion to a delivery promise before the file is ready.
export function deliveryState(run,file) {
  if (!run) return "loading";
  if (run.usage.pendingCost) return "held";
  if (run.status!=="completed") return run.status;
  if (!file) return "loading";
  if (file.mediaError || !file.preview || !file.content) return "unavailable";
  if (file.mode==="scenes" && narrationMissing(file,{nativeVoice:run.usage.speech,...run.usage})) return "voice";
  if (speechWarnings(file,run.usage).length) return "listen";
  return "ready";
}

export default function ProductionCard({file,run,session,zh,status,preview,review,pause,resume,retry,changeVoice,exportVideo,resolveTiming,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  const state=deliveryState(run,file);
  const scenes=file?.scenes || [];
  const saved=s=>s.ready && !run.usage.pendingVisuals?.includes(s.index);
  const ready=scenes.filter(saved).length;
  const intervals=savedIntervals(scenes,run.usage.pendingVisuals);
  const first=scenes.find(saved);
  const source=first && file.sources?.[`scenes/${first.index}.json`];
  const spoken=scenes.filter(s=>s.narration && s.voiceId).length;
  const voices=[...new Set(scenes.map(s=>s.speaker?.id).filter(Boolean))];
  const lines=scenes.filter(s=>s.narration).length;
  const gaps=scenes.filter(s=>s.narration && !s.voiceId && (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId)));
  const speech=run.usage.voicePending || run.usage.speech || spoken>0;
  const paused=state==="paused",waiting=state==="waiting_input",running=state==="running",finished=state==="ready";
  const fit=paused && run.usage.timing;
  const partial=paused && !fit && run.usage.voicePending && !run.busy;
  const title=fit?t(`第 ${fit.index} 镜 · 旁白已录好，需调整时长`,`Shot ${fit.index} · Timing adjustment needed`):partial && gaps.length ? t(`还差 ${gaps.length} 段旁白`,`${gaps.length} missing voice clips`) :
    state==="listen" ? t("请复听已标记的旁白","Review flagged narration") : finished ? t("影片已做好","Film ready") : state==="unavailable" ? t("素材尚未加载完整","Media unavailable") :
    state==="loading" ? t("正在读取工程","Loading project") : state==="voice" ? t("缺少所选旁白","Missing narration") :
    state==="held" ? t("结果已保存，等待结算","Result held for settlement") : status;
  return <div className="an-production an-state-card" data-state={state} role="status">
    <div>{finished?<Check size={15}/>:running?<LoaderCircle size={15} className="animate-spin"/>:<CircleAlert size={15}/>}<small>{session.kind.toUpperCase()} · V{run.version} · {session.ratio} · {session.duration}s</small></div>
    {finished && source && <button type="button" className="an-film-cover" disabled={disabled} onClick={()=>preview(0)} aria-label={t("从头播放成片","Play from start")}>
      <Poster large {...{source}} scene={first} width={session.width} height={session.height} captions={file.captions} pictures={file.pictures}/>
      <span>{t("播放","Play")} · {session.duration}s</span>
    </button>}
    <strong>{title}</strong>
    {!!scenes.length && <><p>{t("画面","Visuals")} {ready}/{scenes.length}　{file.speechAsset?t("整轨旁白","Full narration"):speech && `${t("人声","Speech")} ${spoken}/${lines}`}　{file.captions!=="off" && t("字幕","Captions")}</p>
      <div className="an-state-bars" aria-hidden="true">{scenes.map(s=><i key={s.shotId||s.index} data-state={saved(s) && (file.speechAsset || !speech || !s.narration || s.voiceId)?"ready":s.ready || s.voiceId?"part":"pending"}/>)}</div></>}
    {!finished && !file?.mediaError && ready>0 && ready<scenes.length && <div className="an-saved-intervals">
      <small>{t("可预览范围","Ready to preview")}</small>
      {intervals.map(r=><button type="button" key={r.first} disabled={disabled} onClick={()=>preview(r.start)}>
        {t("镜头","Shots")} {r.first}{r.first!==r.last?`–${r.last}`:""} · {Number(r.start.toFixed(2))}–{Number(r.end.toFixed(2))}s
      </button>)}
    </div>}
    {run.usage.borrowed>0 && <small>{t(`已调配 ${run.usage.borrowed}s 镜头留白，保持全片总长，不裁剪人声。`,`Reallocated ${run.usage.borrowed}s of pauses. Total duration and speech are intact.`)}</small>}
    {fit && <>
      <p>{t(`画面 ${fit.slot}s，录音 ${fit.seconds.toFixed(2)}s。调整时长或语速复用本次录音，不重复扣费。`,`Shot ${fit.slot}s · take ${fit.seconds.toFixed(2)}s. Adjusting speed or duration reuses the saved take without another charge.`)}</p>
      <audio controls preload="metadata" className="w-full h-9" src={`/api/assets/${encodeURIComponent(fit.asset)}`}/>
      <div className="an-shot-tools">
        {fit.tempo && <button type="button" disabled={disabled} onClick={()=>resolveTiming("tempo")}>{t(`保留片长 · ${fit.tempo}×`,`Keep length · ${fit.tempo}×`)}</button>}
        {fit.extend && <button type="button" disabled={disabled} onClick={()=>resolveTiming("extend")}>{t(`顺延至 ${session.duration+fit.extend}s`,`Extend to ${session.duration+fit.extend}s`)}</button>}
        <button type="button" disabled={disabled} onClick={()=>resolveTiming("retry")}>{t("放弃这条录音","Discard take")}</button>
      </div>
    </>}
    {!finished && run.usage.reusedShots?.length>0 && <p>{t(`已复用试听：${run.usage.reusedShots.join("、")} 镜 · 需完整复听后交付。`,`Reused samples: shots ${run.usage.reusedShots.join(", ")} · full review required.`)}</p>}
    {partial && <p>{status} {t("只补缺段，不重做已保存内容。","Only missing takes will be recorded.")}</p>}
    {finished && <p>{file.title || session.name} · {voices.length?`${voices.join(" / ")} · `:""}{run.usage.credits} {t("积分","credits")}</p>}
    <div className="an-shot-tools">
      {file?.preview && !file.mediaError && (finished || !scenes.length || ready===scenes.length) && <button type="button" disabled={disabled} onClick={()=>preview(0)}>{finished?t("播放成片","Play film"):t("预览已完成部分","Preview saved work")}</button>}
      {finished && exportVideo && <button type="button" disabled={disabled} onClick={exportVideo}>{t("导出 MP4","Export MP4")}</button>}
      {waiting && !run.pendingEdit && <button type="button" disabled={disabled} onClick={review}>{t("查看分镜","Review shots")}</button>}
      {finished && file.mode==="scenes" && !!lines && !file.speechAsset && <button type="button" disabled={disabled} onClick={changeVoice}>{spoken?t("换音色","Change voice"):t("添加配音","Add voice")}</button>}
      {running && <button type="button" disabled={disabled} onClick={pause}>{t("暂停制作","Pause")}</button>}
      {paused && !fit && !run.busy && !run.pendingEdit && <button type="button" disabled={disabled || run.errorCode==="ANIMATION_VOICE_LIMIT"} onClick={resume}>{partial?t("补录剩余段落","Retry missing clips"):t("继续制作","Resume")}</button>}
      {!run.pendingEdit && (partial || state==="voice") && file && <button type="button" disabled={disabled} onClick={changeVoice}>{t("选择音色","Choose voice")}</button>}
      {state==="unavailable" && <button type="button" onClick={retry}>{t("重新加载素材","Reload media")}</button>}
    </div>
  </div>;
}
