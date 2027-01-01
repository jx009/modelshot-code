"use client";

import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {AlignLeft,Check,ChevronDown,LockKeyhole,Maximize2,Minimize2,PenLine,RotateCw,ShieldCheck,Sparkles,X} from "lucide-react";
import Modal from "@/components/ui/Modal";
import useAnchoredPanel from "@/components/ui/useAnchoredPanel";
import {api,requestKey} from "@/lib/client-api";
import {MANUSCRIPT_LIMIT} from "@/lib/video/manuscript";
import {changedRanges,hasEditableText,moveLocks,validLocks} from "@/lib/video/manuscript-edit";
import "./manuscript-tools.css";

const endpoint="/api/animation/manuscript";

function notice(code,t) {
  switch (code) {
    case "INSUFFICIENT_CREDITS": return t("积分不足，请补充积分后再试。","Insufficient credits. Add credits and try again.");
    case "MANUSCRIPT_PRICE_CHANGED": return t("处理价格已更新，请关闭窗口重新查看。","The price has changed. Close and reopen the menu to check it.");
    case "VISION_NOT_CONFIGURED": return t("暂未配置文稿处理模型。","The editing model has not been configured.");
    case "INVALID_MANUSCRIPT_EDIT": return t("返回的文稿不完整，原稿已保留。","The revision was incomplete. Your original is safe.");
    case "PRICE_UNAVAILABLE": return t("暂时无法获取处理费用。","The price is unavailable.");
    case "REQUEST_IN_PROGRESS": return t("上一份请求仍在处理，请稍后重试。","Your request is still running. Try again shortly.");
    case "REQUEST_TIMEOUT": return t("等待结果超时，请重试获取这次的结果。","Timed out. Retry to retrieve this result.");
    default: return t("暂时无法处理文稿，原稿已保留。","Could not process the script. The original is unchanged.");
  }
}

function Options({t,start}) {
  const [quote,setQuote]=useState(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    api(endpoint,{signal}).then(data=>{
      if (!signal.aborted) setQuote(Number.isInteger(data.cost)?data:{error:"PRICE_UNAVAILABLE"});
    }).catch(error=>{ if (!signal.aborted) setQuote({error:error.code || "PRICE_UNAVAILABLE"}); });
    return ()=>controller.abort();
  },[attempt]);
  if (!quote) return <div className="mt-quote" role="status">{t("正在查看处理费用…","Checking the price…")}</div>;
  if (quote.error) return <div className="mt-quote"><span role="alert">{notice(quote.error,t)}</span>
    <button type="button" data-panel-focus onClick={()=>{setQuote(null);retry(n=>n+1);}}>{t("重试","Retry")}</button></div>;
  return <>
    <button type="button" onClick={()=>start("rewrite",quote.cost)}><PenLine size={17}/>
      <span>{t("润色优化","Polish")}<small>{t("保留顺序和细节，让表达更自然","Keep the order and details. Smooth the wording.")}</small></span></button>
    <button type="button" onClick={()=>start("summary",quote.cost)}><AlignLeft size={17}/>
      <span>{t("总结改编","Summarize")}<small>{t("提炼重点，合并重复内容，重组口播","Condense and reorganize the key points.")}</small></span></button>
    <div className="mt-quote"><ShieldCheck size={16}/><span>{t("仅发送原稿给语言模型，生成成功扣 "+quote.cost+" 积分。采用后才替换原稿。",
      "Only the script goes to the language model. Success costs "+quote.cost+" credits. Review before replacing.")}</span></div>
  </>;
}

// Use the same offsets as the textarea. Locks take precedence over edit marks.
function MarkedText({text,changes,locks,kind}) {
  const points=[...new Set([0,text.length,...changes.flat(),...locks.flat()])].sort((a,b)=>a-b);
  let c=0,l=0;
  return points.slice(1).map((end,i)=>{
    const start=points[i],part=text.slice(start,end);
    while (changes[c]?.[1]<=start) c++;
    while (locks[l]?.[1]<=start) l++;
    const type=locks[l]?.[0]<=start?"lock":changes[c]?.[0]<=start?kind:"";
    return type?<mark key={start} data-kind={type}>{part}</mark>:part;
  });
}

// Keep the native editor, selection and IME. Only the colored backgrounds
// are drawn on the transparent layer, with the textarea's wrapping and scroll.
export function LockedTextarea({value,locks,className,...props}) {
  const editor=useRef(null),marks=useRef(null);
  function sync() {
    if (!marks.current || !editor.current) return;
    marks.current.scrollTop=editor.current.scrollTop;
    marks.current.scrollLeft=editor.current.scrollLeft;
  }
  useLayoutEffect(sync,[value,locks]);
  return <div className="ms-locked-editor">
    <textarea ref={editor} {...props} className={className} value={value} onScroll={sync}/>
    {!!locks.length && <div className={className+" ms-lock-marks"} aria-hidden="true" ref={marks}>
      <MarkedText text={value} changes={[]} locks={locks}/>{value.endsWith("\n")?"\n":null}
    </div>}
  </div>;
}

function Writing({rewrite,t}) {
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    const start=Date.now();
    const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[]);
  return <div className="mt-writing">
    <div className="mt-sheet" aria-hidden="true">
      <div className="mt-letterhead"><Sparkles size={17}/><i/></div>
      {[84,100,63,93,75].map((width,i)=><div className="mt-row" key={i} style={{width:width+"%","--delay":i*.36+"s"}}><i/></div>)}
    </div>
    <strong role="status">{rewrite?t("正在润色表达","Polishing the wording"):t("正在提炼重点，重组口播","Reshaping the key points")}</strong>
    <span>{t("原稿保持不变","Original kept intact")} · {elapsed} {t("秒","s")}</span>
  </div>;
}

// React Compiler 会在渲染时提前读取编辑回调依赖的 text 和 locks。
// 等待和失败时也提供安全的字段，只有请求成功后才允许编辑或采用。
const EMPTY_REVISION={text:"",locks:[]};
function Comparison({original,job,close,retry,apply,trigger,t}) {
  const [full,setFull]=useState(false),[editing,setEditing]=useState(false);
  const [manual,setManual]=useState(null),[warning,setWarning]=useState("");
  const pane=useRef(null),scroll=useRef(0);
  const ready=!!job.result;
  const revision=manual ?? job.result ?? EMPTY_REVISION;
  const rewrite=job.method==="rewrite";
  const Icon=rewrite?PenLine:AlignLeft, Expand=full?Minimize2:Maximize2;
  const title=rewrite?t("润色优化","Polish"):t("总结改编","Summarize");
  const rightTitle=rewrite?t("润色稿","Polished script"):t("改编稿","Adapted script");
  const expandTitle=full?t("退出全屏","Exit full screen"):t("全屏","Full screen");
  const loading=!ready && !job.error;
  const changes=useMemo(()=>!ready || editing?[[],[]]:changedRanges(original,revision.text),[original,revision.text,ready,editing]);
  const count=text=>text.length.toLocaleString("en-US")+t(" 字"," chars");
  const over=revision.text.length>MANUSCRIPT_LIMIT;
  const changeView=()=>{
    scroll.current=pane.current.scrollTop;
    setEditing(!editing);
    setWarning("");
  };
  useLayoutEffect(()=>{
    if (!pane.current) return;
    if (editing) pane.current.focus({preventScroll:true});
    pane.current.scrollTop=scroll.current;
  },[editing]);
  function type(text) {
    const locks=moveLocks(revision.text,text,revision.locks);
    if (!locks) return setWarning(t("此处已锁定。请回到原稿解锁后再修改。","This passage is locked. Unlock it in the original before editing."));
    setWarning("");
    setManual({text,locks});
  }
  return <Modal className={"mt-dialog"+(full?" mt-full":"")} returnFocusRef={trigger}
    label={title} onClose={()=>full?setFull(false):close()}>
    <header>
      <Icon size={20}/><h2>{title}</h2><span aria-live="polite">{loading?t("生成中","Generating"):job.error?t("未完成","Failed"):t("预览","Preview")}</span>
      <button type="button" title={expandTitle} aria-label={expandTitle} onClick={()=>setFull(!full)}><Expand size={18}/></button>
      <button type="button" aria-label={t("关闭","Close")} onClick={close}><X size={19}/></button>
    </header>
    <div className="mt-columns">
      <section>
        <div className="mt-heading"><h3>{t("原稿","Original")}</h3><span>{count(original)}</span></div>
        <div className="mt-copy" tabIndex={0}><MarkedText text={original} locks={job.locks} changes={changes[0]} kind="del"/></div>
      </section>
      <section className="mt-revised" aria-busy={loading}>
        <div className="mt-heading"><h3>{rightTitle}</h3>{ready && <>
          <span>{count(revision.text)}</span>
          <button type="button" onClick={changeView}>{editing?<><Check size={15}/>{t("完成编辑","Done")}</>:<><PenLine size={15}/>{t("编辑","Edit")}</>}</button></>}
        </div>
        {loading?<Writing {...{rewrite,t}}/>:job.error?
          <div className="mt-failure"><p role="alert">{notice(job.error,t)}</p>
            {job.error!=="MANUSCRIPT_PRICE_CHANGED" && <button type="button" onClick={retry}><RotateCw size={15}/>{t("重试","Retry")}</button>}</div>
          :editing?<textarea className="mt-copy" ref={pane} aria-label={rightTitle} value={revision.text} onChange={e=>type(e.target.value)}/>
          :<div className="mt-copy" tabIndex={0} ref={pane}><MarkedText text={revision.text} locks={revision.locks} changes={changes[1]} kind="add"/></div>}
      </section>
    </div>
    <footer>
      <div className="mt-info">
        {warning || over?<span role="alert">{warning || t("请将文稿缩短至 "+MANUSCRIPT_LIMIT+" 字以内。","Shorten the script to "+MANUSCRIPT_LIMIT+" characters.")}</span>:<>
          {!!job.locks.length && <span><LockKeyhole size={14}/>{t("已锁定 "+job.locks.length+" 处",job.locks.length+" locked")}</span>}
          {ready && !editing && (revision.text===original?<span>{t("与原稿相同","No changes")}</span>:
            <><span className="mt-deleted">{t("删除","Removed")}</span><span className="mt-added">{t("新增","Added")}</span></>)}
          <span>{!ready?t("生成成功扣 "+job.cost+" 积分","Success costs "+job.cost+" credits"):t("采用后按新稿逐字创作","Use the new script verbatim on apply")}</span>
        </>}
      </div>
      <button type="button" onClick={close}>{loading?t("取消生成","Cancel generation"):t("保留原稿","Keep original")}</button>
      {ready && <button type="button" className="mt-apply" disabled={over || !revision.text.trim() || revision.text===original}
        onClick={()=>apply(revision)}>{rewrite?t("采用润色稿","Use polished script"):t("采用改编稿","Use adapted script")}</button>}
    </footer>
  </Modal>;
}

export default function ManuscriptTools({text,locks,disabled,shareSources,onSignIn,adopt,t}) {
  const id=useId();
  const [job,setJob]=useState(null);
  const request=useRef(null);
  const {expanded,position,host,trigger,panel,toggle,close}=useAnchoredPanel({width:324,maxHeight:280,alignEnd:true,disabled});
  // The home and project editors can share a draft. An external replacement
  // invalidates this preview even if the old text is restored later.
  if (job && job.original!==text) setJob(null);
  useEffect(()=>()=>request.current?.abort(),[text]);
  const locked=!hasEditableText(text,locks);
  function dismiss() {
    request.current?.abort();
    setJob(null);
  }
  async function run(method,cost,key=requestKey()) {
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    const {signal}=controller;
    const pending={method,cost,key,locks,original:text};
    setJob(pending);
    try {
      const result=await api(endpoint,{method:"POST",key,body:{text,locks,method,cost,consent:true},signal,timeoutMs:95000});
      if (signal.aborted) return;
      if (!result?.text?.trim() || !Array.isArray(result.locks) || !validLocks(result.text,result.locks) ||
          result.locks.length!==locks.length || locks.some(([a,b],i)=>text.slice(a,b)!==result.text.slice(...result.locks[i]))) {
        return setJob({...pending,error:"INVALID_MANUSCRIPT_EDIT"});
      }
      setJob({...pending,result});
    } catch (error) {
      if (!signal.aborted) setJob({...pending,error:error.code || "REQUEST_FAILED",
        key:!error.status || ["REQUEST_IN_PROGRESS","REQUEST_FAILED"].includes(error.code)?key:undefined});
    }
  }
  return <>
    <button ref={trigger} type="button" className="ms-tools" disabled={disabled || !text.trim() || text.length>MANUSCRIPT_LIMIT}
      aria-controls={expanded?id:undefined} aria-expanded={expanded} onClick={onSignIn || toggle}>
      <Sparkles size={15}/>{t("处理文稿","Edit script")}<ChevronDown size={14}/>
    </button>
    {expanded && position && createPortal(<div className="mt-menu" ref={panel} id={id} role="group" aria-label={t("处理文稿","Edit script")}
      style={position} tabIndex={-1} data-panel-focus>
      {!shareSources?<div className="mt-quote">{t("请先同意将原稿发送给模型。","Allow sharing the manuscript first.")}</div>
        :locked?<div className="mt-quote">{t("全文已锁定，请先解锁要处理的部分。","Unlock at least one passage first.")}</div>
        :<Options t={t} start={(method,cost)=>{close();run(method,cost);}}/>}
    </div>,host)}
    {job && createPortal(<Comparison {...{job,trigger,t}} original={text} close={dismiss}
      retry={()=>run(job.method,job.cost,job.key)} apply={result=>{dismiss();adopt(result);}}/>,document.body)}
  </>;
}
