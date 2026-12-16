"use client";
import {MAX_FILM_SECONDS} from "@/lib/video/shot-plan";
import {recordingWindow} from "@/lib/video/audio-plan";

export default function RecordingFit({seconds,slot,total,locked,value,change,zh,whole}) {
  if (!Number.isFinite(seconds) || seconds<=slot || slot<=0) return null;
  const t=(cn,en)=>zh?cn:en;
  const tempo=recordingWindow(seconds,slot,{mode:"tempo"})?.tempo;
  const extra=Math.ceil(seconds-slot);
  const max=Math.floor((seconds-slot)*1000)/1000;
  return <section className="an-script-note">
    <strong>{t(`录音 ${seconds.toFixed(2)}s，当前可放 ${slot.toFixed(2)}s。请选择处理方式。`,`Recording: ${seconds.toFixed(2)}s. Available: ${slot.toFixed(2)}s. Choose how to fit it.`)}</strong>
    <div className="an-shot-tools">
      {tempo && <button type="button" aria-pressed={value?.mode==="tempo"} onClick={()=>change({mode:"tempo"})}>{t("保留全文 · 调速","Fit full recording")} {tempo}×</button>}
      {!locked && total+extra<=MAX_FILM_SECONDS && <button type="button" aria-pressed={value?.mode==="extend"} onClick={()=>change({mode:"extend"})}>{whole?t("延长最后一镜","Extend last shot"):t("延长本镜并顺延后续","Extend shot and ripple")} +{extra}s</button>}
      <button type="button" aria-pressed={value?.mode==="trim"} onClick={()=>change({mode:"trim",offset:0})}>{t("仅使用选段","Use excerpt")}</button>
    </div>
    {value?.mode==="trim" && <label>{t("只保留原录音的以下区间，可能截断语句。","Keep this range only. Words may be cut.")} {value.offset.toFixed(3)} – {(value.offset+slot).toFixed(3)}s
      <input type="range" min={0} max={max} step={.001} value={value.offset} onChange={e=>change({mode:"trim",offset:Number(e.target.value)})}/></label>}
    <p>{t("原文件不变。保存前请试听混音并核对字幕。","Original unchanged. Preview the mix and check captions before saving.")}</p>
  </section>;
}
