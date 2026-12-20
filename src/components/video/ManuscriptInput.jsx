"use client";

import {useRef,useState} from "react";
import {FileUp,LockKeyhole,Check,PenLine,FileText,ListTree,Sparkles,AlignLeft,Plus,X} from "lucide-react";
import {FilmParameter} from "./FrameParameters";
import {importManuscript,importError,manuscriptTypes} from "@/lib/video/manuscript-import";
import {sourceText,lockedRanges} from "@/lib/video/manuscript";
import {sourceDraft,writingStyle,splitBrief} from "@/lib/video/writing-brief";
import "./manuscript.css";

function choices(zh) {
  return [
    ["auto",Sparkles,zh?"智能创作":"Automatic",zh?"识别要求和原稿，按需编排":"Follow the brief and any supplied text"],
    ["exact",FileText,zh?"严格照稿":"Verbatim",zh?"旁白和字幕保留原文":"Keep every word"],
    ["rewrite",PenLine,zh?"润色优化":"Adapt",zh?"保留顺序和细节，可锁定原句":"Improve the wording in order"],
    ["summary",AlignLeft,zh?"总结改编":"Summarize",zh?"提炼重点，合并重复段落，重新组织口播":"Select key ideas and restructure the story"],
    ["expand",ListTree,zh?"大纲扩写":"Expand outline",zh?"按要点写成连贯的解说":"Develop notes into a connected script"],
  ];
}
function currentStyle(source) {
  return !source?"auto":source.mode==="exact"?"exact":source.level==="polish"?"rewrite":source.level;
}

export function ManuscriptParameter({brief,zh,edit,disabled}) {
  if (brief.kind!=="html") return null;
  const {draft,manuscript}=brief;
  const mode=draft.writing || currentStyle(manuscript);
  const options=choices(zh);
  const [,icon,title]=options.find(([id])=>id===mode) || options[0];
  function select(id) {
    if (mode===id) return;
    const notes=manuscript?draft.scriptNotes || "":draft.prompt;
    if (id==="auto" && !manuscript?.text) {
      edit({manuscript:null,writing:"auto",prompt:notes,scriptNotes:"",lockedRanges:[]});
      return;
    }
    const next=sourceDraft(draft,manuscript?.text || "",notes,manuscript?.name,id);
    if (manuscript?.locks.length && next.manuscript.level!=="summary") {
      next.manuscript.locks=manuscript.locks;
      next.lockedRanges=draft.lockedRanges;
    }
    edit(next);
  }
  return <FilmParameter title={zh?"创作方式":"Writing mode"} variant="writing" width={298}
    icon={icon} label={title} disabled={disabled}>
    {close=><div className="vx-sound-options ms-options">{options.map(([id,Icon,label,help])=>
      <button type="button" key={id} aria-pressed={mode===id} disabled={!!manuscript?.locks.length && ["summary","auto"].includes(id)}
        onClick={()=>{select(id);close();}}><Icon size={16}/><span>{label}<small>{help}</small></span>{id===mode && <Check size={15}/>}</button>)}
      {!!manuscript?.locks.length && <small>{zh?"先解除原句锁定，才能重新编排。":"Unlock passages before restructuring."}</small>}
      <label className="ms-pace">{zh?"叙述节奏":"Pacing"}
        <select value={draft.pace || "natural"} onChange={e=>edit({pace:e.target.value})}>
          <option value="calm">{zh?"舒缓讲述":"Reflective"}</option>
          <option value="natural">{zh?"自然流畅":"Natural"}</option>
          <option value="brisk">{zh?"紧凑明快":"Brisk"}</option>
        </select>
      </label>
    </div>}
  </FilmParameter>;
}

export default function ManuscriptInput({brief,zh,edit,disabled,children,reading,setReading}) {
  const {draft,manuscript,prepared}=brief;
  const t=(cn,en)=>zh?cn:en;
  const picker=useRef(null);
  const [error,setError]=useState("");
  const mode=manuscript?.mode || "";
  const source=prepared?.source;
  const patch=values=>edit({manuscript:{...manuscript,...values},...(values.locks ? {
    lockedRanges:values.locks.length?lockedRanges(source,values.locks):[]
  }:{})});
  const automatic=draft.writing==="auto";
  const summary=manuscript?.level==="summary";
  const notes=manuscript?draft.scriptNotes || "":draft.prompt;
  const unbound=manuscript && !manuscript.name && !manuscript.locks.length && mode!=="exact";
  const mixed=unbound && splitBrief(manuscript.text);
  const combined=[notes,manuscript?.text].filter(Boolean).join("\n\n");
  function changeNotes(value) {
    const level=mode==="exact"?"exact":manuscript.level;
    if (automatic && !manuscript.locks.length && writingStyle(value,manuscript.text)!==level) {
      return edit(sourceDraft(draft,manuscript.text,value,manuscript.name));
    }
    edit({scriptNotes:value,prompt:value});
  }
  async function importText(file) {
    if (!file) return;
    setReading(true);
    setError("");
    try {
      const text=await importManuscript(file);
      edit({...sourceDraft(draft,text,notes,file.name.slice(0,100),draft.writing || currentStyle(manuscript)),
        ...(manuscript?.text?{removed:{manuscript,writing:draft.writing,lockedRanges:draft.lockedRanges}}:{})});
    } catch (error) {
      setError(importError(error,zh));
    } finally {setReading(false);}
  }
  if (brief.kind!=="html") return children;
  const loadFile=<button type="button" disabled={disabled || reading} onClick={()=>picker.current?.click()}><FileUp size={14}/>{reading?t("读取中…","Reading…"):t("导入文件","Import file")}</button>;
  return <>
    <input hidden ref={picker} type="file" accept={manuscriptTypes} onChange={e=>{importText(e.target.files?.[0]);e.target.value="";}}/>
    {!manuscript ? <div className="ms-request">{children}<div className="ms-add">
      <button type="button" disabled={disabled || reading} onClick={()=>edit(sourceDraft(draft,""))}><Plus size={14}/>{t("添加原稿","Add script")}</button>
      {loadFile}
      {draft.removed && <button type="button" disabled={disabled || reading} onClick={()=>edit({...draft.removed,removed:null,scriptNotes:draft.prompt})}>{t("恢复原稿","Restore text")}</button>}
      {error && <span role="alert">{error}</span>}
    </div></div> : <fieldset disabled={disabled || reading} className="ms-editor ms-writing">
      <label className="ms-requirements">{t("创作要求","Instructions")}<small>{t("仅指导创作，不朗读","Excluded from narration")}</small>
        <textarea className="ms-note" rows={2} maxLength={4000} value={notes} aria-label={t("创作要求","Production notes")}
          placeholder={t("例如，提炼成两分钟口播，保留我的亲身经历","For example, use my own story in a two-minute summary")}
          onChange={e=>changeNotes(e.target.value)}/>
      </label>
      <div className="ms-line">
        <span>{t("原稿","Source")} · {automatic && t("已识别为","Detected as ")}{choices(zh).find(([id])=>id===currentStyle(manuscript))?.[2]}</span>
        {unbound && automatic && manuscript.text && combined.length<=4000 && <button type="button" onClick={()=>edit({
          manuscript:null,prompt:combined,keepPrompt:combined,scriptNotes:"",lockedRanges:[]
        })}>{t("合并为创作要求","Use all as instructions")}</button>}
        {!manuscript.text && notes.trim() && <button type="button" onClick={()=>edit(sourceDraft(draft,notes,"","",draft.writing || currentStyle(manuscript)))}>{t("将上方文字移至原稿","Move instructions to script")}</button>}
        {draft.removed && <button type="button" onClick={()=>edit({...draft.removed,removed:manuscript.text?{manuscript,writing:draft.writing,lockedRanges:draft.lockedRanges}:null})}>{t("换回上一份","Restore previous")}</button>}
        {mode==="guided" && !summary && manuscript.level!=="expand" && <select aria-label={t("优化程度","Editing level")} value={manuscript.level}
          onChange={e=>edit({writing:"rewrite",manuscript:{...manuscript,level:e.target.value}})}>
          <option value="polish">{t("轻度润色","Proofread")}</option>
          <option value="rewrite">{t("优化表达","Improve flow")}</option>
        </select>}
        {loadFile}
      </div>
      <small className="ms-formats">{manuscript.name ? t("已提取正文，请核对文字、换行和朗读顺序。","Check the extracted wording, line breaks and reading order.") :
        t("支持 TXT、Markdown、文字版 PDF、DOCX、ODT、SRT、VTT","TXT, Markdown, text PDFs, DOCX, ODT, SRT and VTT")}</small>
      {mixed?.notes && <div className="ms-line ms-separate">
        <span>{t("开头可能包含创作要求","Possible instructions at the start")} · {mixed.notes.slice(0,46)}{mixed.notes.length>46?"…":""}</span>
        <button type="button" onClick={()=>{
          const next=[notes.trim(),mixed.notes].filter(Boolean).join("\n");
          if (next.length>4000) return setError(t("合并后的创作要求超过 4,000 字，请先精简。","Shorten the instructions to 4,000 characters."));
          setError("");
          edit(sourceDraft(draft,mixed.text,next,"",automatic?"auto":manuscript.level));
        }}>{t("分离创作要求","Separate instructions")}</button>
      </div>}
      <textarea className="ms-text" rows={5} aria-label={t("视频原稿","Manuscript")} value={manuscript.text}
        placeholder={mode==="exact"?t("只粘贴需要朗读的原文…","Paste the exact narration…"):
          t("粘贴文章、已有稿件或要点，要求写在上方…","Paste your article or outline. Keep instructions above…")}
        onChange={e=>{
          setError("");
          if (automatic && !manuscript.locks.length) edit(sourceDraft(draft,e.target.value,notes));
          else patch({text:e.target.value,name:"",locks:[]});
        }}/>
      <div className="ms-line">
        <span>{manuscript.name && manuscript.name+" · "}{manuscript.text.length.toLocaleString("en-US")} / 12,000</span>
        {source && <span>{summary?t("允许合并、删减和重排，先审稿","Condense and reorder · review first"):t(source.parts.length+" 段 · 预计 "+Math.ceil(brief.seconds)+" 秒",source.parts.length+" parts · ~"+Math.ceil(brief.seconds)+"s")}</span>}
        <button type="button" onClick={()=>edit({removed:manuscript.text?{manuscript,writing:draft.writing,lockedRanges:draft.lockedRanges}:null,manuscript:null,writing:"auto",prompt:notes,scriptNotes:"",lockedRanges:[]})}><X size={13}/>{t("移除原稿","Remove script")}</button>
      </div>
      {error && <span role="alert">{error}</span>}
      {prepared?.error==="locks" && <button type="button" onClick={()=>patch({locks:[]})}>{t("分段已变化，清除旧锁定","Segmentation changed. Clear previous locks")}</button>}
      {mode==="guided" && !summary && source && !prepared.error && <details>
        <summary><LockKeyhole size={13}/>{t("锁定原文","Lock wording")} · {source.locks.length}/{source.parts.length}</summary>
        <p>{t("勾选的段落逐字保留。编辑原稿后需重新勾选。","Checked parts stay verbatim. Editing the manuscript clears locks.")}</p>
        <div className="ms-parts">{source.parts.map((part,i)=><label key={part.start}>
          <input type="checkbox" checked={source.locks.includes(i+1)} onChange={e=>patch({
            locks:e.target.checked?[...source.locks,i+1]:source.locks.filter(n=>n!==i+1)
          })}/><span>{i+1}. {sourceText(source,part)}</span>
        </label>)}</div>
      </details>}
    </fieldset>}
  </>;
}
