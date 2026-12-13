"use client";
import {useMemo,useState} from "react";
import {motionRows} from "@/lib/video/motion-edit";
import {Choice} from "./DirectorControls";

export default function MotionEditor({source,scene,edits=[],patch,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const [index,choose]=useState(0);
  const rows=useMemo(()=>source?motionRows(JSON.parse(source),scene.duration):[],[source,scene.duration]);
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
  return <details className="an-mix-options">
    <summary>{t("画面动效与节奏","Artwork timing")} · {rows.length}</summary>
    <fieldset disabled={scene.locked} className="grid gap-2">
      <Choice zh={zh} value={index} aria-label={t("动作对象","Motion target")} onChange={e=>choose(Number(e.target.value))}>
        {rows.map((r,i)=><option key={i} value={i}>{r.segment+1}.{r.slot+1} · {r.target} · {r.start.toFixed(2)}s</option>)}
      </Choice>
      <small>{t("原动画时间窗","Source window")} {row.from.toFixed(2)}–{row.to.toFixed(2)}s · {t("修改只影响本镜，不改声音。","Only this shot changes. Audio is kept.")}</small>
      <div className="an-mix-grid">
        {[["start","开始","Start"],["duration","时长","Duration"]].map(([key,cn,en])=><label key={key}>{t(cn,en)} (s)
          <input type="number" step="any" min={key==="duration"?.001:0} max={row.original} value={current[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>)}
        <Choice zh={zh} value={current.ease} aria-label={t("缓动","Easing")} onChange={e=>update({ease:e.target.value})}>
          {[["linear","匀速","Linear"],["in","加速","Ease in"],["out","减速","Ease out"],["inOut","先加速后减速","Ease both"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
        </Choice>
        <button type="button" disabled={!prior} onClick={()=>update(null)}>{t("还原该动作","Reset motion")}</button>
      </div>
      {current.start+current.duration>row.original+.001 && <p role="alert">{t("动作超出原动画时长。","Motion exceeds the source.")}</p>}
    </fieldset>
  </details>;
}
