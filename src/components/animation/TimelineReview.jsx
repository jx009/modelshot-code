"use client";

import {useEffect,useState} from "react";
import {X} from "lucide-react";
import Modal from "@/components/ui/Modal";
import {api} from "@/lib/client-api";
import {prepareAnimation} from "@/lib/video/animation-media";
import {planSeconds} from "@/lib/video/shot-plan";
import AnimationPreview from "./AnimationPreview";
import {animationMessage} from "./messages";

// Only the file projection is returned for previewOnly. The writer checks the
// original run cursor again on Apply, even if a second tab changed the project.
export default function TimelineReview({edit,session,zh,busy,apply,close,error}) {
  const [result,setResult]=useState(null), [attempt,retry]=useState(0);
  const t=(cn,en)=>zh?cn:en;
  const {rows,cursor,start,mix,splice,laneEdit,legacy}=edit;
  const {width,height}=session, baseDuration=legacy || mix || splice || laneEdit?session.duration:planSeconds(rows);
  useEffect(()=>{
    const controller=new AbortController(),signal=controller.signal;
    api(`/api/animation/agent?action=${legacy?"legacyCopy":mix?"mix":"arrange"}`,{method:"POST",signal,timeoutMs:45000,body:{...cursor,...(legacy?{zh}:mix || (laneEdit?{laneEdit}:splice?{splice}:{rows})),previewOnly:true}})
      .then(file=>prepareAnimation(file,{width,height,duration:mix?planSeconds(file.scenes):baseDuration},signal))
      .then(file=>{if(!signal.aborted)setResult({file,attempt});})
      .catch(e=>{if(!signal.aborted)setResult({error:e.code||"REQUEST_FAILED",attempt});});
    return ()=>controller.abort();
  },[attempt,rows,cursor,width,height,baseDuration,mix,splice,laneEdit,legacy,zh]);
  const current=result?.attempt===attempt?result:null;
  const duration=mix && current?.file ? planSeconds(current.file.scenes):baseDuration;
  const title=legacy?t("对照旧版检查动作和排版","Compare motion and layout with the original"):mix?t("混音与字幕试听","Mix & captions preview"):t("预览时间轴修改","Review timeline changes");
  return <Modal className="an-version-dialog" label={title} onClose={()=>{if(!busy)close();}}>
    <header><strong>{title}</strong><span>{current?.file?.scenes?.length ?? mix?.scenes?.length ?? rows?.length ?? "…"} {t("镜","shots")} · {duration}s</span>
      <button type="button" className="ml-auto" disabled={busy} onClick={close} aria-label={t("关闭","Close")}><X size={16}/></button></header>
    {current?.file ? <AnimationPreview {...current.file} savedMix={current.file} {...{zh,width,height,duration}} initialTime={Math.max(0,start-.8)}/> :
      <p role="status" className="m-auto">{current?.error?<>{animationMessage(current.error,zh)} <button type="button" className="text-primary" onClick={()=>retry(n=>n+1)}>{t("重试","Retry")}</button></>:t("正在对齐素材和音轨…","Aligning media…")}</p>}
    <footer>
      <span>{legacy?t("另建分镜工程，原版保留。请确认运动节奏与排版。","New storyboard project. Original kept. Check timing and layout."):edit.note} · {legacy?"":mix?t("试听不保存、不计费。","Preview only. No charges."):t("字幕、旁白与镜头音效随动。原版保留，不调用模型。","Captions, narration and cues follow their shots. No model calls. Original preserved.")}</span>
      {error && <p role="alert">{animationMessage(error,zh)}</p>}
      <button type="button" disabled={busy} onClick={close}>{mix?t("返回编辑","Back to editor"):t("保留原版","Cancel")}</button>
      {apply && <button className="an-primary-action" type="button" disabled={busy || !current?.file?.preview || !!error} onClick={apply}>{legacy?t("创建升级副本 · 免费","Create upgraded copy · free"):t("保存新版 · 0 积分","Save version · free")}</button>}
    </footer>
  </Modal>;
}
