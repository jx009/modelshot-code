"use client";

import {useEffect,useId,useMemo,useRef,useState} from "react";
import {FileUp,LockKeyhole,FileText,Sparkles,Plus,X} from "lucide-react";
import DemoEntry from "./DemoEntry";
import ManuscriptTools,{LockedTextarea} from "./ManuscriptTools";
import {importManuscript,importPastedArticle,importError,manuscriptTypes} from "@/lib/video/manuscript-import";
import {pastedArticleText} from "@/lib/video/screen-intake";
import {readingCopy} from "@/lib/video/article-text";
import {MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT} from "@/lib/video/manuscript";
import {mergeLock,moveLocks,validLocks} from "@/lib/video/manuscript-edit";
import {sourceDraft,importedDraft,withoutManuscript,previousManuscript,incomingScript,pastedScript,productionBrief} from "@/lib/video/writing-brief";
import {readTimedScript} from "@/lib/video/timed-script";
import "./manuscript.css";

function Pacing({brief,edit,disabled,t}) {
  const {draft,manuscript,canPaceVoice,preferredSound}=brief;
  const exact=manuscript?.mode==="exact";
  if (exact && (!canPaceVoice || preferredSound.voice.speed!=null)) return null;
  return <label className="ms-pace">
    {exact?t("朗读速度","Reading speed"):t("叙述节奏","Pacing")}
    <select disabled={disabled} value={draft.pace || "natural"} onChange={e=>edit({pace:e.target.value})}>
      <option value="calm">{t("舒缓","Reflective")}</option>
      <option value="natural">{t("自然","Natural")}</option>
      <option value="brisk">{t("紧凑","Brisk")}</option>
    </select>
  </label>;
}

// Tell the author right away that the storyboard was understood. Only the
// automatic modes can separate its pictures and times from the words to read.
function StoryboardNote({text,literal,zh,change}) {
  const script=useMemo(()=>readTimedScript(text),[text]);
  if (!literal && productionBrief(text) && !script?.timed) return null;
  if (!script || script.kind==="none") return null;
  const {timed,cues:{length:count}}=script;
  return <p className="ms-storyboard" role="status">{literal
    ? (zh?`原稿里有 ${count} 段分镜，当前方式会把画面说明${timed?"和时间":""}也念出来。`:`This script holds ${count} storyboard cues. In this mode their pictures${timed?" and times":""} are read aloud.`)
    : (zh?`已识别 ${count} 段分镜。AI 会分清画面和旁白，画面说明不会念出来。${timed?"时间只作参考，镜头长度跟着配音走。":""}`
      :`${count} storyboard cues found. AI tells pictures from narration and never reads pictures aloud.${timed?" Times are a guide, and speech sets the shot lengths.":""}`)}
    {literal && change && <button type="button" onClick={change}>{zh?"切换到「按要求写稿」":"Switch to Write from brief"}</button>}</p>;
}

export default function ManuscriptInput({brief,zh,edit,disabled,children,reading,setReading,draftError,screens,
  originalPrompt=brief.draft.prompt,shareSources=true,onSignIn}) {
  const {draft,manuscript,prepared}=brief;
  const t=(cn,en)=>zh?cn:en;
  const id=useId();
  const picker=useRef(null),shots=useRef(null),clipPicker=useRef(null);
  const [error,setError]=useState("");
  const [selection,setSelection]=useState(null);
  const source=prepared?.source;
  const exact=manuscript?.mode==="exact";
  const notes=manuscript?draft.scriptNotes || "":originalPrompt;
  const text=manuscript?.text || "";
  const cleanup=exact && draft.scriptCleanup;
  const locks=draft.wordLocks || [];
  const locked=!!(locks.length || manuscript?.locks.length);
  const inactive=disabled || reading;
  const previous=()=>previousManuscript(draft,manuscript);
  const unlockHint=t("请先解除原句锁定。","Unlock passages first.");
  function update(values) {
    setSelection(null);
    setError("");
    edit(values);
  }
  function select(mode) {
    if (mode==="auto" && locked) return setError(unlockHint);
    const choice={writingChoice:mode,needsWritingChoice:false};
    if (mode==="auto" && !text && !cleanup) return update({...choice,manuscript:null,writing:"auto",prompt:notes,scriptNotes:"",lockedRanges:[],wordLocks:[]});
    if (mode==="exact" && !manuscript) {
      const next=productionBrief(notes)?sourceDraft(draft,"",notes,"","exact"):incomingScript(choice,notes);
      return update({...next,...choice});
    }
    if ((exact && mode==="exact") || (mode==="auto" && manuscript.level==="auto")) return update(choice);
    update({...importedDraft(draft,cleanup?.original ?? text,notes,manuscript.name,mode),...choice});
  }
  function replace(next) {
    update({...next,...(text?{removed:previous()}:{})});
  }
  function changeText(value,scriptCleanup=null) {
    const wordLocks=moveLocks(text,value,locks);
    if (!wordLocks || manuscript.locks.length) return setError(unlockHint);
    update({manuscript:{...manuscript,text:value,name:""},wordLocks,scriptCleanup});
  }
  function selectWords({selectionStart,selectionEnd,value}) {
    if (!exact || selectionStart===selectionEnd) return setSelection(null);
    // Browser selections count a CRLF as one character. Keep imported bytes intact.
    const newlines=text.match(/\r\n?|\n/g) || [];
    const offset=pos=>pos+newlines.slice(0,value.slice(0,pos).split("\n").length-1).filter(line=>line==="\r\n").length;
    const range=[offset(selectionStart),offset(selectionEnd)];
    setSelection(validLocks(text,[range])?range:null);
  }
  // 一个入口收下所有东西：文档变成原稿，截图进截图清单；带图的 Markdown 两样都有。
  // source 可以是选中的文件、拖进来的内容（含文件夹、压缩包）或剪贴板里的图片。
  // 连着粘贴几张图时一张一张排队处理，不能因为上一张还在读就把后面的丢掉。
  const queue=useRef(Promise.resolve()),pending=useRef(0);
  function importFiles(source,origin,requirements=notes) {
    if (disabled) return;
    pending.current++;
    setReading(true);
    queue.current=queue.current.then(()=>importNow(source,origin,requirements)).finally(()=>{
      if (!--pending.current) setReading(false);
    });
    return queue.current;
  }
  async function importNow(source,origin,requirements) {
    setError("");
    try {
      const result=screens?await screens.receive(source,origin):{document:[...source][0]};
      const text=result.document?await importManuscript(result.document):result.text;
      const name=(result.document?.name || result.name || "").slice(0,100);
      if (!text) return;
      if (locked) return setError(unlockHint);
      // The production instructions in a standalone brief belong in the
      // request field. Keep a deliberately separated source in its own field.
      if (!manuscript && !requirements.trim() && productionBrief(text)) return update({prompt:text});
      const next=origin==="article" && manuscript
        ?{...sourceDraft(draft,text,requirements,name,exact?"exact":"auto"),scriptCleanup:source.scriptCleanup ?? null}
        :incomingScript(draft,text,requirements,name);
      replace(next);
    } catch (error) {
      setError(importError(error,zh));
    }
  }
  function pasteArticle(event) {
    if (disabled || event.defaultPrevented || event.target.tagName!=="TEXTAREA") return;
    const {value,selectionStart,selectionEnd}=event.target;
    const left=value.slice(0,selectionStart),right=value.slice(selectionEnd);
    try {
      const raw=pastedArticleText(event.clipboardData);
      const article=screens && importPastedArticle(raw,manuscript?left:"",manuscript?right:"");
      if (article?.text && locked) throw new Error("locked");
      if (exact && (article?.text || (!article && text && raw))) {
        // 带图粘贴已经合并过选区。只整理新插入的部分，保留作者在其他位置手填的网址等内容。
        const inserted=article?article.text.slice(left.length,article.text.length-right.length):raw;
        const copy=readingCopy(inserted);
        if (copy.cleanup) {
          const scriptCleanup={...copy.cleanup,original:left+inserted+right};
          const value=copy.text?left+copy.text+right:text;
          if (article) Object.assign(article,{text:value,scriptCleanup});
          else {
            event.preventDefault();
            changeText(value,scriptCleanup);
            const field=event.target,caret=left.length+copy.text.length;
            queueMicrotask(()=>{if (field.value===value) field.setSelectionRange(caret,caret);});
            return;
          }
        } else if (!article) return;
      }
      if (article) {
        importFiles(article,"article",manuscript?notes:left+right);
      } else {
        setError("");
        // Leave partial replacements, undo and normal pastes to the browser.
        if (left || right || text || !raw) return;
        const next=pastedScript(exact?{writingChoice:"exact"}:draft,raw,manuscript?notes:"");
        if (!next) return;
        update(next);
      }
    } catch (error) {
      setError(importError(error,zh));
    }
    event.preventDefault();
    event.stopPropagation();
  }
  const register=brief.kind==="html"?screens?.register:null;
  useEffect(()=>register?.(importFiles));
  if (brief.kind!=="html") return children;
  const formats=screens?t("要讲的内容：带截图的 Markdown、TXT、DOCX、ODT、SRT、VTT、文字版 PDF。选了截图、录屏、文件夹或压缩包也会自动放到对的地方","What to say: Markdown with screenshots, TXT, DOCX, ODT, SRT, VTT or text PDFs. Screenshots, recordings, folders and archives are also sorted to the right place")
    :t("支持 TXT、Markdown、DOCX、ODT、SRT、VTT 和文字版 PDF","TXT, Markdown, DOCX, ODT, SRT, VTT and text PDFs");
  const addShots=screens && <DemoEntry zh={zh} disabled={disabled || reading} ask={!!draft.demoAsk} onAsked={()=>edit({demoAsk:false})}
    onShots={()=>shots.current?.click()} onClip={()=>clipPicker.current?.click()}/>;
  const loadFile=<button type="button" className="ms-import" title={formats} disabled={disabled || reading} onClick={()=>picker.current?.click()}><FileUp size={15}/>{reading?t("读取中…","Reading…"):t("导入文稿","Import script")}</button>;
  const notesError=!!manuscript && brief.prompt?.length>4000;
  const sourceError=!notesError && !!text && !!prepared?.error;
  const pace=<Pacing {...{brief,edit,t}} disabled={inactive}/>;
  const undecided=draft.needsWritingChoice;
  const modes=<div className="ms-toolbar">
    <div className="ms-modes" role="group" aria-label={t("写稿方式","Writing mode")}>
      <button type="button" disabled={inactive} aria-pressed={!undecided && !exact} onClick={()=>select("auto")}><Sparkles size={15}/>{t("按要求写稿","Write from brief")}</button>
      <button type="button" disabled={inactive} aria-pressed={!undecided && exact} onClick={()=>select("exact")}><FileText size={15}/>{t("逐字照稿","Verbatim")}</button>
    </div>
      {!undecided && <small>{exact?t("旁白和字幕保留原文","Keep narration and captions verbatim")
        :t("AI 按要求写旁白，可改写参考稿","AI can adapt your source to your brief")}</small>}
    {exact && <ManuscriptTools {...{text,locks,t,onSignIn,shareSources}} disabled={inactive || !!manuscript.locks.length}
      adopt={result=>replace({...sourceDraft(draft,result.text,notes,"","exact"),wordLocks:result.locks,writingChoice:"exact"})}/>}
  </div>;
  return <>
    <input hidden ref={picker} type="file" multiple={!!screens} accept={screens?manuscriptTypes+",.zip,image/png,image/jpeg,image/webp,video/*":manuscriptTypes} onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>
    {screens && <input hidden ref={shots} type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>}
    {screens && <input hidden ref={clipPicker} type="file" accept="video/*,.mp4,.mov,.webm,.mkv" onChange={e=>{const files=[...e.target.files];e.target.value="";if (files.length) importFiles(files,"file");}}/>}
    {!manuscript ? <div className="ms-request" onPasteCapture={pasteArticle}>
      <div className="ms-paper">{modes}{children}</div>
      <div className="ms-add">
      <button type="button" disabled={inactive} onClick={()=>update(notes.length>4000 && notes.length<=MANUSCRIPT_LIMIT?
        incomingScript(draft,notes):sourceDraft(draft,"",notes))}><Plus size={14}/>{t("添加原稿","Add script")}</button>
      {loadFile}
      {addShots}
      {draft.removed && <button type="button" disabled={inactive} onClick={()=>update({...draft.removed,removed:null,scriptNotes:notes})}>{t("恢复原稿","Restore text")}</button>}
      {pace}
      {error && <span role="alert">{error}</span>}
    </div>
      {notes.length>MANUSCRIPT_LIMIT && notes.length<=MIXED_INPUT_LIMIT && <small className="ms-limit-hint" role="status">
        {productionBrief(notes)?t("制作提示词最多 "+MIXED_INPUT_LIMIT+" 字符。","Production brief limit: "+MIXED_INPUT_LIMIT+" characters.")
          :t("正文最多 "+MANUSCRIPT_LIMIT+" 字符，创作要求另计 4000 字符。","Up to "+MANUSCRIPT_LIMIT+" characters of source text and 4000 characters of instructions.")}
      </small>}
      <StoryboardNote text={notes} zh={zh}/>
    </div> : <fieldset disabled={inactive} className="ms-editor ms-writing">
      <div className="ms-field ms-source">
        <div className="ms-paper">
          {modes}
          <label className="sr-only" htmlFor={id+"-source"}>{t("视频原稿","Manuscript")}</label>
          <small className="sr-only" id={id+"-source-hint"}>{t("必填","Required")}</small>
          <LockedTextarea id={id+"-source"} locks={locks} aria-describedby={id+"-source-hint"} aria-required="true" aria-invalid={sourceError} aria-errormessage={sourceError?id+"-error":undefined} className="ms-text" rows={5} value={text} onPaste={pasteArticle}
            placeholder={exact?t("输入或粘贴要逐字朗读的原文…","Type or paste the exact narration here…")
              :t("粘贴文章、大纲或参考资料，AI 会根据要求重新写稿…","Paste an article, outline or source material for the new script…")}
            onSelect={e=>selectWords(e.currentTarget)} onChange={e=>changeText(e.target.value)}/>
        </div>
        {cleanup && <p className="ms-storyboard" role="status">
          {cleanup.placeholders
            ?t(`已跳过 ${cleanup.placeholders} 个图片占位符，可另行补充截图。`,`Skipped ${cleanup.placeholders} image placeholder${cleanup.placeholders===1?"":"s"}. You can add screenshots separately.`)
            :t("已清理网址或排版标记，请核对朗读内容。","Removed URLs or formatting. Check the narration.")}
          <button type="button" onClick={()=>changeText(cleanup.original)}>{t("撤销清理","Undo cleanup")}</button>
        </p>}
        <StoryboardNote text={text} literal={exact} zh={zh} change={locked?null:()=>update({
          ...sourceDraft(draft,text,[notes,t("旁白逐字照原稿念，不改字。","Read my narration word for word.")].filter(Boolean).join("\n"),manuscript.name),
          writingChoice:"auto"})}/>
        {exact && !!text && <div className="ms-locks">
          <button type="button" disabled={!selection} onClick={()=>update({wordLocks:mergeLock(locks,...selection)})}>
            <LockKeyhole size={13}/>{selection?t("锁定原句","Lock selection"):t("选中文字可锁定原句","Select text to lock it")}</button>
          {locks.map(([a,b],index)=><button type="button" key={a} title={t("解除锁定","Unlock")}
            aria-label={t("解锁原句 ","Unlock passage ")+(index+1)}
            onClick={()=>update({wordLocks:locks.filter(([start])=>start!==a)})}>
            <span>{text.slice(a,b)}</span><X size={13}/></button>)}
        </div>}
        {!!manuscript.locks.length && <button type="button" onClick={()=>update({manuscript:{...manuscript,locks:[]},lockedRanges:[]})}>{t("解除旧分段锁定","Unlock previous parts")}</button>}
      </div>
      {draftError && (text || notesError) && <div id={id+"-error"} className="ms-input-error" role="alert">{draftError}</div>}
      <div className="ms-line ms-meta">
        {manuscript.name && <span className="ms-file"><span title={manuscript.name}>{manuscript.name}</span>{t("请核对正文和朗读顺序","Check the text and reading order")}</span>}
        {source && exact && <span>{t(source.parts.length+" 段 · 预计 "+Math.ceil(brief.seconds)+" 秒",source.parts.length+" parts · ~"+Math.ceil(brief.seconds)+"s")}</span>}
        <span className="ms-count">{text.length.toLocaleString("en-US")} / {MANUSCRIPT_LIMIT.toLocaleString("en-US")}</span>
        <button type="button" onClick={()=>update(withoutManuscript(draft,manuscript))}><X size={13}/>{t("移除原稿","Remove script")}</button>
      </div>
      <div className="ms-field ms-requirements">
        <div className="ms-caption">
          <label htmlFor={id+"-notes"}>{t(exact?"画面要求":"创作要求","Production notes")}</label>
          <small id={id+"-notes-hint"}>{t("选填 · 这部分不朗读","Optional · Excluded from narration")}</small>
        </div>
        <textarea id={id+"-notes"} aria-describedby={id+"-notes-hint"} aria-invalid={notesError} aria-errormessage={notesError?id+"-error":undefined} className="ms-note" rows={2} value={notes}
          placeholder={exact?t("例如，点击时放大画面，关键步骤停留一秒","For example, zoom in on clicks and pause after key steps")
            :t("例如，面向初学者，多举例子，语气轻松","For example, use a friendly tone and everyday examples")}
          onChange={e=>edit({scriptNotes:e.target.value,prompt:e.target.value})}/>
        <StoryboardNote text={notes} zh={zh}/>
      </div>
      <div className="ms-add ms-actions">
        {addShots}
        {loadFile}
        {!text && notes.trim() && notes.length<=MANUSCRIPT_LIMIT && <button type="button" onClick={()=>update(incomingScript(draft,notes))}>{t("将要求移至原稿","Move instructions to script")}</button>}
        {draft.removed && <button type="button" onClick={()=>update({...draft.removed,removed:previous()})}>{t("换回上一份","Restore previous")}</button>}
        {pace}
      </div>
      {error && <span role="alert">{error}</span>}
    </fieldset>}
  </>;
}
