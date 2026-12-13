"use client";

import {memo} from "react";
import {Crosshair, X} from "lucide-react";
import {previewDocument,sceneDocument} from "@/lib/domain/studio/animation-templates";
import {frameClock,frameWindow} from "@/lib/video/frame-reference";

// Local still only: no renderer call on pause or scrub. Include the previous
// shot during a transition and retain absolute starts, clip windows and cues.
const FrameStill=memo(function FrameStill({file,width,height,duration,index,time,transition}) {
  const svg=file.mode==="svg";
  const pieces=svg?[]:frameWindow(file.scenes,index,transition).map(shot=>({
    ...shot,...JSON.parse(file.sources[`scenes/${shot.index}.json`]),ready:false,
  }));
  const body=svg?file.sources["animation.svg"]:sceneDocument(pieces,width,height,duration,file.captions,file.pictures);
  const doc=previewDocument(svg?"svg":"html",body,false,"",duration,time);
  return <svg aria-hidden="true" className="vs-frame-still" viewBox={`0 0 ${width} ${height}`}>
    <foreignObject width={width} height={height}>
      <iframe tabIndex={-1} title={frameClock(time)} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={doc}
        width={width} height={height} style={{width,height,border:0,maxWidth:"none",display:"block",background:"white"}}/>
    </foreignObject>
  </svg>;
});

export default function FrameReference({file,frame,session,zh,locate,clear,invalid,vision,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  const {time,index,transition}=frame;
  const {width,height,duration}=session;
  const label=file?.mode==="svg"?"SVG":t(`第 ${index} 镜`,`Shot ${index}`);
  return <div className="vs-frame-reference" aria-live="polite" data-invalid={!!invalid}>
    <button type="button" className="vs-frame-link" disabled={disabled || !!invalid} onClick={locate} title={t("定位到这一帧","Go to this frame")}>
      {(!invalid || frame.locked && !frame.invalid && file?.id===frame.fileId) && <FrameStill {...{file,width,height,duration,index,time,transition}}/>}
      <span><strong>{label} · {frameClock(time)}</strong>
        <small>{invalid || (transition?t("转场中 · 仅改进入镜头","Transition · incoming shot only"):!vision?t("仅依据时间与源码","Time and source only"):t("当前帧 · 仅改画面","Current frame · visual only"))}</small>
      </span>
      {!invalid && <Crosshair size={14}/>}
    </button>
    <button type="button" aria-label={t("移除当前帧引用","Remove frame")} disabled={disabled} onClick={clear}><X size={15}/></button>
  </div>;
}
