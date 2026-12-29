"use client";

import { useMemo,useState } from "react";
import { X } from "lucide-react";
import { ANIMATION_RATIOS,canvasSize,previewDocument,sceneDocument } from "@/lib/domain/studio/animation-templates";
import { reframePlan } from "@/lib/video/reframe";
import Modal from "@/components/ui/Modal";
import { Choice } from "./DirectorControls";
import AnimationPreview from "./AnimationPreview";

export default function ReframeDialog({file,session,run,initial,zh,close,save,busy}) {
  const t=(cn,en)=>zh?cn:en;
  const [ratio,changeRatio]=useState(session.ratio),[index,select]=useState((initial || 1)-1);
  const [frames,setFrames]=useState(()=>file.scenes.map(({camera})=>({fit:camera?.fit||"contain",x:camera?.x??50,y:camera?.y??50,zoom:camera?.zoom??1})));
  const active=frames[index], [width,height]=canvasSize(ratio);
  const update=patch=>setFrames(items=>items.map((item,i)=>index===i?{...item,...patch}:item));
  const preview=useMemo(()=>{
    const scenes=reframePlan(file.scenes,session.ratio,ratio,frames);
    const parts=scenes.map(row=>({...row,...JSON.parse(file.sources[`scenes/${row.index}.json`])}));
    return previewDocument("html",sceneDocument(parts,width,height,session.duration,file.captions,file.pictures),false,"",session.duration);
  },[file,session,frames,ratio,width,height]);
  const title=t("画幅与构图","Canvas & framing");
  return <Modal label={title} className="an-version-dialog" onClose={()=>{if (!busy) close();}}>
    <header><b>{title}</b><Choice zh={zh} aria-label={title} value={ratio} onChange={e=>changeRatio(e.target.value)}>{ANIMATION_RATIOS.map(r=><option key={r}>{r}</option>)}</Choice>
      <Choice zh={zh} value={index} aria-label={t("调整镜头","Adjust shot")} onChange={e=>select(Number(e.target.value))}>{file.scenes.map((s,i)=><option key={s.shotId} value={i}>{i+1} · {s.title}</option>)}</Choice>
      <button type="button" className="ml-auto" disabled={busy} onClick={close} aria-label={t("关闭","Close")}><X size={16}/></button></header>
    <AnimationPreview key={`${index}-${ratio}-${JSON.stringify(frames)}`} initialTime={file.scenes[index].start+file.scenes[index].duration*.4} {...{zh,width,height,preview}} pictures={file.pictures} duration={session.duration} safeArea/>
    <footer>
      <Choice zh={zh} aria-label={t("取景方式","Fit")} value={active.fit} onChange={e=>update({fit:e.target.value})}>
        <option value="contain">{t("模板重排 / 完整显示","Reflow / Fit")}</option><option value="cover">{t("铺满裁切","Fill & crop")}</option>
      </Choice>
      {[["x","水平","X",0,100,1],["y","垂直","Y",0,100,1],["zoom","缩放","Zoom",1,2,.05]].map(([key,cn,en,min,max,step])=><label key={key}>{t(cn,en)} {active[key]}<input className="block w-24" type="range" min={min} max={max} step={step} value={active[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>)}
      <button type="button" onClick={()=>setFrames(frames.map(()=>active))}>{t("应用到所有镜头","Apply to all")}</button>
      <p>{t("虚线为字幕安全区，不进入成片。铺满可能裁掉边缘，请逐镜检查。保留原版、音轨和文案，不调用模型。","Dashed safe area is preview-only. Check edge cropping. The original, audio and script are kept; no model calls.")}</p>
      <button type="button" disabled={busy || file.scenes.some(s=>s.locked)} className="an-primary-action" onClick={()=>save({ratio,frames,revision:run.revision})}>{file.scenes.some(s=>s.locked)?t("请先解锁镜头","Unlock shots first"):t("另存新版 · 0 积分","Save version · free")}</button>
    </footer>
  </Modal>;
}
