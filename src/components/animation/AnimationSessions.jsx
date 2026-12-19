"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { progressLabel, useVisibleProject } from "./project-progress";
import { useLocale } from "next-intl";
import { Pencil, ArrowLeft, Clapperboard, PenTool, Plus, Star, LoaderCircle } from "lucide-react";
import Modal from "@/components/ui/Modal";
import "./director-controls.css";
import { useAuth } from "@/components/auth/AuthProvider";
import { useSession } from "next-auth/react";
import { VIDEO_LABELS } from "@/components/video/VideoModes";
import "@/components/discover/projects.css";
import Link from "@/components/ui/NavigationLink";
import { api } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import { animationMessage } from "./messages";

const VersionViewer=dynamic(()=>import("./VersionViewer"));
function HistoryItem({row, children}) {
  const host=useRef(null);
  const {project}=useVisibleProject(host,row,row.status==="running");
  return <li ref={host}>{children(project)}</li>;
}
export default function AnimationSessions() {
  const locale = useLocale(), zh = locale.startsWith("zh"), t = (cn, en) => zh ? cn : en;
  const {status,data:account}=useSession(),auth=useAuth();
  const userId=account?.user?.id;
  const [more,showMore]=useState(false),[busy,working]=useState(false),[editing,rename]=useState(null),[issue,fail]=useState("");
  const [filter, setFilter] = useState("all");
  const [query,type]=useState(""),[search,submit]=useState(""),[history,inspect]=useState(null);
  const url=`/api/animation/agent?filter=${filter}&q=${encodeURIComponent(search)}`;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: true, sessions: [], error: "" });

  useEffect(() => {
    if (status !== "authenticated") return;
    const controller = new AbortController();
    api(url, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) {setState({userId,url,loading:false,sessions:data.sessions || [],error:""});showMore(data.sessions?.length===50);} })
      .catch(failure => { if (!controller.signal.aborted) setState({userId,url,loading:false,sessions: [], error: failure.code || "REQUEST_FAILED" }); });
    return () => controller.abort();
  }, [status,revision,userId,url]);

  async function loadMore() {
    const cursor=state.sessions.at(-1)?.id;
    if (!cursor || busy) return;
    working(true);fail("");
    try {
      const data=await api(`${url}&after=${encodeURIComponent(cursor)}`);
      setState(prev=>prev.userId!==userId || prev.url!==url?prev:{...prev,sessions:[...prev.sessions,...data.sessions.filter(row=>!prev.sessions.some(item=>item.id===row.id))]});
      showMore(data.sessions.length===50);
    } catch {fail(t("无法加载更早项目。","Cannot load earlier projects."));} finally {working(false);}
  }
  async function save(event) {
    event.preventDefault(); if (!editing || busy) return;
    working(true);fail("");
    try {
      await api("/api/animation/agent?action=rename",{method:"POST",body:{sessionId:editing.id,name:editing.name.trim(),revision:Date.parse(editing.updatedAt)}});
      invalidateProjectLists(userId);
      rename(null);setRevision(v=>v+1);
    } catch {fail(t("项目可能已改变，请刷新后再试。","The project may have changed. Refresh and retry."));} finally {working(false);}
  }

  async function toggle(item) {
    if (busy || item.status!=="completed") return;
    working(true);fail("");
    try {
      await api("/api/animation/agent?action=feedback",{method:"POST",body:{sessionId:item.id,runId:item.runId,steps:item.steps,favorite:!item.favorite}});
      setState(prev=>({...prev,sessions:prev.sessions.map(s=>s.runId===item.runId?{...s,favorite:!s.favorite}:s)}));
    } catch {fail(t("未能更新收藏，请刷新后重试。","Favorite not updated. Refresh and try again."));}
    finally {working(false);}
  }
  async function versions(item) {
    if (busy || !item.lastPlayable) return;
    working(true);fail("");
    try {
      const page=await api(`/api/animation/agent?sessionId=${encodeURIComponent(item.id)}&before=2147483647`);
      if (!page.versions.length) throw new Error();
      inspect({session:item,versions:page.versions,initial:page.versions[0],userId});
    } catch {fail(t("历史版本加载失败。","Could not load version history."));}
    finally {working(false);}
  }
  const rows=userId && state.userId===userId && state.url===url?state.sessions.filter(item=>filter!=="saved" || item.favorite):[];
  const labels = { superseded:t("已转新版","Superseded"),discarded:t("已放弃候选","Discarded"),candidate:t("候选待确认","Candidate ready"), running: t("生成中", "Running"), paused: t("暂停", "Paused"), waiting_input: t("待确认", "Needs approval"), cancelled: t("已结束", "Ended"), failed: t("生成失败", "Failed"), completed: t("已完成", "Complete") };
  function statusText(item) {
    if (item.held) return t("待结算","Held");
    if (item.timingShot) return t(`第 ${item.timingShot} 镜录音待对齐`,`Shot ${item.timingShot} · timing`);
    if (item.revisionPending) return t("修订待确认","Revision pending");
    if (item.status==="completed" && item.listenRequired) return t("人声待复听","Check narration");
    if (item.status==="paused" && item.voiceRequested && item.voiceReady!=null && Number(item.voiceReady)<Number(item.voiceRequested)) return t(`暂停 · 已录 ${item.voiceReady}/${item.voiceRequested}`,`Paused · ${item.voiceReady}/${item.voiceRequested} takes`);
    return progressLabel(item,zh) || labels[item.status] || item.status;
  }
  return <main className="mp-library">
    <Link href="/projects" className="inline-flex items-center gap-2 text-xs text-secondary-text mb-5"><ArrowLeft size={14}/>{t("全部项目", "All projects")}</Link>
    <header className="mp-heading mp-animation-heading">
      <h1>{t("我的动画", "My animations")}</h1>
      <div className="mp-animation-actions">{["html","svg"].map(kind => <Link href={`/video?mode=${kind}`} key={kind}><Plus size={15}/>{VIDEO_LABELS[kind][zh ? 0 : 1]}</Link>)}</div>
    </header>
    <form className="flex flex-wrap items-center gap-2 mb-4" onSubmit={e=>{e.preventDefault();submit(query.trim());}}>
      <input className="rounded-xl border border-divider bg-bg-page px-3 py-2 text-sm" type="search" aria-label={t("搜索动画项目","Search animations")} placeholder={t("项目名称或编号","Project name or ID")} maxLength={100} value={query} onChange={e=>type(e.target.value)}/>
      <button type="submit" disabled={busy} className="text-sm text-primary">{t("搜索","Search")}</button>
      {search && <button type="button" onClick={()=>{type("");submit("");}}>{t("清空","Clear")}</button>}
    </form>
    <div className="mp-filters">{[["all",t("最近项目", "Recent")],["html","HTML"],["svg","SVG"],["saved",t("我的收藏", "Favorites")],["drafts",t("云端草稿","Drafts")],["attention",t("待处理","Needs attention")]].map(([id,label]) => <button key={id} type="button" disabled={busy} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
    {status === "unauthenticated" ? <button className="mp-more" onClick={() => auth.open()}>{t("登录查看动画项目", "Sign in to view projects")}</button>
      : state.loading || state.url!==url || state.userId!==userId ? <p role="status" className="flex items-center gap-2 text-sm text-secondary-text"><LoaderCircle size={14} className="animate-spin"/>{t("加载中…", "Loading…")}</p>
      : state.error ? <p role="alert" className="mp-empty">{animationMessage(state.error, zh)}<button type="button" className="text-primary" onClick={() => { setState({ loading: true, sessions: [], error: "" }); setRevision(n => n+1); }}>{t("重试", "Retry")}</button></p>
      : !rows.length ? <p className="mp-empty">{search?t("没有找到相符的工程。","No matching projects."):filter === "saved" ? t("还没有收藏的动画。", "No favorites yet.") : t("这里还没有动画项目。", "No animation projects here yet.")}</p>
      : <ul className="mp-history">{rows.map(row => <HistoryItem key={`${row.id}:${row.updatedAt}`} row={row}>{item => <>
        <Link href={`/animation/${item.id}`}>
          <span className="mp-format" data-kind={item.kind}>{item.kind === "html" ? <Clapperboard size={21}/> : <PenTool size={21}/>}</span>
          <span>
            <small><b>{VIDEO_LABELS[item.kind][zh ? 0 : 1]}</b> · <span data-status={item.status}>{statusText(item)}</span>{item.draft && <b>{t("有云端草稿","Draft available")}</b>}{item.favorite && <Star size={13} fill="currentColor" aria-label={t("已收藏", "Favorite")}/>}</small>
            <strong title={item.name}>{item.name}</strong>
            <small>{item.promptRatio} · {item.promptDuration}s · V{item.currentVersion}<time dateTime={item.updatedAt}>{new Date(item.updatedAt).toLocaleDateString(locale)}</time></small>
          </span>
        </Link>
        <div className="flex items-center justify-end gap-2 p-2 text-xs text-secondary-text">
          {item.lastPlayable && <button disabled={busy} type="button" className="px-2 text-primary" onClick={()=>versions(item)}>{t("查看版本","Versions")} · V{item.lastPlayable}</button>}
          {item.status==="completed" && <button type="button" disabled={busy} aria-pressed={item.favorite} onClick={()=>toggle(item)}>{item.favorite?t("取消收藏","Unsave"):t("收藏","Save")}</button>}
        <button type="button" className="px-3 text-secondary-text" aria-label={`${t("重命名","Rename")} ${item.name}`} onClick={()=>{fail("");rename({...item,userId});}}><Pencil size={15}/></button></div>
      </>}</HistoryItem>)}</ul>}
    {history && history.userId===userId && <VersionViewer {...history} zh={zh} close={()=>inspect(null)}/>}
    {issue && !editing && <p role="alert">{issue}</p>}
    {more && state.url===url && state.userId===userId && <button type="button" className="mp-more" disabled={busy} onClick={loadMore}>{t("加载更多项目","Load earlier projects")}</button>}
    {editing && editing.userId===userId && <Modal label={t("重命名","Rename")} className="ad-confirm" onClose={()=>rename(null)}>
      <form onSubmit={save}><h2>{t("重命名项目","Rename project")}</h2>
        <input type="text" className="my-4 w-full rounded-xl border border-divider p-3" aria-label={t("项目名称","Project name")} value={editing.name} required maxLength={60} onChange={e=>rename({...editing,name:e.target.value})}/>
        {issue && <p role="alert">{issue}</p>}
        <footer><button type="button" onClick={()=>rename(null)}>{t("取消","Cancel")}</button><button type="submit" disabled={busy || !editing.name.trim()}>{t("保存","Save")}</button></footer>
      </form>
    </Modal>}
  </main>;
}
