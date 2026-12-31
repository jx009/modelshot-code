"use client";

import {useEffect,useId,useMemo,useRef,useState} from "react";
import {FileUp,LockKeyhole,Check,PenLine,FileText,ListTree,Sparkles,AlignLeft,Plus,X} from "lucide-react";
import {FilmParameter} from "./FrameParameters";
import DemoEntry from "./DemoEntry";
import {importManuscript,importError,manuscriptTypes} from "@/lib/video/manuscript-import";
import {MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT,sourceText,lockedRanges} from "@/lib/video/manuscript";
import {sourceDraft,withoutManuscript} from "@/lib/video/writing-brief";
import {readTimedScript} from "@/lib/video/timed-script";
import "./manuscript.css";

function choices(zh) {
  return [
    ["auto",Sparkles,zh?"智能创作":"Automatic",zh?"由 AI 通读要求和原稿，决定怎么讲、保留哪些细节":"AI reads the brief and source to plan the narration"],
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
    const next=!manuscript && notes.length>4000 && notes.length<=MANUSCRIPT_LIMIT
      ? sourceDraft(draft,notes,"","",id) : sourceDraft(draft,manuscript?.text || "",notes,manuscript?.name,id);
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

// Tell the author right away that the storyboard was understood. Only the
// automatic modes can separate its pictures and times from the words to read.
function StoryboardNote({text,literal,zh,change}) {
  const script=useMemo(()=>readTimedScript(text),[text]);
  if (!script || script.kind==="none") return null;
  const {timed,cues:{length:count}}=script;
  return <p className="ms-storyboard" role="status">{literal
    ? (zh?`原稿里有 ${count} 段分镜，当前方式会把画面说明${timed?"和时间":""}也念出来。`:`This script holds ${count} storyboard cues. In this mode their pictures${timed?" and times":""} are read aloud.`)
    : (zh?`已识别 ${count} 段分镜。AI 会分清画面和旁白，画面说明不会念出来。${timed?"时间只作参考，镜头长度跟着配音走。":""}`
      :`${count} storyboard cues found. AI tells pictures from narration and never reads pictures aloud.${timed?" Times are a guide, and speech sets the shot lengths.":""}`)}
    {literal && change && <button type="button" onClick={change}>{zh?"改用智能创作":"Use automatic mode"}</button>}</p>;
}

export default function ManuscriptInput({brief,zh,edit,disabled,children,reading,setReading,draftError,screens}) {
  const {draft,manuscript,prepared}=brief;
  const t=(cn,en)=>zh?cn:en;
  const id=useId();
  const picker=useRef(null),shots=useRef(null),clipPicker=useRef(null);
  const [error,setError]=useState("");
  // 因为交来了截图或录屏，替作者把写稿方式换成了智能创作：记下原来的方式，可以改回去。
  const [swapped,setSwapped]=useState("");
  const mode=manuscript?.mode || "";
  const source=prepared?.source;
  const patch=values=>edit({manuscript:{...manuscript,...values},...(values.locks ? {
    lockedRanges:values.locks.length?lockedRanges(source,values.locks):[]
  }:{})});
  const automatic=manuscript?.level==="auto";
  const summary=manuscript?.level==="summary";
  const notes=manuscript?draft.scriptNotes || "":draft.prompt;
  const unbound=manuscript && !manuscript.name && !manuscript.locks.length && mode!=="exact";
  const combined=[notes,manuscript?.text].filter(Boolean).join("\n\n");
  // 一个入口收下所有东西：文档变成原稿，截图进截图清单；带图的 Markdown 两样都有。
  // source 可以是选中的文件、拖进来的内容（含文件夹、压缩包）或剪贴板里的图片。
  // 连着粘贴几张图时一张一张排队处理，不能因为上一张还在读就把后面的丢掉。
  const queue=useRef(Promise.resolve()),pending=useRef(0);
  function importFiles(source,origin) {
    if (disabled) return;
    pending.current++;
    setReading(true);
    queue.current=queue.current.then(()=>importNow(source,origin)).finally(()=>{
      if (!--pending.current) setReading(false);
    });
    return queue.current;
  }
  async function importNow(source,origin) {
    setError("");
    try {
      const result=screens?await screens.receive(source,origin):{document:[...source][0]};
      const text=result.document?await importManuscript(result.document):result.text;
      const name=(result.document?.name || result.name || "").slice(0,100);
      let style=draft.writing || currentStyle(manuscript);
      // 看图和配图都在智能写稿里做。原来选的是照念、润色、扩写，就换成智能创作，不让作者到提交时才碰壁。
      const swap=!!result.added && (text || manuscript) && !["auto","summary"].includes(style) && !manuscript?.locks.length;
      if (swap) { setSwapped(style); style="auto"; }
      if (text) edit({...sourceDraft(draft,text,notes,name,style),
        ...(manuscript?.text?{removed:{manuscript,writing:draft.writing,lockedRanges:draft.lockedRanges}}:{})});
      else if (swap) edit(sourceDraft(draft,manuscript.text,notes,manuscript.name,"auto"));
    } catch (error) {
      setError(importError(error,zh));
    }
  }
  const register=brief.kind==="html"?screens?.register:null;
  useEffect(()=>register?.(importFiles));
  if (brief.kind!=="html") return children;
  const formats=screens?t("要讲的内容：带截图的 Markdown、TXT、DOCX、ODT、SRT、VTT、文字版 PDF。选了截图、录屏、文件夹或压缩包也会自动放到对的地方","What to say: Markdown with screenshots, TXT, DOCX, ODT, SRT, VTT or text PDFs. Screenshots, recordings, folders and archives are also sorted to the right place")
    :t("支持 TXT、Markdown、DOCX、ODT、SRT、VTT 和文字版 PDF","TXT, Markdown, DOCX, ODT, SRT, VTT and text PDFs");
  const addShots=screens && <DemoEntry zh={zh} disabled={disabled || reading} ask={!!draft.demoAsk} onAsked={()=>edit({demoAsk:false})}
    onShots={()=>shots.current?.click()} onClip={()=>clipPicker.current?.click()}/>;
  const loadFile=<button type="button" className="ms-import" title={formats} disabled={disabled || reading} onClick={()=>picker.current?.click()}><FileUp size={15}/>{reading?t("读取中…","Reading…"):t("导入文稿","Import script")}</button>;
  const swappedNote=swapped && manuscript && automatic && <span className="ms-swapped" role="status">
    {t("带操作演示的视频由 AI 对着画面写稿，已把创作方式换成「智能创作」。","A film with a demonstration is written by AI against the screens, so the writing mode is now Automatic.")}
    <button type="button" onClick={()=>{edit(sourceDraft(draft,manuscript.text,notes,manuscript.name,swapped));setSwapped("");}}>{t("改回原来的方式","Switch back")}</button></span>;
  const exact=mode==="exact";
  const outline=manuscript?.level==="expand";
  const notesError=!!manuscript && brief.prompt?.length>4000;
  const sourceError=!notesError && !!manuscript?.text && !!prepared?.error;
  return <>
    <input hidden ref={picker} type="file" multiple={!!screens} accept={screens?manuscriptTypes+",.zip,image/png,image/jpeg,image/webp,video/*":manuscriptTypes} onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>
    {screens && <input hidden ref={shots} type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>}
    {screens && <input hidden ref={clipPicker} type="file" accept="video/*,.mp4,.mov,.webm,.mkv" onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>}
    {!manuscript ? <div className="ms-request">{children}<div className="ms-add">
      <button type="button" disabled={disabled || reading} onClick={()=>edit(notes.length>4000 && notes.length<=MANUSCRIPT_LIMIT?sourceDraft(draft,notes,""):sourceDraft(draft,""))}><Plus size={14}/>{t("添加原稿","Add script")}</button>
      {loadFile}
      {addShots}
      {draft.removed && <button type="button" disabled={disabled || reading} onClick={()=>edit({...draft.removed,removed:null,scriptNotes:draft.prompt})}>{t("恢复原稿","Restore text")}</button>}
      {error && <span role="alert">{error}</span>}
    </div>
      {notes.length>MANUSCRIPT_LIMIT && notes.length<=MIXED_INPUT_LIMIT && <small className="ms-limit-hint" role="status">
        {t(`智能创作会分别核对要求和正文。正文最多 ${MANUSCRIPT_LIMIT} 字符，创作要求另计 4000 字符。`,`AI checks the two limits separately. Up to ${MANUSCRIPT_LIMIT} characters of source text and 4000 characters of instructions.`)}
      </small>}
      <StoryboardNote text={notes} zh={zh}/>
    </div> : <fieldset disabled={disabled || reading} className="ms-editor ms-writing">
      <div className="ms-field ms-requirements">
        <div className="ms-caption">
          <label htmlFor={id+"-notes"}>{t("创作要求","Production notes")}</label>
          <small id={id+"-notes-hint"}>{t("选填 · 这部分不朗读","Optional · Excluded from narration")}</small>
        </div>
        <textarea id={id+"-notes"} aria-describedby={id+"-notes-hint"} aria-invalid={notesError} aria-errormessage={notesError?id+"-error":undefined} className="ms-note" rows={2} value={notes}
          placeholder={exact ? t("例如，用时间轴标出关键年份","For example, highlight the dates on a timeline")
            : summary ? t("例如，提炼成两分钟口播","For example, write a two-minute summary")
            : t("例如，多举例子，语气轻松","For example, use a friendly tone and everyday examples")}
          onChange={e=>edit({scriptNotes:e.target.value,prompt:e.target.value})}/>
        <StoryboardNote text={notes} zh={zh}/>
      </div>
      <div className="ms-field ms-source">
        <div className="ms-field-head">
          <div className="ms-caption">
            <label htmlFor={id+"-source"}>{t("视频原稿","Manuscript")}</label>
            <small id={id+"-source-hint"}>{t("必填","Required")}</small>
          </div>
          {mode==="guided" && !automatic && !summary && !outline && <select aria-label={t("优化程度","Editing level")} value={manuscript.level}
            onChange={e=>edit({writing:"rewrite",manuscript:{...manuscript,level:e.target.value}})}>
            <option value="polish">{t("轻度润色","Proofread")}</option>
            <option value="rewrite">{t("优化表达","Improve flow")}</option>
          </select>}
          {addShots}
          {loadFile}
        </div>
        <textarea id={id+"-source"} aria-describedby={id+"-source-hint"} aria-required="true" aria-invalid={sourceError} aria-errormessage={sourceError?id+"-error":undefined} className="ms-text" rows={5} value={manuscript.text}
          placeholder={exact ? t("输入或粘贴要逐字朗读的原文…","Type or paste the exact narration here…")
            : outline ? t("输入或粘贴大纲，每行一个要点…","Type or paste your outline, one point per line…")
            : t("输入或粘贴文章、讲稿或参考资料…","Type or paste your article, script or source material here…")}
          onChange={e=>{
            setError("");
            patch({text:e.target.value,name:"",locks:[]});
          }}/>
        <StoryboardNote text={manuscript.text} literal={!automatic && !summary} zh={zh} change={manuscript.locks.length?null:()=>edit(sourceDraft(draft,manuscript.text,
          [notes,exact && t("旁白逐字照原稿念，不改字。","Read my narration word for word.")].filter(Boolean).join("\n"),manuscript.name))}/>
      </div>
      {draftError && (manuscript.text || notesError) && <div id={id+"-error"} className="ms-input-error" role="alert">{draftError}</div>}
      <div className="ms-line ms-meta">
        {!manuscript.text && <span className="ms-formats">{formats}</span>}
        {manuscript.name && <span className="ms-file"><span title={manuscript.name}>{manuscript.name}</span>{t("请核对正文和朗读顺序","Check the text and reading order")}</span>}
        {source && <span>{automatic?t("提交后 AI 通读原稿，先出稿供你审核","AI reads the source after submission · review first")
          :summary?t("允许合并、删减和重排，先审稿","Condense and reorder · review first"):t(source.parts.length+" 段 · 预计 "+Math.ceil(brief.seconds)+" 秒",source.parts.length+" parts · ~"+Math.ceil(brief.seconds)+"s")}</span>}
        <span className="ms-count">{manuscript.text.length.toLocaleString("en-US")} / {MANUSCRIPT_LIMIT.toLocaleString("en-US")}</span>
        <button type="button" onClick={()=>edit(withoutManuscript(draft,manuscript))}><X size={13}/>{t("移除原稿","Remove script")}</button>
      </div>
      <div className="ms-line ms-actions">
        {unbound && automatic && manuscript.text && combined.length<=MIXED_INPUT_LIMIT && <button type="button" onClick={()=>edit({
          manuscript:null,prompt:combined,scriptNotes:"",lockedRanges:[]
        })}>{t("合并到智能创作","Combine in automatic mode")}</button>}
        {!manuscript.text && notes.trim() && notes.length<=MANUSCRIPT_LIMIT && <button type="button" onClick={()=>edit(sourceDraft(draft,notes,"","",draft.writing || currentStyle(manuscript)))}>{t("将创作要求移至原稿","Move instructions to script")}</button>}
        {draft.removed && <button type="button" onClick={()=>edit({...draft.removed,removed:manuscript.text?{manuscript,writing:draft.writing,lockedRanges:draft.lockedRanges}:null})}>{t("换回上一份","Restore previous")}</button>}
      </div>
      {error && <span role="alert">{error}</span>}
      {swappedNote}
      {prepared?.error==="locks" && <button type="button" onClick={()=>patch({locks:[]})}>{t("分段已变化，清除旧锁定","Segmentation changed. Clear previous locks")}</button>}
      {mode==="guided" && !automatic && !summary && source && !prepared.error && <details>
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
