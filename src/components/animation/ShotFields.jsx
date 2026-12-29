"use client";

import {sourceNumbers} from "@/lib/video/storyboard-review";
import {compositions} from "@/lib/video/shot-composition";
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Redo2, Scissors, Trash2, Undo2 } from "lucide-react";
import { requestKey } from "@/lib/client-api";
import { HANDOFF_LIMIT,MAX_FILM_SECONDS,SHOT_TEXT_LIMIT,TIMELINE_SLOTS, cutScript, joinScript, moveShot, planProblem, planSeconds } from "@/lib/video/shot-plan";
import { narrationFits } from "@/lib/video/animation-director";
import {changeLine} from "@/lib/video/script-editor";
import { Choice } from "./DirectorControls";

export function ShotToolbar({history, travel, zh, disabled,finished}) {
  const rows=history.rows, problem=planProblem(rows,finished);
  const t=(cn,en)=>zh?cn:en;
  return <div className="an-shot-tools">
    <button type="button" disabled={disabled || !history.past.length} onClick={()=>travel(true)}><Undo2 size={14}/>{t("撤销","Undo")}</button>
    <button type="button" disabled={disabled || !history.future.length} onClick={()=>travel(false)}><Redo2 size={14}/>{t("重做","Redo")}</button>
    <span>{rows.length} {t("镜","shots")} · {planSeconds(rows)}s</span>
    {problem && <strong role="alert">{problem==="duration" ? t(`总时长需在 1–${MAX_FILM_SECONDS} 秒之间`,`Use 1–${MAX_FILM_SECONDS} seconds in total`) : t("请补齐标题、画面描述和时长（至少 0.5 秒）","Provide titles, visuals and at least 0.5s per shot")}</strong>}
  </div>;
}

export default function ShotFields({rows,i,update,zh,bound=false,verbatim=false,finished=false,disabled=false,locked=false,references=[],automatic=false,originals}) {
  const row=rows[i], next=rows[i+1], full=rows.length>=TIMELINE_SLOTS;
  const t=(cn,en)=>zh?cn:en;
  const patch=fields=>{
    const invalidate=!finished && ['narration','title','intent','description'].some(key=>key in fields && fields[key]!==row[key]);
    update(rows.map((s,k)=>k===i ? {...s,...fields,...(invalidate?{sources:[]}:{} )} : s));
  };
  const sources=sourceNumbers(row.sources,references.length);
  const replace=(count,...items)=>update([...rows.slice(0,i),...items,...rows.slice(i+count)]);
  const merged=!finished && next && joinScript(row,next);
  const long=!finished && !narrationFits(row.narration || "",row.duration);
  const move=step=>update(moveShot(rows,row.shotId,i+step));
  return <fieldset disabled={disabled || locked} className="an-shot-fields" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault(); if (!bound && !disabled && !locked) update(moveShot(rows,e.dataTransfer.getData("application/x-film-shot"),i));
  }}>
    {!bound && <div className="an-shot-tools">
      <button type="button" draggable={!disabled && !locked} title={t("拖动调整顺序","Drag to reorder")} onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("application/x-film-shot", row.shotId);}}><GripVertical size={16}/>{String(i+1).padStart(2,"0")}</button>
      <button type="button" disabled={!i} onClick={()=>move(-1)} aria-label={t("前移","Move earlier")}><ArrowUp size={14}/></button>
      <button type="button" disabled={!next} onClick={()=>move(1)} aria-label={t("后移","Move later")}><ArrowDown size={14}/></button>
      <button type="button" disabled={full} onClick={()=>replace(1,row,{...row,shotId:requestKey(),...(finished ? {source:row.source||row.shotId} : {})})}><Copy size={13}/>{t("复制","Copy")}</button>
      <button type="button" disabled={rows.length===1} onClick={()=>replace(1)}><Trash2 size={13}/>{t("删除","Delete")}</button>
    </div>}
    <label>{t("镜头标题","Shot title")}<input value={row.title} maxLength={80} onChange={e=>patch({title:e.target.value})}/></label>
    {!finished && <Choice zh={zh} aria-label={t("镜头构图","Composition")} value={row.composition || ""} onChange={e=>patch({composition:e.target.value || undefined})}>
      <option value="">{t("根据运镜自动构图","From direction")}</option>
      {compositions.map(([id,cn,en])=><option value={id} key={id}>{t(cn,en)}</option>)}
    </Choice>}
    {!finished && <details className="an-shot-guidance">
      <summary>{t("讲解重点、衔接与参考","Intent, handoff & references")} {sources.length?`· ${sources.length}`:""}</summary>
      <label>{t("本镜新信息","New idea")}<textarea rows={2} value={row.intent || ""} maxLength={120} onChange={e=>patch({intent:e.target.value})}/></label>
      <label>{next?t("如何引向下一镜","Handoff to next shot"):t("收尾画面","Final pose")}<textarea rows={2} value={row.handoff || ""} maxLength={HANDOFF_LIMIT} onChange={e=>patch({handoff:e.target.value})}/></label>
      {references.length>0?<>
        <p>{t("标记供核查的参考资料，不会加入朗读。改动事实描述后请重新勾选。","Mark sources for review, not narration. Recheck them after editing the claims.")}</p>
        {references.map((source,n)=><div key={source.url} className="an-shot-citation">
          <input aria-label={`${t("关联资料","Link source")} ${n+1}`} type="checkbox" checked={sources.includes(n+1)} onChange={e=>patch({sources:e.target.checked?[...sources,n+1]:sources.filter(i=>i!==n+1)})}/>
          <a target="_blank" rel="noreferrer" href={source.url}>{n+1}. {source.title} ↗</a>
        </div>)}
      </>:<small>{t("没有可引用的联网资料，请核对专名、数字和出处。","No web sources available. Check names, numbers and attribution.")}</small>}
    </details>}
    {!finished && <label>{t("画面与运镜","Visual direction")}<textarea rows={3} maxLength={SHOT_TEXT_LIMIT} value={row.description} onChange={e=>patch({description:e.target.value})}/></label>}
    <div className="an-shot-tools"><label>{t("时长（秒）","Seconds")}<input type="number" min={.5} max={MAX_FILM_SECONDS} step="any" value={row.duration || ""} onChange={e=>patch({duration:Number(e.target.value)})}/></label>
      <Choice zh={zh} aria-label={t("转场","Transition")} value={row.transition} onChange={e=>patch({transition:e.target.value})}>
        <option value="cut">{t("切入","Cut")}</option><option value="fade">{t("淡入","Fade")}</option><option value="slide">{t("滑入","Slide")}</option>
      </Choice>
    </div>
    {!finished && <><label>{verbatim?t("解说词 · 原文已锁定","Narration · locked"):t("解说词","Narration")} · {row.narration.length} {long && <strong>{verbatim?t("请延长时长","Extend shot"):t("建议精简","Shorten this line")}</strong>}
      <textarea readOnly={verbatim} rows={3} maxLength={400} value={row.narration} onChange={e=>{if (!verbatim) replace(1,changeLine(row,e.target.value,automatic,originals));}}/></label>
      {!bound && <div className="an-shot-tools">
        <button type="button" disabled={full} onClick={()=>replace(1,row,{shotId:requestKey(),title:"",description:"",narration:"",duration:5,transition:"cut"})}><Plus size={13}/>{t("插入","Insert")}</button>
        <button type="button" disabled={full || row.duration<1} onClick={()=>replace(1,...cutScript(row,requestKey()))}><Scissors size={13}/>{t("拆分","Split")}</button>
        <button type="button" disabled={!merged} title={next && !merged?t("合并将超过文本长度限制","Combined copy is too long"):undefined} onClick={()=>replace(2,merged)}>{t("合并下一镜","Join next")}</button>
      </div>}</>}
  </fieldset>;
}
