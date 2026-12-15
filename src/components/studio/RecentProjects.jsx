"use client";
import { useEffect, useRef, useState } from "react";
import { History, FolderOpen, Film, X } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { peekProjectList, readProjectList } from "@/lib/studio/project-list";
import { usePageVisible } from "@/components/ui/LocalNavigation";
import { projectHref, projectIdentity, isVideoProject } from "@/lib/creation/project-links";
import { useVideoVisible } from "@/components/video/VideoAccess";
import "./recent-projects.css";

export default function RecentProjects({ zh, onChoose, disabled, userId }) {
  const visible = usePageVisible();
  const [open, setOpen] = useState(false), [snapshot, setSnapshot] = useState({ userId: null, rows: null }), [error, setError] = useState("");
  const videoVisible = useVideoVisible();
  const rows = snapshot.userId === userId ? (videoVisible ? snapshot.rows : snapshot.rows?.filter(row => !isVideoProject(row)) ?? null) : null;
  const root = useRef(null), trigger = useRef(null);
  const query = onChoose ? "paged=1" : "paged=1&scope=creation";
  useEffect(() => {
    if (!open || !userId || !visible) return;
    const abort = new AbortController();
    readProjectList(userId, query, { signal: abort.signal }).then(data => {
      if (!abort.signal.aborted) setSnapshot({ userId, rows: data.items });
    }).catch(err => { if (!abort.signal.aborted) setError(err.message); });
    const close = event => { if (event.type === "keydown" ? event.key === "Escape" : !root.current?.contains(event.target)) { setOpen(false); if (event.type === "keydown") trigger.current?.focus(); } };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { abort.abort(); document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open, userId, visible, query, videoVisible]);
  return <div className="mr-recent" ref={root}><button className="mr-trigger" disabled={disabled || !userId} ref={trigger} aria-label={zh ? "最近项目" : "Recent projects"} aria-expanded={open} onClick={() => { if (!open) setSnapshot({ userId, rows: peekProjectList(userId, query)?.items ?? null }); setOpen(value => !value); setError(""); }}><History size={18} /></button>{open && <section className="mr-popover" aria-label={zh ? "我的项目库" : "Project library"}><header><strong>{zh ? "我的项目库" : "Project library"}</strong><button aria-label={zh ? "关闭最近项目" : "Close recent projects"} onClick={() => setOpen(false)}><X size={16} /></button></header>{error ? <p role="alert">{error}</p> : rows === null ? <p>{zh ? "正在加载…" : "Loading…"}</p> : !rows.length ? <p>{zh ? "还没有项目" : "No projects yet"}</p> : <div className="mr-list">{rows.map((row, i) => {
    const date = new Date(row.updatedAt), day = date.toLocaleDateString(), today = day === new Date().toLocaleDateString();
    const label = today ? zh ? "今日" : "Today" : date.toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" });
    const Icon = isVideoProject(row) ? Film : FolderOpen;
    const child = <><Icon size={16} /><span>{row.name}</span><time>{date.toLocaleTimeString(zh ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit" })}</time></>;
    return <div key={projectIdentity(row)}>{(!i || new Date(rows[i - 1].updatedAt).toLocaleDateString() !== day) && <h3>{label}</h3>}{onChoose && row.kind === "canvas" ? <button onClick={() => { setOpen(false); onChoose(row.id); }}>{child}</button> : <Link href={projectHref(row)}>{child}</Link>}</div>;
  })}</div>}
    {videoVisible && !onChoose && <Link className="mr-all" href="/animation/sessions" onClick={() => setOpen(false)}>{zh ? "我的动画" : "My animations"}</Link>}
    <Link className="mr-all" href="/projects" onClick={() => setOpen(false)}>{zh ? "查看全部项目" : "View all projects"}</Link></section>}</div>;
}
