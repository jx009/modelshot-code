"use client";
import {useMemo,useState} from "react";
import {motionRows} from "@/lib/video/motion-edit";
import {Choice} from "./DirectorControls";
import {ChevronDown, Activity} from "lucide-react";

// Number by source order, not time. The same object keeps its name in the
// sound and motion pickers after a timing edit moves it past another object.
export function motionNames(part,zh) {
  const labels=new Map([["#cam",zh?"镜头运动":"Camera"]]);
  for (const piece of part?.pieces || [part]) {
    for (const {target} of piece?.tracks || []) {
      if (!labels.has(target)) labels.set(target,`${zh?"元素":"Element"} ${labels.size}`);
    }
  }
  return labels;
}

export default function MotionEditor({source,scene,edits=[],patch,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const [index,choose]=useState(0);
  const part=useMemo(()=>source?JSON.parse(source):null,[source]);
  const rows=useMemo(()=>part?motionRows(part,scene.duration):[],[part,scene.duration]);
  const labels=motionNames(part,zh);
  const row=rows[index];
  if (!row) return null;
  const matches=edit=>edit.segment===row.segment && edit.slot===row.slot;
  const prior=edits.find(matches);
  const current=prior || {segment:row.segment,slot:row.slot,start:row.start,duration:row.duration,ease:row.ease};
  function update(fields) {
    const motions=edits.filter(edit=>!matches(edit));
    if (fields) motions.push({...current,...fields});
    patch({motions});
  }
  return <details className="vt-narration">
    <summary className="vt-fold"><Activity size={15}/><span>{t("画面动效与节奏","Artwork timing")}</span><small>{rows.length}</small><ChevronDown size={15}/></summary>
    <fieldset disabled={scene.locked} className="vt-stack">
      <Choice zh={zh} value={index} aria-label={t("动作对象","Motion target")} onChange={e=>choose(Number(e.target.value))}>
        {rows.map((r,i)=><option key={i} value={i}>{i+1} · {labels.get(r.target)} · {(edits.find(m=>m.segment===r.segment && m.slot===r.slot)?.start ?? r.start).toFixed(2)}s</option>)}
      </Choice>
      <small>{t("原动画时间窗","Source window")} {row.from.toFixed(2)}–{row.to.toFixed(2)}s · {t("修改只影响本镜，不改声音。","Only this shot changes. Audio is kept.")}</small>
      <div className="an-mix-grid">
        {[["start","开始","Start"],["duration","时长","Duration"]].map(([key,cn,en])=><label key={key}>{t(cn,en)} (s)
          <input type="number" step="any" min={key==="duration"?.001:0} max={row.original} value={current[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>)}
        <Choice zh={zh} value={current.ease} aria-label={t("缓动","Easing")} onChange={e=>update({ease:e.target.value})}>
          {[["linear","匀速","Linear"],["in","加速","Ease in"],["out","减速","Ease out"],["inOut","先加速后减速","Ease both"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
        </Choice>
        <button type="button" className="vt-link" disabled={!prior} onClick={()=>update(null)}>{t("还原该动作","Reset motion")}</button>
      </div>
      {current.start+current.duration>row.original+.001 && <p role="alert">{t("动作超出原动画时长。","Motion exceeds the source.")}</p>}
    </fieldset>
  </details>;
}
