"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Clapperboard, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import WorkspaceHeader from "@/components/creation/WorkspaceHeader";
import Link from "@/components/ui/NavigationLink";
import "./animation.css";

export function Flyout({ label, icon, children, align = "right", up, primary }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = event => {
      if (event.type === "keydown") {
        if (event.key !== "Escape" || event.isComposing) return;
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
  return <details className="an-fly" ref={ref} data-up={up} data-align={align} data-primary={primary} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label={label} title={label}>{icon}<span>{label}</span><ChevronDown size={12} /></summary>
    <div className="an-pop" onClick={e => { if (e.target.closest("[data-dismiss]")) ref.current.open = false; }}>{children}</div>
  </details>;
}

export default function AnimationWorkspace({ tool,closeTool,canvasId,creating,zh, title, kind, version, children, mobilePreview, setMobilePreview, actions, locked, collapsed, setCollapsed,views }) {
  const t = (cn, en) => zh ? cn : en;
  const projects = t("我的动画", "My animations");
  const toggle = collapsed ? t("展开对话", "Show chat") : t("收起对话", "Hide chat");
  const workspace=useRef(null);
  const inspecting=!!tool;
  // The floating card ends above playback controls, including when the timeline
  // is resized or transport buttons wrap. Never measure a secondary modal player.
  useLayoutEffect(()=>{
    if (!inspecting || !canvasId) return;
    const root=workspace.current;
    const stage=root.querySelector(":scope > .an-output > .an-player > .an-stage, :scope > .an-output > .an-desk > .an-player > .an-stage");
    if (!stage) return;
    const measure=()=>{
      const bottom=stage.getClientRects().length?Math.max(0,root.getBoundingClientRect().bottom-stage.getBoundingClientRect().bottom):0;
      root.style.setProperty("--vs-bottom",`${bottom}px`);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(stage.parentElement);
    observer.observe(stage);
    measure();
    return ()=>{observer.disconnect();root.style.removeProperty("--vs-bottom");};
  },[inspecting,canvasId]);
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
      <Link className="an-project" href="/animation/sessions" aria-label={`${title} · ${projects}`} title={projects}>
        <Clapperboard size={17} /><span><strong>{title}</strong><small>{kind.toUpperCase()} · {version ? `V${version}` : t("新项目", "New project")}</small></span><ChevronDown size={14}/>
      </Link>
      {version && <Link href={`/video?mode=${kind}`} className="an-history" title={t("新建动画", "New animation")} aria-label={t("新建动画", "New animation")}><Plus size={17}/></Link>}
    </>} actions={actions} />
    {!creating && <nav className="an-mobile" aria-label={t("工作区","Workspace")}>
      <button disabled={locked} type="button" aria-pressed={!mobilePreview} onClick={()=>{views?.leave();setMobilePreview(false);}}>{t("创作对话","Chat")}</button>
      {views?views.items.map(item=><button type="button" key={item.id} disabled={locked || item.disabled} aria-pressed={mobilePreview && views.active===item.id}
        onClick={()=>{setMobilePreview(true);item.open();}}>{item.title}</button>):
        <button disabled={locked} type="button" aria-pressed={mobilePreview} onClick={()=>setMobilePreview(true)}>{t("画布与时间轴","Canvas & timeline")}</button>}
    </nav>}
    {!creating && <button type="button" disabled={locked} className="an-collapse" title={toggle} aria-label={toggle} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</button>}
    {!creating && inspecting && <button type="button" className="vs-back-chat" disabled={locked} aria-label={t("返回对话","Back to chat")} onClick={()=>{closeTool();setCollapsed(false);}}><PanelLeftOpen size={16}/></button>}
    {children}
  </main>;
}
