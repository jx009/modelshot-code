"use client";

import {BookOpen, Download} from "lucide-react";
import BoardSection from "./BoardSection";
import {editableShots} from "@/lib/video/shot-plan";
import {downloadBlob} from "@/lib/video/export";
import {intactManuscript,lockedPart,manuscriptGroups,restorePart,usesEditorialPlan} from "@/lib/video/manuscript";
import {recognizeTour,tourLabel} from "@/lib/video/tour-scene";
import "../video/manuscript.css";

export default function ManuscriptReview({plan,scenes,edits,zh}) {
  const {manuscript:source}=plan;
  const t=(cn,en)=>zh?cn:en;
  const pending=edits && !edits.finished;
  const exact=source.mode==="exact";
  const groups=manuscriptGroups(source,plan.scenes);
  const current=new Map(scenes.map(row=>[row.shotId,row]));
  const covered=groups.filter(group=>group.rows.some(row=>current.get(row.shotId)?.narration?.trim())).length;
  const original=intactManuscript(source,plan.scenes);
  const saved=(text)=>downloadBlob(new Blob([text],{type:"text/plain;charset=utf-8"}),"manuscript.txt");
  if (usesEditorialPlan(source)) {
    const initial=new Map(plan.scenes.map(s=>[s.shotId,s]));
    const treatment=source.editorial?.treatment;
    const label=treatment==="digest"?t("精简摘要","Short digest"):treatment==="expand"?t("大纲扩写","Expanded outline")
      :treatment==="polish"?t("轻度润色","Light edit"):treatment==="adapt"?t("口播改编","Spoken adaptation"):t("总结改编","Adaptation");
    const draft=!scenes.length && ["write","review"].includes(plan.writing?.stage);
    const chars=draft ? (plan.writing.paragraphs || []).reduce((n,p)=>n+p.text.length,0)
      : scenes.reduce((n,s)=>n+(s.narration?.length || 0),0);
    const spoken=draft ? (chars?t("已保存初稿 "+chars+" 字符",chars+" draft chars saved"):t("待撰写口播稿","Awaiting draft"))
      : t("旁白 "+chars+" 字符",chars+" spoken chars");
    return <BoardSection icon={BookOpen} title={t("对照原文","Check sources")} className="ms-review"
      meta={<>{label} · {t("原文 "+source.text.length+" 字符",source.text.length+" source chars")} · {spoken}</>}>
      {(plan.writing?.meta?.brief || source.editorial?.intent) && <div className="ms-brief">
        {plan.writing?.meta?.brief && <div>
          <b>{t("创作要求 · 不朗读","Instructions · excluded from narration")}</b>
          <p className="ms-original">{plan.writing.meta.brief}</p>
        </div>}
        {source.editorial?.intent && <div>
          <b>{t("改编思路","Approach")}</b>
          <p>{source.editorial.intent}</p>
        </div>}
      </div>}
      {plan.writing?.meta?.storyboard && <div className="ms-pair">
        <b>{t("分镜说明 · 只用于画面，不朗读","Storyboard · visuals only, never read aloud")}</b>
        {plan.writing.meta.storyboard.cues.map(cue=>cue.picture && <p key={cue.id} className="ms-original">{cue.at} · {cue.picture}</p>)}
        {scenes.map((row,i)=>{
          const tour=recognizeTour({direction:row.description,narration:row.narration,request:[plan.writing.meta.brief,plan.writing.input?.raw].filter(Boolean).join("\n")});
          return tour && <p key={row.shotId} className="ms-original">{t(`第 ${i+1} 镜会播放本站的真实页面，鼠标按旁白依次点击：`,`Shot ${i+1} plays this site's real interface, clicking through: `)}{tourLabel(tour)}</p>;
        })}
      </div>}
      {!!source.editorial?.omissions?.length && <details>
        <summary>{t("查看初稿省略的内容","Passages left out of the first draft")}</summary>
        <div className="ms-scroll">{source.editorial.omissions.map(({reason,parts})=><div key={parts[0]} className="ms-pair">
          <b>{reason}</b>
          {parts.map(n=><p key={n}>{t("原文","Source")} {n} · {groups[n-1]?.original}</p>)}
        </div>)}</div>
      </details>}
      <div className="ms-line"><small>{t("可合并、删减和调整顺序。段落对应仅供核对，个人经验和数字请自行确认。","Review the source passages, including numbers and personal claims.")}</small>
        <button type="button" onClick={()=>saved(source.text)}><Download size={14} aria-hidden/>{t("下载原文","Download article")}</button></div>
      {scenes.length > 0 && <div className="ms-scroll">{scenes.map((row,i)=>{
        const before=initial.get(row.shotId);
        const refs=row.narration===before?.narration?before?.sourceParts:null;
        return <div className="ms-pair" key={row.shotId}><b>{i+1} · {row.title}</b>
          <div className="ms-compare"><div><small>{t("原文段落","Source passages")}</small>
            {refs?.length?refs.map(n=><span key={n}>{t("原文","Source")} {n} · {groups[n-1]?.original}</span>):<span>{t("已编辑，请重新核对","Edited · check source again")}</span>}</div>
            <div><small>{t("当前解说词","Current narration")}</small><span>{row.narration}</span></div></div></div>;
      })}</div>}
      <details><summary>{t("查看完整原文","Full article")}</summary><div className="ms-scroll ms-original">{source.text}</div></details>
    </BoardSection>;
  }
  return <BoardSection icon={BookOpen} title={t("原稿核对","Manuscript review")} className="ms-review" open
    meta={<>{exact?t("严格照稿","Verbatim"):t("沿主线优化","Adapted")} · {exact && original?t("已逐字核对","Text matched"):
      t(`已对应 ${covered}/${groups.length} 段`,`${covered}/${groups.length} parts mapped`)}</>}>
    <div className="ms-line">
      {source.original && <button type="button" onClick={()=>saved(source.original)}><Download size={14} aria-hidden/>{t("下载初稿","Download first draft")}</button>}
      <button type="button" onClick={()=>saved(source.text)}><Download size={14} aria-hidden/>{t("下载原稿","Download original")}</button>
    </div>
    {exact ? <details>
      <summary>{source.name || t("查看原稿","View original")} · {source.text.length} {t("字符","characters")}</summary>
      <div className="ms-scroll ms-original">{source.text}</div>
    </details> : <details open={!!pending}>
      <summary>{t("逐段对照","Compare wording")} · {t(`${source.locks.length} 段锁定`,`${source.locks.length} locked`)}</summary>
      {pending && <small>{t("默认采用当前解说词。可逐段换回原文，核对画面、专名和数字后再确认。","Current lines will be used. Restore individual parts and review visuals, names and numbers before approval.")}</small>}
      <div className="ms-scroll">{groups.map(group=>{
        const lines=group.rows.map(row=>current.get(row.shotId)).filter(Boolean);
        const same=lines.length===1 && lines[0].narration===group.original;
        const fixed=lockedPart(source,group.number);
        const changed=lines.length!==group.rows.length || lines.some((row,i)=>row.narration!==group.rows[i].narration);
        function choose(useOriginal) {
          edits.update(restorePart(edits.history.rows,editableShots(plan.scenes),group,useOriginal));
        }
        return <div key={group.number} className="ms-pair">
          <div className="ms-line">
            <b>{t("第 "+group.number+" 段","Part "+group.number)} · {fixed?t("锁定原文","Locked"):same?t("保留原文","Original"):changed?t("已编辑","Edited"):t("采用优化稿","Adapted")}</b>
            {pending && !fixed && !same && <button type="button" disabled={edits.disabled} onClick={()=>choose(true)}>{t("用原文","Use original")}</button>}
            {pending && !fixed && changed && <button type="button" disabled={edits.disabled} onClick={()=>choose(false)}>{t("用优化稿","Use suggestion")}</button>}
          </div>
          <div className="ms-compare">
            <div><small>{t("原稿","Original")}</small><span>{group.original}</span></div>
            <div><small>{t("当前解说词","Current narration")}</small>{lines.map(line=><span key={line.shotId}>{line.narration}</span>)}</div>
          </div>
        </div>;
      })}</div>
    </details>}
  </BoardSection>;
}
