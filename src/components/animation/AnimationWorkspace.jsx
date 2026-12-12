"use client";

import { useEffect, useRef, useState } from "react";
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
        if (event.key !== "Escape") return;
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

export default function AnimationWorkspace({ zh, title, kind, version, children, mobilePreview, setMobilePreview, actions, locked, collapsed, setCollapsed }) {
  const t = (cn, en) => zh ? cn : en;
  const projects = t("我的动画", "My animations");
  const toggle = collapsed ? t("展开对话", "Show chat") : t("收起对话", "Hide chat");
  return <main className="an-work" data-collapsed={collapsed} data-preview={mobilePreview}>
    <WorkspaceHeader title={<>
      <Link className="an-project" href="/animation/sessions" aria-label={`${title} · ${projects}`} title={projects}>
        <Clapperboard size={17} /><span><strong>{title}</strong><small>{kind.toUpperCase()} · {version ? `V${version}` : t("新项目", "New project")}</small></span><ChevronDown size={14}/>
      </Link>
      {version && <Link href={`/video?mode=${kind}`} className="an-history" title={t("新建动画", "New animation")} aria-label={t("新建动画", "New animation")}><Plus size={17}/></Link>}
    </>} actions={actions} />
    <nav className="an-mobile">{[false,true].map(value => <button disabled={locked} key={String(value)} type="button" aria-pressed={mobilePreview === value} onClick={() => setMobilePreview(value)}>{value ? t("画布与时间轴", "Canvas & timeline") : t("创作对话", "Chat")}</button>)}</nav>
    <button type="button" disabled={locked} className="an-collapse" title={toggle} aria-label={toggle} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</button>
    {children}
  </main>;
}
