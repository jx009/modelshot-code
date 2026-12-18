"use client";
import ProjectCover from "./ProjectCover";
import { SINGLE_SHOT_ENTRY_ENABLED, STORYBOARD_ENTRY_ENABLED } from "@/lib/creation/launcher-items";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";
import Link from "@/components/ui/NavigationLink";
import { Plus, Clapperboard, ArrowUpRight, Search, X, MoreHorizontal, Pencil, Trash2, LoaderCircle } from "lucide-react";
import { api } from "@/lib/client-api";
import { invalidateProjectLists, peekProjectList, readProjectList } from "@/lib/studio/project-list";
import Modal from "@/components/ui/Modal";
import { useDebouncedValue } from "@/components/ui/useDebouncedValue";
import { usePageVisible } from "@/components/ui/LocalNavigation";
import { projectHref, projectIdentity, isCreationProject, isAnimationProject, isVideoProject } from "@/lib/creation/project-links";
import { useVideoRestricted, useVideoVisible } from "@/components/video/VideoAccess";
import GuestGate from "@/components/ui/GuestGate";
import { useAuth } from "@/components/auth/AuthProvider";
import "./projects.css";

const filters = [["all", "全部", "All"], ["canvas", "自由画布", "Canvas"], ["films", "视频", "Video"], ["commerce", "电商套图", "Commerce"], ["slides", "PPT", "Slides"], ["trash", "已删除", "Deleted"]];
const videoFilters = [
  ["films", "全部视频", "All videos"],
  ["html", "HTML 视频", "HTML video"],
  ["svg", "SVG 动画", "SVG animation"],
  ...(SINGLE_SHOT_ENTRY_ENABLED ? [["video", "单镜头视频", "Single shot"]] : []),
  ...(STORYBOARD_ENTRY_ENABLED ? [["motion", "分镜成片", "Storyboard"]] : []),
];

export default function CreativeProjects() {
  const { status, data: session } = useSession();
  const userId = session?.user?.id;
  return <ProjectLibrary key={userId || status} userId={userId} status={status} />;
}

function ProjectLibrary({ userId, status }) {
  const auth = useAuth(), visible = usePageVisible();
  const locale = useLocale(), zh = locale === "zh";
  const videoVisible = useVideoVisible();
  const videoRestricted = useVideoRestricted();
  const [rows, setRows] = useState(null), [search, setSearch] = useState(""), [selection, setFilter] = useState("all");
  const filter = !videoVisible && videoFilters.some(([id]) => id === selection) ? "all" : selection;
  const visibleRows = !videoVisible && rows ? rows.filter(row => !isVideoProject(row)) : rows;
  const [cursor, setCursor] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [menu, setMenu] = useState(null), [editing, setEditing] = useState(null), [name, setName] = useState("");
  const [removing, setRemoving] = useState(null), [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const videos = videoFilters.some(([id]) => id === filter);
  const createHref = !videos ? "/studio-v2?new=1" : filter === "films" ? "/video" : `/video?mode=${filter}`;
  const debouncedSearch = useDebouncedValue(search);
  const query = new URLSearchParams({ paged: "1", scope: "creation", q: debouncedSearch, kind: filter }).toString();
  const activeQuery = useRef(query);
  const displayedQuery = useRef(null), readRevision = useRef(0), mutation = useRef(false);
  useEffect(() => { activeQuery.current = query; }, [query]);
  useEffect(() => {
    if (status !== "authenticated" || !visible) return;
    const abort = new AbortController();
    const revision = ++readRevision.current;
    async function load() {
      setLoading(true);
      try {
        const data = await readProjectList(userId, query, { signal: abort.signal });
        if (abort.signal.aborted || revision !== readRevision.current) return;
        setRows(data.items);
        setCursor(data.nextCursor);
      }
      catch (err) {
        if (abort.signal.aborted || revision !== readRevision.current) return;
        if ([401, 403].includes(err.status)) {
          invalidateProjectLists(userId);
          setRows(null);
          setCursor(null);
        }
        setError(err.message);
      }
      finally { if (!abort.signal.aborted && revision === readRevision.current) setLoading(false); }
    }
    void Promise.resolve().then(() => {
      if (abort.signal.aborted) return;
      if (displayedQuery.current !== query) {
        const cached = peekProjectList(userId, query);
        setRows(cached?.items ?? null);
        setCursor(cached?.nextCursor ?? null);
        setError("");
        displayedQuery.current = query;
      }
      if (saving) { setLoading(false); return; }
      void load();
    });
    return () => abort.abort();
  }, [query, status, userId, saving, refresh, visible, videoRestricted]);
  useEffect(() => {
    if (!menu || !visible) return;
    const close = event => {
      if (event.type === "keydown") {
        if (event.key !== "Escape") return;
        event.target.closest?.(".mp-card-menu")?.querySelector("button[aria-expanded]")?.focus();
        setMenu(null);
      } else if (!event.target.closest?.(".mp-card-menu")) setMenu(null);
    };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [menu, visible]);
  async function rename(row) {
    if (!name.trim()) return;
    if (isAnimationProject(row)) {
      return mutate(row, { method: "POST", body: { sessionId: row.id, name: name.trim(), revision: Date.parse(row.updatedAt) } }, name.trim());
    }
    await mutate(row, { method: "PATCH", body: { name: name.trim(), ...(isCreationProject(row) ? { updatedAt: row.updatedAt } : { version: row.version }) } }, name.trim());
  }
  async function more() {
    if (!cursor || loading || mutation.current) return;
    const revision = readRevision.current;
    setLoading(true);
    try { const data = await readProjectList(userId, `${query}&cursor=${encodeURIComponent(cursor)}`); if (activeQuery.current !== query || revision !== readRevision.current) return; setRows(current => [...(current || []), ...data.items.filter(item => !current?.some(row => projectIdentity(row) === projectIdentity(item)))]); setCursor(data.nextCursor); }
    catch (err) { if (activeQuery.current === query && revision === readRevision.current) setError(err.message); }
    finally { if (activeQuery.current === query && revision === readRevision.current) setLoading(false); }
  }
  async function remove() {
    if (removing) await mutate(removing, { method: "DELETE" });
  }
  async function restore(row) {
    await mutate(row, { method: "PATCH", body: { restore: true } });
  }
  async function mutate(row, options, nextName) {
    if (mutation.current || (isAnimationProject(row) && !nextName)) return;
    mutation.current = true;
    readRevision.current++;
    const originalIndex = rows.findIndex(item => projectIdentity(item) === projectIdentity(row));
    invalidateProjectLists(userId);
    setSaving(true); setError(""); setEditing(null); setRemoving(null);
    setRows(current => nextName === undefined ? current.filter(item => projectIdentity(item) !== projectIdentity(row)) : current.map(item => projectIdentity(item) === projectIdentity(row) ? { ...item, name: nextName } : item));
    try {
      const url = isAnimationProject(row) ? "/api/animation/agent?action=rename" : `${isCreationProject(row) ? "/api/creation/projects" : "/api/studio/documents"}/${row.id}`;
      const result = await api(url, { ...options, timeoutMs: 15000 });
      if (activeQuery.current === query && nextName !== undefined) setRows(current => current?.map(item => projectIdentity(item) === projectIdentity(row) ? { ...item, ...result } : item) ?? null);
    } catch (err) {
      if (activeQuery.current === query) {
        setRows(current => {
          if (!current) return current;
          if (current.some(item => projectIdentity(item) === projectIdentity(row))) return current.map(item => projectIdentity(item) === projectIdentity(row) ? row : item);
          const restored = [...current]; restored.splice(Math.max(0, originalIndex), 0, row); return restored;
        });
        setError(["DOCUMENT_VERSION_CONFLICT", "ANIMATION_EDIT_CONFLICT"].includes(err.code) ? zh ? "项目已在其他页面更新，请刷新后重试" : "Project changed elsewhere. Refresh and retry." : err.code === "CREATION_PROJECT_BUSY" ? zh ? "该项目仍有创作任务，请先完成或取消任务后再删除。" : "Finish or cancel the project's active task before deleting it." : err.message);
      }
    } finally {
      invalidateProjectLists(userId);
      mutation.current = false;
      setSaving(false);
      setRefresh(value => value + 1);
    }
  }
  return <><section className="mp-library">
    <header className="mp-heading"><h1>{zh ? "我的项目" : "My projects"}</h1><label className="mp-search"><Search size={18} /><input type="search" aria-label={zh ? "搜索项目" : "Search projects"} placeholder={zh ? "搜索项目" : "Search projects"} value={search} onChange={event => setSearch(event.target.value)} />{search && <button aria-label={zh ? "清空搜索" : "Clear search"} onClick={() => setSearch("")}><X size={15} /></button>}</label></header>
    <div className="mp-filters" role="group" aria-label={zh ? "项目类型" : "Project type"}>
      {filters.filter(([id]) => videoVisible || id !== "films").map(([id, cn, en]) => <button key={id} aria-pressed={id === "films" ? videos : filter === id} onClick={() => setFilter(id)}>{zh ? cn : en}</button>)}
    </div>
    {videos && <div className="mp-filters mp-video-filters" role="group" aria-label={zh ? "视频类型" : "Video type"}>
      {videoFilters.map(([id, cn, en]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{zh ? cn : en}</button>)}
      {userId && <Link className="mp-animations" href="/animation/sessions"><Clapperboard size={15}/>{zh ? "管理动画项目" : "Manage animations"}<ArrowUpRight size={13}/></Link>}
    </div>}
    {error && <p role="alert" className="mp-error">{error}</p>}
    {saving && <p role="status">{zh ? "正在同步项目修改…" : "Syncing project changes…"}</p>}
    {status === "unauthenticated" ? <GuestGate images={["petal-editorial.17c20ad4930e", "glass-orbit.fcb7cbd2851f", "tea-ceremony.e2220360fc96"]} title={zh ? "你的作品都在这里" : "All your work, in one place"} description={zh ? "登录后自动保存项目，随时回来继续创作。" : "Sign in to save projects and pick up where you left off."} action={zh ? "登录" : "Sign in"} onAction={() => auth.open()} /> : <>
      <div className="mp-grid" aria-busy={loading}>
        <Link href={createHref} className="mp-new"><span><Plus size={28} /></span><strong>{videos ? zh ? "新建视频" : "New video" : zh ? "新建项目" : "New project"}</strong></Link>
        {visibleRows === null ? Array.from({ length: 5 }, (_, i) => <div className="mp-skeleton" key={i} />) : visibleRows.map(row => <article className="mp-card" key={projectIdentity(row)}>
          <Link className="mp-cover" href={projectHref(row)} aria-label={row.name} aria-disabled={filter === "trash"} onClick={event => { if (filter === "trash") event.preventDefault(); }}>
            <ProjectCover row={row} zh={zh} sizes="(max-width:600px) 90vw, 320px"/>
          </Link>
          <div className="mp-card-footer"><div>{editing === projectIdentity(row) ? <form onSubmit={event => { event.preventDefault(); rename(row); }}><input autoFocus aria-label={zh ? "项目名称" : "Project name"} maxLength={isAnimationProject(row) ? 60 : 100} value={name} disabled={saving} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === "Escape") setEditing(null); }} /><button disabled={saving || !name.trim()}>{zh ? "保存" : "Save"}</button><button type="button" disabled={saving} onClick={() => setEditing(null)}>{zh ? "取消" : "Cancel"}</button></form> : <h2 title={row.name}>{row.name}</h2>}<time dateTime={row.updatedAt}>{zh ? "更新于 " : "Updated "}{new Date(row.updatedAt).toLocaleString(locale, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></div>
            <div className="mp-card-menu">
              {filter === "trash" ? <button disabled={saving} onClick={() => restore(row)}>{zh ? "恢复" : "Restore"}</button> : <button aria-label={zh ? `项目菜单：${row.name}` : `Project menu: ${row.name}`} aria-expanded={menu === projectIdentity(row)} onClick={() => setMenu(menu === projectIdentity(row) ? null : projectIdentity(row))}><MoreHorizontal size={20} /></button>}
              {menu === projectIdentity(row) && <div>
                {isAnimationProject(row) && <Link href={projectHref(row)} onClick={() => setMenu(null)}><Clapperboard size={14}/>{zh ? "继续编辑" : "Continue editing"}</Link>}
                <button onClick={() => { setEditing(projectIdentity(row)); setName(row.name); setMenu(null); }}><Pencil size={14} />{zh ? "重命名" : "Rename"}</button>
                {!isAnimationProject(row) && <button onClick={() => { setRemoving(row); setMenu(null); }}><Trash2 size={14} />{zh ? "删除" : "Delete"}</button>}
              </div>}
            </div>
          </div>
        </article>)}
      </div>
      {visibleRows?.length === 0 && <p className="mp-empty">{search ? zh ? "未找到相关项目" : "No matching projects" : zh ? "从新建项目开始，创作过程会自动保存" : "Start a project. Your work saves automatically."}</p>}
      {cursor && <button className="mp-more" disabled={loading} onClick={more}>{loading && <LoaderCircle className="ms-spin" size={15} />}{zh ? "加载更多" : "Load more"}</button>}
    </>}
    {removing && <Modal label={zh ? "删除项目" : "Delete project"} onClose={() => { if (!saving) setRemoving(null); }}><h2>{zh ? "删除项目？" : "Delete project?"}</h2><p>{removing.name}</p><p>{zh ? "项目移入“已删除”，可恢复；其他项目不受影响。" : "The project moves to Deleted and can be restored. Other projects stay unchanged."}</p><div className="dialog-actions"><button className="button" disabled={saving} onClick={() => setRemoving(null)}>{zh ? "取消" : "Cancel"}</button><button className="button primary" disabled={saving} onClick={remove}>{zh ? "删除" : "Delete"}</button></div></Modal>}
  </section></>;
}
