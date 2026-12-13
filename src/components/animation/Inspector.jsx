"use client";
import {useLayoutEffect,useRef} from 'react';
import {Captions,CodeXml,FolderOpen,Mic,Music,Palette,SlidersHorizontal,Volume2,X} from 'lucide-react';
import './inspector.css';

const sections={
  assets:[FolderOpen,'素材','Media'],voice:[Mic,'音色','Voice'],music:[Music,'配乐','Music'],effects:[Volume2,'音效','Effects'],
  captions:[Captions,'字幕','Text'],style:[Palette,'风格','Style'],settings:[SlidersHorizontal,'高级','Setup'],code:[CodeXml,'工程源码','Source'],
};
export function ToolRail({zh,tools,active,choose,locked,disabled=[]}) {
  return <nav className="vs-rail" aria-label={zh?'创作工具':'Studio tools'}>{tools.map(id=>{
    const [Icon,cn,en]=sections[id];
    return <button key={id} type="button" title={zh?cn:en} data-tool={id} aria-pressed={active===id} aria-expanded={active===id} disabled={locked || (active!==id && disabled.includes(id))} onClick={()=>choose(active===id?'':id)}>
      <Icon size={18} strokeWidth={1.7}/>{zh?cn:en}</button>;
  })}</nav>;
}
export function Inspector({zh,active,close,mixing=false,navigation,scrollKey,children}) {
  const pane=useRef(null),dismiss=useRef(null);
  const label=sections[active]?.[zh?1:2];
  const Icon=sections[active]?.[0];
  // Keep the section switcher outside the scroll area and preserve keyboard focus
  // when switching pages within the same inspector.
  useLayoutEffect(()=>{ pane.current.scrollTop=0; },[active,scrollKey]);
  useLayoutEffect(()=>{
    if(!active) return;
    const node=pane.current, workspace=node.closest('.an-work');
    const before=document.activeElement;
    dismiss.current.focus({preventScroll:true});
    // The phone sheet has a scrim. Keep tab stops on the tools and workspace
    // switches, not on inputs and timeline actions covered by the sheet.
    const mobile=window.matchMedia('(max-width:820px)');
    const covered=new Set();
    function syncSheet(){
      for(const element of covered) element.inert=false;
      covered.clear();
      if(!mobile.matches) return;
      for(const element of workspace.querySelectorAll(':scope > :is(.an-chat,.an-output,.vs-start):not([inert])')) {
        covered.add(element);
        element.inert=true;
      }
    }
    syncSheet();
    mobile.addEventListener('change',syncSheet);
    function key(event){
      if(event.key!=='Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
      if(document.fullscreenElement || document.querySelector('dialog[open]') || workspace.querySelector('.an-player[data-expanded=true],.an-fly[open]')) return;
      event.preventDefault();
      close();
    }
    function outside(event){
      // Keep selections, timeline drags, nested pickers and chat interactive.
      if(event.target.matches('.an-stage,.an-board,.vs-start') && !document.fullscreenElement && !event.target.closest('dialog,[data-expanded=true]')) close();
    }
    window.addEventListener('keydown',key);
    workspace.addEventListener('click',outside);
    return ()=>{
      mobile.removeEventListener('change',syncSheet);
      for(const element of covered) element.inert=false;
      window.removeEventListener('keydown',key);
      workspace.removeEventListener('click',outside);
      for(const audio of node.querySelectorAll('audio')) audio.pause();
      if(node.parentElement?.contains(document.activeElement) || document.activeElement===document.body) before?.focus?.({preventScroll:true});
    };
  },[active,close]);
  return <><button type="button" tabIndex={-1} aria-hidden="true" hidden={!active} className="vs-scrim" onClick={close}/>
    <aside className="vs-inspector" hidden={!active} aria-label={label} data-mixing={mixing} data-source={active==='code'}>
      <header><strong>{Icon && <Icon size={17} strokeWidth={1.8}/>}{label}</strong><button ref={dismiss} type="button" onClick={close} aria-label={zh?'收起工具':'Close tool'}><X size={17}/></button></header>
      {navigation}
      <div className="vs-scroll" ref={pane}>{children}</div>
    </aside></>;
}
