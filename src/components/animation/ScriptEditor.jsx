"use client";

import {useRef,useState} from "react";
import {requestKey} from "@/lib/client-api";
import {ArrowDown,ArrowUp,Check,ChevronDown,LockKeyhole,Merge,Plus,Scissors,Sparkles,Trash2,X} from "lucide-react";
import {applySuggestions,changeLine,editParagraph,editableRange,scriptIssues} from "@/lib/video/script-editor";
import {sourceText,spokenSeconds,usesEditorialPlan} from "@/lib/video/manuscript";
import {planProblem,MAX_FILM_SECONDS} from "@/lib/video/shot-plan";
import "./script-editor.css";

export default function ScriptEditor({edits,locked,zh,originals,source,hidden}) {
  const {history:{rows},update,disabled,suggest,review,automatic,suggesting}=edits;
  const t=(cn,en)=>zh?cn:en;
  const [focus,setFocus]=useState(null);
  const [instruction,setInstruction]=useState("");
  const [error,setError]=useState("");
  const [dismissed,dismiss]=useState([]);
  const fields=useRef(new Map());
  const toolbar=useRef(null);
  if (hidden) return null;
  const index=rows.findIndex(row=>row.shotId===focus?.shotId);
  const current=rows[index];
  const active=current && !locked(current) && current.narration===focus.original;
  const range=active && editableRange(current.narration,focus.start,focus.end)
    ? {shotId:current.shotId,start:focus.start,end:focus.end}:null;
  // Never silently widen a selection to a paragraph or the full document.
  const invalidSelection=focus && (!active || focus.start!==focus.end && !range);
  const issues=scriptIssues(rows);
  const seconds=rows.reduce((sum,row)=>sum+(row.narration.trim()?spokenSeconds(row.narration):0),0);
  const editable=rows.some(row=>!locked(row));
  const restructure=(!source || usesEditorialPlan(source)) && rows.every(row=>!locked(row));
  const byId=new Map(rows.map(row=>[row.shotId,row]));
  const staged=[...originals?.values() || []].some(row=>row.storyCue);
  const proposals=(review?.changes || []).filter(item=>!dismissed.includes(item.shotId));
  const matches=item=>{
    const row=byId.get(item.shotId);
    if (item.after && (!restructure || item.after.some(p=>byId.has(p.shotId)) ||
        review.rows && (review.rows.length!==rows.length || review.rows.some((before,i)=>before.shotId!==rows[i].shotId ||
          before.narration!==rows[i].narration || before.duration!==rows[i].duration)))) return false;
    return row && !locked(row) && row.narration===item.original;
  };
  const valid=proposals.filter(matches);
  const blocked=!!planProblem(rows) || !rows.some(row=>row.narration.trim() && !locked(row));
  const target=range || (active?{shotId:current.shotId,start:0,end:current.narration.length}:null);
  function select(row,field) {
    setFocus({shotId:row.shotId,original:row.narration,start:field.selectionStart,end:field.selectionEnd});
  }
  function locate(row) {
    const field=fields.current.get(row.shotId);
    field?.focus();
    field?.scrollIntoView?.({block:"center"});
  }
  function rearrange(i,action) {
    const id=requestKey();
    const next=editParagraph(rows,i,action,{automatic,originals,id,label:t("补充段落","New paragraph"),
      caret:active && i===index && focus.start===focus.end?focus.start:null});
    if (!next) return setError(t("请检查段落长度、分段位置和可用时长。每段最多 400 字。","Check the split, timing and 400-character paragraph limit."));
    setError("");
    update(next);
    setFocus(null);
    const target=next.find(row=>row.shotId===id) || next.find(row=>row.shotId===rows[i].shotId) || next[Math.min(i,next.length-1)];
    requestAnimationFrame(()=>locate(target));
  }
  function apply(items) {
    const next=applySuggestions(rows,items.filter(matches),automatic,originals);
    if (!next) return setError(t("采用后将超过 "+MAX_FILM_SECONDS+" 秒，请先精简。","Shorten the script to fit "+MAX_FILM_SECONDS+"s."));
    setError("");
    update(next);
    setFocus(null);
    dismiss(ids=>ids.concat(items.map(item=>item.shotId)));
  }
  const tools=[
    [t("精简","Shorten"),t("删去重复和空话，保留论据、限定条件和结论。","Remove filler and repetition. Preserve evidence, caveats and conclusions.")],
    source?[t("按原稿扩写","Expand from source"),t("对照完整原稿，找出被删掉的观点、原因、事例、数字和限定条件。把缺失的内容补到对应旁白里，讲清来龙去脉，保留作者的口吻。","Restore missing arguments, reasons, examples, figures and caveats from the full source in the relevant narration. Keep the author's voice."),true]
      :[t("扩写","Expand"),t("把跳步的因果关系讲清楚，只用稿件中已有的信息。","Clarify missing links using facts in the draft.")],
    [t("口语化","Conversational"),t("改成自然的口头表达，保留作者的口吻和人称。","Use natural speech and preserve the author's voice.")],
    [t("优化开头","Improve opening"),t("从选中内容里最具体的经历、反差或问题切入，省去套话，接好后文。不要编造悬念。","Open with a concrete experience, contrast or question. Skip boilerplate and connect to what follows without inventing suspense.")],
    [t("去掉套话","Cut clichés"),t("删掉空泛评价、机械排比、套话和重复的总结，换成具体的动作和因果。保留作者真实的说话习惯。","Replace boilerplate, repetitive lists and empty claims with specific actions and causes. Keep the author's voice.")],
    [t("改写","Rewrite"),t("换一种更清楚的说法，接好前后句，保持原意。","Rephrase for clarity and smooth transitions without changing the meaning.")],
    [t("优化节奏","Improve pacing"),t("调整开场、长短句和段落衔接，精简重复铺垫，在重点前后留出空间。","Balance sentence length, opening, emphasis and transitions. Cut repeated setup.")]
  ];
  const operations=[
    ["add",Plus,t("新增","Add")],["split",Scissors,t("拆分","Split")],["merge",Merge,t("合并下段","Merge next")],
    ["up",ArrowUp,t("上移","Move up")],["down",ArrowDown,t("下移","Move down")],["delete",Trash2,t("删除","Delete")]
  ];
  const labels={repeat:t("内容重复","Repetition"),dense:t("口播偏快","Too dense"),long:t("句子偏长","Long sentence"),opening:t("开场铺垫较长","Long introduction")};
  const scope=invalidSelection?t("请重选","Reselect"):range?t("第 "+(index+1)+" 段选区","Selection · ¶"+(index+1)):active?t("第 "+(index+1)+" 段","Paragraph "+(index+1)):t("全文","Entire script");
  const busy=disabled || suggesting;
  const cannotAsk=busy || blocked || !!invalidSelection || !!(active && !current.narration.trim());
  return <section className="vs-script" aria-label={t("稿件编辑","Script editor")}>
    <div className="vs-script-info">
      <strong>{t("预计口播 ","Est. speech ")}{Math.ceil(seconds)}s</strong>
      <span>{automatic?t("改稿后自动估时","Automatic timing"):t("保留分镜时长","Keep shot timings")}</span>
      {issues.length>0?<details><summary>{t("节奏检查","Pacing")} · {issues.length}<ChevronDown size={13}/></summary>
        {issues.map(item=><button type="button" key={item.index} onClick={()=>locate(rows[item.index])}>
          {item.index+1} · {labels[item.type]}{item.other!=null && t("，与第 "+(item.other+1)+" 段相同"," · same as "+(item.other+1))}
        </button>)}</details>:<span>{t("未发现明显节奏问题","No pacing flags")}</span>}
    </div>
    {editable?<div className="vs-script-actions" ref={toolbar} tabIndex={-1}>
      <div><strong><Sparkles size={14}/>{scope}</strong>
        {focus && <button type="button" onClick={()=>setFocus(null)}>{t("选全文","Use full script")}</button>}
        {tools.map(([label,task,restore])=><button key={label} type="button" disabled={cannotAsk} onClick={()=>restore?suggest(task,target,true):suggest(task,target)}>{label}</button>)}
      </div>
      <div><input aria-label={t("改稿要求","Editing request")} maxLength={1000} value={instruction} disabled={busy}
        onChange={e=>setInstruction(e.target.value)} placeholder={t("例如，保留亲身经历，把结论提前","Move the conclusion up and keep my personal story")}/>
        <button type="button" disabled={cannotAsk || !instruction.trim()} onClick={()=>suggest(instruction.trim(),target)}>{t("生成建议","Suggest edits")}</button>
      </div>
      <small role="status">{suggesting?t("正在生成建议，原稿已保留…","Drafting suggestions…"):blocked?t("先补齐分镜和旁白，并检查总时长。","Complete the shots and check timing first."):
        invalidSelection?t("选区已变动、为空或已锁定，请重选可编辑的内容。","This selection changed, is blank or is locked. Select editable text."):
        active && !current.narration.trim()?t("先写下这段旁白。","Enter narration for this paragraph."):
        t("点击段落或选中文字后改写。手动编辑免费，AI 建议按用量计费。","Click a paragraph or select text. Manual edits are free. AI edits are billed by usage.")}</small>
    </div>:<p className="vs-script-notice">{t("原稿已锁定，旁白将逐字保留。","Locked narration will be preserved verbatim.")}</p>}
    {error && <p role="alert">{error}</p>}
    {review && !suggesting && <div className="vs-script-review">
      <div role="status">{review.cancelled?t("已返回手稿","Back to draft"):review.invalid?t("建议格式或范围有误，原稿未变。","Invalid suggestions. Your draft is unchanged."):
        !review.changes.length && review.restoreDetails?t("未找到能核对出处的新增细节，旁白未变。","No verifiable new details found. Narration unchanged."):
        !review.changes.length?t("暂无修改建议","No changes suggested"):t("待核对 "+proposals.length+" 处",proposals.length+" to review")}
        {review.cost!=null && <small> · {review.cost} {t("积分","credits")}</small>}
        {valid.length>1 && <button type="button" disabled={busy} onClick={()=>apply(valid)}>{t("采用全部有效建议","Accept all matching edits")}</button>}
      </div>
      {proposals.map(item=><div className="vs-script-diff" key={item.shotId}>
        <strong>{byId.get(item.shotId)?.title} · {item.reason}</strong>
        {source?.parts[item.sourcePart-1] && <details>
          <summary>{t("原稿第 "+item.sourcePart+" 段","Source "+item.sourcePart)} · {item.detail}</summary>
          <p>{sourceText(source,source.parts[item.sourcePart-1])}</p>
        </details>}
        {item.updated!==item.original && <><del>{item.original}</del><ins>{item.updated}</ins></>}
        {item.after?.map(part=><div key={part.shotId}>
          <strong>{t("新增段落","New paragraph")}</strong><ins>{part.text}</ins>
          {source?.parts[part.sourcePart-1] && <details>
            <summary>{t("原稿第 "+part.sourcePart+" 段","Source "+part.sourcePart)} · {part.detail}</summary>
            <p>{sourceText(source,source.parts[part.sourcePart-1])}</p>
          </details>}
        </div>)}
        {!matches(item) && <small>{t("原段落已更改，保留手动编辑。","Draft changed. Manual edits preserved.")}</small>}
        <div><button type="button" disabled={busy || !matches(item)} onClick={()=>apply([item])}><Check size={14}/>{t("采用","Accept")}</button>
          <button type="button" disabled={busy} onClick={()=>dismiss(ids=>[...ids,item.shotId])}><X size={14}/>{t("忽略","Dismiss")}</button></div>
      </div>)}
    </div>}
    {rows.map((row,i)=><div className="vs-script-line" key={row.shotId} data-current={!!active && index===i}>
      <span>{String(i+1).padStart(2,"0")} · {row.title} <small>{locked(row) && <LockKeyhole size={13}/>}{row.duration}s
        {active && index===i && <button type="button" className="vs-script-jump" disabled={cannotAsk} onClick={()=>{
          toolbar.current?.focus({preventScroll:true});
          toolbar.current?.scrollIntoView?.({block:"start"});
        }}><Sparkles size={13}/>{range?t("改选区","Edit selection"):t("改本段","Edit paragraph")}</button>}
      </small></span>
      {staged && row.description?.trim() && row.description!==row.title && <p className="vs-script-picture"><b>{t("画面","Picture")}</b> · {
        rows[i-1]?.description===row.description?t("接上一段，同一个画面","Same picture, continued"):row.description}</p>}
      <textarea ref={el=>{if (el) fields.current.set(row.shotId,el);else fields.current.delete(row.shotId);}}
        value={row.narration} aria-label={t("第 "+(i+1)+" 段旁白","Paragraph "+(i+1))} rows={2} maxLength={400}
        readOnly={busy || !!locked(row)} onSelect={e=>select(row,e.currentTarget)} onFocus={e=>select(row,e.currentTarget)}
        onChange={e=>{
          if (busy || locked(row)) return;
          const replacement=changeLine(row,e.target.value,automatic,originals);
          select(replacement,e.currentTarget);
          update(rows.map(s=>s===row?replacement:s));
        }}/>
      {restructure && <div className="vs-paragraph-actions" role="group" aria-label={t("编辑第 "+(i+1)+" 段","Edit paragraph "+(i+1))}>
        {operations.map(([action,Icon,label])=><button key={action} type="button" title={label}
          aria-label={t(label+" · 第 "+(i+1)+" 段",label+" · Paragraph "+(i+1))}
          disabled={busy || (action==="up" && !i) || (["down","merge"].includes(action) && i===rows.length-1) ||
            (action==="delete" && rows.length===1) || (action==="split" && Array.from(row.narration.trim()).length<2)}
          onClick={()=>rearrange(i,action)}>
          <Icon size={14}/><span>{label}</span>
        </button>)}
      </div>}
    </div>)}
  </section>;
}
