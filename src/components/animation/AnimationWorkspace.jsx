"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Clapperboard, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import WorkspaceHeader from "@/components/creation/WorkspaceHeader";
import Link from "@/components/ui/NavigationLink";
import "./animation.css";
import "./workbench.css";

export function Flyout({ label, icon, children, align = "right", up, primary, className="", hint }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  // The transport, composer and action bar may scroll independently. Anchor
  // to the trigger rather than letting any of those scrollports clip a menu.
  useLayoutEffect(()=>{
    if (!open) return;
    const root=ref.current, menu=root.querySelector(":scope > .an-pop");
    function place(event) {
      if (event?.type==="scroll" && menu.contains(event.target)) return;
      const box=root.getBoundingClientRect();
      if (!box.width) {root.open=false;return;}
      const top=box.top-16, bottom=window.innerHeight-box.bottom-16;
      const above=up?top>=Math.min(220,bottom):bottom<Math.min(240,top);
      menu.style.maxHeight=`${Math.max(48,Math.min(480,above?top:bottom))}px`;
      const left=align==="left"?box.left:box.right-menu.offsetWidth;
      menu.style.left=`${Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,left))}px`;
      menu.style.top=`${Math.max(6,above?box.top-menu.offsetHeight-6:box.bottom+6)}px`;
    }
    if (!root.open || !root.isConnected) return;
    if (menu.showPopover && !menu.matches(":popover-open")) menu.showPopover();
    place();
    const observer=new ResizeObserver(()=>place());
    observer.observe(menu);observer.observe(root);
    window.addEventListener("scroll",place,true);window.addEventListener("resize",place);
    return ()=>{
      observer.disconnect();window.removeEventListener("scroll",place,true);window.removeEventListener("resize",place);
      if (menu.hidePopover && menu.matches(":popover-open")) menu.hidePopover();
    };
  },[open,align,up]);
  useEffect(() => {
    if (!open) return;
    const close = event => {
      if (event.type === "keydown") {
        if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
        event.preventDefault();
        ref.current?.querySelector("summary")?.focus();
      } else if (ref.current?.contains(event.target)) return;
      if (ref.current) ref.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return <details className={className?`an-fly ${className}`:"an-fly"} ref={ref} data-up={up} data-align={align} data-primary={primary} onToggle={event => {if (event.target===event.currentTarget) setOpen(event.currentTarget.open);}}>
    <summary aria-label={label} aria-description={hint} title={hint?`${label} · ${hint}`:label}>{icon}<span>{label}</span><ChevronDown size={12} /></summary>
    <div className="an-pop" popover="manual" style={{position:"fixed",margin:0,right:"auto",bottom:"auto",visibility:open?"visible":"hidden"}} onClick={e => {
      if (e.target.closest("[data-dismiss]")) {ref.current.open=false;ref.current.querySelector("summary").focus({preventScroll:true});}
    }}>{children}</div>
  </details>;
}

export default function AnimationWorkspace({ tool,closeTool,creating,zh, title, kind, illustrated, version, children, mobilePreview, setMobilePreview, actions, locked, collapsed, setCollapsed,views, onProjects, projectsOpen, projectsDisabled }) {
  const t = (cn, en) => zh ? cn : en;
  const projects = t("我的项目", "Your projects");
  const toggle = collapsed ? t("展开对话", "Show chat") : t("收起对话", "Hide chat");
  const workspace=useRef(null);
  const inspecting=!!tool;
  useEffect(()=>{
    const node=workspace.current,viewport=window.visualViewport;
    if (!viewport) return;
    let frame;
    const measure=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const keyboard=window.innerWidth<=820 && viewport.scale===1 && node.contains(document.activeElement) && window.innerHeight-viewport.height>110;
        if (!keyboard) node.style.removeProperty("--an-keyboard-height");
        else node.style.setProperty("--an-keyboard-height",`${Math.max(185,viewport.height+viewport.offsetTop-node.getBoundingClientRect().top)}px`);
      });
    };
    viewport.addEventListener("resize",measure);viewport.addEventListener("scroll",measure);
    node.addEventListener("focusin",measure);node.addEventListener("focusout",measure);
    return ()=>{cancelAnimationFrame(frame);viewport.removeEventListener("resize",measure);viewport.removeEventListener("scroll",measure);
      node.removeEventListener("focusin",measure);node.removeEventListener("focusout",measure);};
  },[]);
  return <main ref={workspace} className="an-work" data-active-tool={tool || undefined} data-tool-open={inspecting} data-creating={!!creating} data-collapsed={collapsed} data-preview={mobilePreview}>
    <WorkspaceHeader title={<>
      <button type="button" className="an-project" aria-label={`${title} · ${projects}`} title={projects}
        aria-haspopup="dialog" aria-expanded={projectsOpen} disabled={locked || projectsDisabled} onClick={onProjects}>
        <Clapperboard size={17} /><span><strong>{title}</strong><small>{illustrated ? t("插画视频", "Illustrated") : kind.toUpperCase()} · {version ? `V${version}` : t("新项目", "New project")}</small></span><ChevronDown size={14}/>
      </button>
      {version && <Link href={`/video?mode=${kind}`} className="an-history" title={t("新建动画", "New animation")} aria-label={t("新建动画", "New animation")}><Plus size={17}/></Link>}
    </>} actions={actions} />
    {!creating && <nav className="an-mobile" aria-label={t("工作区","Workspace")}>
      <button disabled={locked} type="button" aria-pressed={!mobilePreview} onClick={()=>{views?.leave();setMobilePreview(false);}}>{t("创作对话","Chat")}{views?.reference && <small>{views.reference}</small>}</button>
      {views?views.items.map(item=><button type="button" key={item.id} disabled={locked || item.disabled} aria-pressed={mobilePreview && views.active===item.id}
        onClick={()=>{setMobilePreview(true);item.open();}}>{item.title}</button>):
        <button disabled={locked} type="button" aria-pressed={mobilePreview} onClick={()=>setMobilePreview(true)}>{t("画布与时间轴","Canvas & timeline")}</button>}
    </nav>}
    {!creating && <button type="button" disabled={locked} className="an-collapse" title={toggle} aria-label={toggle} aria-expanded={!collapsed} data-referenced={!!views?.reference} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</button>}
    {!creating && inspecting && <button type="button" className="vs-back-chat" disabled={locked} aria-label={t("返回对话","Back to chat")} onClick={()=>{closeTool();setCollapsed(false);}}><PanelLeftOpen size={16}/></button>}
    {children}
  </main>;
}
