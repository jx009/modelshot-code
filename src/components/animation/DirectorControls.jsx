"use client";

import { Children, isValidElement, useEffect, useState, useRef, useId, useCallback } from "react";
import { ChevronDown, Check, Search } from "lucide-react";
import Modal from "@/components/ui/Modal";
import "./director-controls.css";

// The dialog resolves only once. Leaving a page or superseding a decision cannot grant consent.
export function useDecision(zh) {
  const [question,setQuestion] = useState(null);
  const pending = useRef(null);
  const answer = useCallback(value => {
    pending.current?.(value); pending.current=null; setQuestion(null);
  },[]);
  const ask = useCallback((description,title,accept,decline,alternative) => new Promise(resolve => {
    pending.current?.(false); pending.current=resolve;
    setQuestion({description,title,accept,decline,alternative});
  }),[]);
  useEffect(()=>()=>{pending.current?.(false);pending.current=null;},[]);
  const title=question?.title || (zh?"确认操作":"Confirm changes");
  const dialog=question && <Modal label={title} className="ad-confirm ad-decision" onClose={()=>answer(false)}>
    <h2>{title}</h2>
    <div className="ad-decision-body">
      {typeof question.description === "string" ? question.description.split("\n").filter(Boolean).map((line,i)=><p key={i}>{line}</p>) : question.description}
    </div>
    <footer><button type="button" onClick={()=>answer(false)}>{question.decline || (zh?"返回":"Back")}</button>
      {question.alternative && <button type="button" onClick={()=>answer("alternative")}>{question.alternative}</button>}
      <button type="button" onClick={()=>answer(true)}>{question.accept || (zh?"确认继续":"Continue")}</button></footer>
  </Modal>;
  return [ask,dialog];
}

function choices(children, group="") {
  return Children.toArray(children).filter(isValidElement).flatMap(({type,props}) => type === "optgroup" ? choices(props.children,props.label) :
    type!=="option" ? choices(props.children,group) : [{ value:String(props.value??props.children), label:props.children, group, disabled:props.disabled }]);
}

// Top-layer listbox remains visible over a scrolling inspector, a timeline or an open modal.
export function Choice({ value,onChange,children,disabled,className="",name, label, displayValue, icon:Icon, zh=true, ...props }) {
  const ref=useRef(null), panel=useRef(null),filter=useRef(null),id=useId();
  const [open,setOpen]=useState(false), [focus,setFocus]=useState(0), [query,setQuery]=useState("");
  const options=choices(children), active=options.find(row=>row.value===String(value));
  const title=props["aria-label"] || name || label || "";
  const shown=options.filter(row=>`${row.group} ${row.label}`.toLowerCase().includes(query.toLowerCase().trim()));
  const search=options.length>8;
  const close=useCallback((restore=true)=>{
    if(panel.current?.hidePopover && panel.current.matches(":popover-open")) panel.current.hidePopover();
    setOpen(false); setQuery(""); if(restore) ref.current?.focus({preventScroll:true});
  },[]);
  useEffect(()=>{
    if (!open) return;
    const el=panel.current, trigger=ref.current;
    const position=event=>{
      if(event?.type==="scroll" && !el.contains(event.target)) {close(false);return;}
      const r=trigger.getBoundingClientRect();
      const below=innerHeight-r.bottom-14,above=r.top-14,up=below<255 && above>below;
      el.style.minWidth=`${Math.min(innerWidth-24,Math.max(157,r.width))}px`;
      el.style.maxHeight=`${Math.max(88,Math.min(344,up?above:below))}px`;
      el.style.left=`${Math.max(12, Math.min(innerWidth-el.offsetWidth-12,r.left))}px`;
      el.style.top=`${Math.max(6,up?r.top-el.offsetHeight-6:r.bottom+6)}px`;
    };
    if (el.showPopover) el.showPopover();else {el.removeAttribute("popover");el.style.position="fixed";}
    position();
    (filter.current || el).focus({preventScroll:true});
    const outside=e=>{ if(!el.contains(e.target) && !trigger.contains(e.target))close(false); };
    const key=e=>{if(e.key==="Escape"){e.preventDefault(); e.stopPropagation();close();}};
    document.addEventListener("pointerdown",outside,true);document.addEventListener("focusin",outside,true);
    document.addEventListener("keydown",key,true); window.addEventListener("resize",position); window.addEventListener("scroll",position,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside,true);document.removeEventListener("focusin",outside,true);
      document.removeEventListener("keydown",key,true);window.removeEventListener("resize",position);window.removeEventListener("scroll",position,true);
    };
  },[open,close]);
  useEffect(()=>{
    if(open) panel.current?.querySelector('[data-focused="true"]')?.scrollIntoView({block:"nearest"});
  },[open,focus,query]);
  function pick(row) {
    if (!row || disabled || row.disabled || ref.current?.matches(":disabled"))return;
    close();onChange?.({target:{value:row.value},currentTarget:{value:row.value}});
  }
  function toggle() {
    if(open)return close();
    setFocus(Math.max(0,options.indexOf(active)));setOpen(true);
  }
  function keys(event) {
    if (event.nativeEvent.isComposing || event.keyCode===229) return;
    if (event.key==="Tab"){close();return;}
    if(!["ArrowDown","ArrowUp","Home","End","Enter"," "].includes(event.key) || (event.target===filter.current && event.key===" ")) return;
    event.preventDefault();event.stopPropagation();
    if (event.key==="Enter" || event.key===" ") return pick(shown[focus]);
    const delta=["End","ArrowUp"].includes(event.key)?-1:1;
    let step=event.key==="Home"?-1:event.key==="End"?shown.length:focus;
    for(let i=0;i<shown.length;i++){
      step=(step+delta+shown.length)%shown.length;
      if(!shown[step].disabled){setFocus(step);break;}
    }
  }
  return <span className={`ad-choice ${className}`}>
    <button type="button" ref={ref} data-lane={props["data-lane"]} disabled={disabled} title={title} aria-label={title || undefined} aria-expanded={open} aria-controls={open?id:undefined} aria-haspopup="listbox" onClick={toggle} onKeyDown={e=>{if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();toggle();}}}>
      {Icon && <Icon size={15}/>}<span>{displayValue??active?.label??label??value}</span><ChevronDown size={12}/>
    </button>
    {open && <span ref={panel} className="ad-options" popover="manual" tabIndex={-1} onKeyDown={keys} onClick={event=>{event.stopPropagation();event.preventDefault();}}>
      {search && <span className="ad-search"><Search size={14}/><input ref={filter} value={query} type="search" aria-label={zh?"搜索选项":"Filter options"} placeholder={zh?"搜索…":"Search…"} onChange={e=>{setQuery(e.target.value); setFocus(0);}}/></span>}
      <span role="listbox" aria-label={title} id={id} aria-activedescendant={shown[focus]?`${id}-${focus}`:undefined}>
        {shown.map((row,i)=><span key={`${i}:${row.value}`}>
          {row.group && shown[i-1]?.group!==row.group && <small>{row.group}</small>}
          <button type="button" id={`${id}-${i}`} role="option" tabIndex={-1} aria-selected={active===row} disabled={row.disabled} data-focused={focus===i} onPointerMove={()=>setFocus(i)} onClick={()=>pick(row)}>{row.label}{active===row && <Check size={14}/>}</button>
        </span>)}
        {!shown.length && <small>{zh?"没有匹配项":"No matches"}</small>}
      </span>
    </span>}
  </span>;
}
