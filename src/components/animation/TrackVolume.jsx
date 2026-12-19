"use client";

import {useRef} from "react";
import {Volume2, VolumeX} from "lucide-react";
import {Flyout} from "./AnimationWorkspace";

export default function TrackVolume({zh,lane,label,volume,locked,muted}) {
  const {levels,saved,editable,busy,change}=volume;
  const value=levels[lane], base=saved[lane];
  const t=(cn,en)=>zh?cn:en;
  const title=t(`${label}音量`,`${label} volume`);
  const percent=`${Math.round(value*100)}%`;
  const disabled=busy || (editable && locked);
  const drag=useRef(null);
  const Icon=muted || !value ? VolumeX : Volume2;
  const name=label==="原创配乐" ? "原创" : label==="自选配乐" ? "自选" : label;
  const hint=editable && locked ? t("轨道已锁定，解锁后可调节。","Unlock the track to adjust its volume.")
    : editable ? t("松手写入草稿，保存新版后导出生效。","Release to edit the draft. Save a new version before exporting.")
    : t("仅调节当前预览，不影响导出。","Preview only. Exports keep the saved mix.");
  function finish(event) {
    const gesture=drag.current;
    if (!gesture || gesture.id!==event.pointerId) return;
    drag.current=null;
    if (!editable || gesture.next==null) return;
    const cancel=disabled || event.type!=="pointerup" || gesture.next===gesture.start;
    change(lane,cancel ? null : gesture.next,true);
  }
  return <Flyout className="an-track-volume" align="left" up label={title} hint={percent}
    icon={<><Icon size={14}/><em>{name}</em><b data-changed={value!==base}>{percent}</b></>}>
    <div className="an-volume-heading"><strong>{title}</strong><output>{percent}</output></div>
    <input type="range" min={editable && lane==="voice"?1:0} max={100} step={1}
      aria-label={title} aria-valuetext={percent} value={Math.round(value*100)} disabled={disabled}
      onPointerDown={event=>{
        if (!editable || event.button!==0 || !event.isPrimary || disabled) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current={id:event.pointerId,start:value};
      }}
      onChange={event=>{
        if (disabled) return;
        const next=event.target.valueAsNumber/100;
        if (drag.current) drag.current.next=next;
        change(lane,next,!drag.current);
      }}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}/>
    <div className="an-volume-footer">
      <small>{muted ? t("当前监听已静音，请检查 M / S。","Muted in preview. Check M / S.") : hint}</small>
      <button type="button" disabled={disabled || value===base} onClick={()=>change(lane,base,true)}>{t("恢复","Reset")}</button>
    </div>
  </Flyout>;
}
