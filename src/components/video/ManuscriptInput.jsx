"use client";

import {useRef,useState} from "react";
import {FileUp, LockKeyhole} from "lucide-react";
import {MANUSCRIPT_LIMIT,sourceText,lockedRanges} from "@/lib/video/manuscript";
import "./manuscript.css";

export default function ManuscriptInput({brief,zh,edit,disabled,children}) {
  const {draft,manuscript,prepared}=brief;
  const t=(cn,en)=>zh?cn:en;
  const picker=useRef(null);
  const [error,setError]=useState("");
  const [reading,setReading]=useState(false);
  const mode=manuscript?.mode || "";
  const source=prepared?.source;
  const options=[["",t("自由创作","Freeform")],["exact",t("严格照稿","Verbatim")],["guided",t("沿主线优化","Adapt")]];
  const patch=values=>edit({manuscript:{...manuscript,...values},...(values.locks ? {
    lockedRanges:values.locks.length?lockedRanges(source,values.locks):[]
  }:{})});
  function select(next) {
    if (mode===next) return;
    setError("");
    const base=draft.manuscript || {text:draft.prompt,name:"",level:"rewrite",locks:[]};
    edit({manuscript:{...base,mode:next}});
  }
  async function importText(file) {
    if (!file) return;
    setReading(true);
    setError("");
    try {
      if (file.size>48000 || !/\.(txt|md)$/i.test(file.name)) throw new Error();
      const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      if (!text.trim() || text.includes("\0") || text.length>MANUSCRIPT_LIMIT) throw new Error();
      patch({text,name:file.name.slice(0,100),locks:[]});
    } catch {
      setError(t("请选择 UTF-8 的 TXT 或 Markdown 文件，最多 12,000 字符、48 KB。原稿未更改。","Use UTF-8 TXT or Markdown, up to 12,000 characters and 48 KB. The previous text is unchanged."));
    } finally {setReading(false);}
  }
  if (brief.kind!=="html") return children;
  return <>
    <div className="ms-switch" role="group" aria-label={t("创作方式","Writing mode")}>
      {options.map(([id,label])=><button type="button" key={id} disabled={disabled || reading}
        aria-pressed={id===mode} onClick={()=>select(id)}>{label}</button>)}
    </div>
    {!manuscript ? children : <fieldset disabled={disabled || reading} className="ms-editor">
      <div className="ms-line">
        {mode==="guided" ? <select aria-label={t("优化程度","Editing level")} value={manuscript.level} onChange={event=>patch({level:event.target.value})}>
          <option value="polish">{t("轻度润色","Proofread")}</option>
          <option value="rewrite">{t("优化表达","Improve flow")}</option>
          <option value="expand">{t("大纲扩写","Expand outline")}</option>
        </select> : <span>{t("只填需要朗读的原文，含标题和标点。","Enter only the text to be spoken, including punctuation.")}</span>}
        <input hidden ref={picker} type="file" accept=".txt,.md" onChange={e=>{importText(e.target.files?.[0]);e.target.value="";}}/>
        <button type="button" onClick={()=>picker.current?.click()}><FileUp size={14}/>{t("导入稿件","Import text")}</button>
      </div>
      <textarea className="ms-text" rows={5} aria-label={t("视频原稿","Manuscript")} value={manuscript.text}
        placeholder={mode==="exact"?t("粘贴完整旁白，按原文分镜、配音和生成字幕…","Paste the exact narration for speech and subtitles…"):
          t("粘贴稿件，或按顺序每行写一个要点。可在下方锁定原句…","Paste a draft or outline, one point per line. Lock wording below…")}
        onChange={e=>{setError("");patch({text:e.target.value,name:"",locks:[]});}}/>
      <div className="ms-line">
        <span>{manuscript.name && manuscript.name+" · "}{manuscript.text.length.toLocaleString("en-US")} / 12,000</span>
        {source && <span>{t(source.parts.length+" 段 · 预计 "+Math.ceil(brief.seconds)+" 秒",source.parts.length+" parts · ~"+Math.ceil(brief.seconds)+"s")}</span>}
      </div>
      {error && <span role="alert">{error}</span>}
      {prepared?.error==="locks" && <button type="button" onClick={()=>patch({locks:[]})}>{t("分段已变化，清除旧锁定","Segmentation changed. Clear previous locks")}</button>}
      {mode==="guided" && source && !prepared.error && <details>
        <summary><LockKeyhole size={13}/>{t("锁定原文","Lock wording")} · {source.locks.length}/{source.parts.length}</summary>
        <p>{t("勾选的段落逐字保留。编辑原稿后需重新勾选。","Checked parts stay verbatim. Editing the manuscript clears locks.")}</p>
        <div className="ms-parts">{source.parts.map((part,i)=><label key={part.start}>
          <input type="checkbox" checked={source.locks.includes(i+1)} onChange={e=>patch({
            locks:e.target.checked?[...source.locks,i+1]:source.locks.filter(n=>n!==i+1)
          })}/><span>{i+1}. {sourceText(source,part)}</span>
        </label>)}</div>
      </details>}
      <input type="text" className="ms-note" maxLength={4000} value={draft.scriptNotes || ""} aria-label={t("补充要求","Production notes")}
        placeholder={t("补充要求（选填，不朗读） · 如水墨画风、面向初中生","Optional notes for the director, excluded from narration")}
        onChange={e=>edit({scriptNotes:e.target.value})} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/>
    </fieldset>}
  </>;
}
