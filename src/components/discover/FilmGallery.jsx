"use client";

import AnimationStyles from "@/components/animation/AnimationStyles";
import {styleBrief} from "@/lib/video/animation-styles";
import {variableDescription} from "@/lib/video/film-variables";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import { ArrowUpRight, Bookmark, BookOpen, ChartColumn, Clapperboard, GraduationCap, Orbit, Search, ShoppingBag, Sparkles, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { useVideoDrafts, useVideoMode } from "@/components/video/VideoDrafts";
import { api, requestKey } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import FilmRemix,{filmOptions} from "./FilmRemix";
import {remixDefaults,remixProblem} from "@/lib/video/film-remix";
import {templateFocus} from "@/lib/video/template-motion";
import {filmPreview} from "@/lib/video/film-art";
import {filmGenres,filmRecipe,filmTemplates,filmStyleId,recipeDraft,redraftFilm,recipeText,templateDirection} from "@/lib/video/film-templates";
import {creatorTopics} from "@/lib/video/creator-films";
import { animationMessage } from "@/components/animation/messages";
import { Choice } from "@/components/animation/DirectorControls";
import AnimationPreview from "@/components/animation/AnimationPreview";
import Modal from "@/components/ui/Modal";
import FilmTile, { useFilmPreview } from "./FilmTile";
import "./film-gallery.css";

const icons = {history:BookOpen, explain:GraduationCap, product:ShoppingBag, story:Clapperboard, data:ChartColumn, motion:Orbit, class:GraduationCap, brand:Sparkles};
const genreOf = (item,zh) => filmGenres.find(([id]) => id === item.genre)?.[zh?1:2];
const filters = [["all","全部","All"],["creators","自媒体","Creators"],["featured","精选","Featured"],["open","开源改编","Open adaptations"],["recent","最近使用","Recent"],["saved","收藏","Saved"]];
const topics=shelf=>shelf==="creators"?creatorTopics:filmGenres;
const topicOf=(item,zh)=>creatorTopics.find(([id])=>item.topic===id)?.[zh?1:2] || genreOf(item,zh);
const pageSize=24;
function matchesFilm(item,shelf,genre,query) {
  if (shelf==="creators" && !item.topic) return false;
  if (genre!=="all" && genre!==(shelf==="creators"?item.topic:item.genre)) return false;
  const needle=query.trim().toLowerCase();
  if (!needle) return true;
  const text=[recipeText(item,true),recipeText(item,false),genreOf(item,true),genreOf(item,false),topicOf(item,true),topicOf(item,false),
    item.kind,item.style,item.adaptation?.name,item.adaptation?.repo,item.topic && "自媒体 creators",
    item.narration?.join(" "),item.narrationEn?.join(" ")];
  return text.join(" ").toLowerCase().includes(needle);
}
// CSS columns rebalance the whole gallery when another page is appended.
// Place cards in reading order and measure their natural height, including
// wrapped titles. ResizeObserver handles font loading and zoom independently.
function FilmGrid({rows,visible,children}) {
  const grid=useRef(null),end=useRef(null);
  const [limit,setLimit]=useState(pageSize);
  const shown=rows.slice(0,limit);
  const hasMore=shown.length<rows.length;
  const ids=shown.map(row=>row.id).join("|");
  useLayoutEffect(()=>{
    const node=grid.current;
    if (!node || typeof ResizeObserver==="undefined") return;
    const cards=Array.from(node.children);
    const step=6;
    const place=targets=>{
      const heights=targets.map(card=>card.offsetHeight);
      targets.forEach((card,i)=>{
        const span=`span ${Math.ceil((heights[i]+16)/step)}`;
        if (heights[i]>0 && card.style.gridRowEnd!==span) card.style.gridRowEnd=span;
      });
    };
    const observer=new ResizeObserver(entries=>place(entries.map(entry=>entry.target)));
    place(cards);
    node.style.gridAutoRows=step+"px";
    cards.forEach(card=>observer.observe(card));
    return ()=>observer.disconnect();
  },[ids]);
  useEffect(()=>{
    if (!visible || !hasMore || !end.current) return;
    // Recheck after each batch in case the grid still fits in a tall viewport.
    const observer=new IntersectionObserver(entries=>{
      if (!entries.some(entry=>entry.isIntersecting)) return;
      observer.disconnect();
      setLimit(limit+pageSize);
    },{rootMargin:"0px 0px 640px 0px"});
    observer.observe(end.current);
    return ()=>observer.disconnect();
  },[visible,hasMore,limit]);
  return <>
    <div className="film-grid" ref={grid}>{shown.map(children)}</div>
    {hasMore && <div className="film-feed-end" ref={end} aria-hidden="true"/>}
  </>;
}
const ratioOf = item => item.ratio.replace(":","/");
function FilmCollections({zh,shelf,filter,category,formatAs}) {
  return <div className="film-collections" role="group" aria-label={zh?"片单":"Collection"}>
    {filters.map(([id,cn,en])=><button type="button" key={id} aria-pressed={shelf===id} onClick={()=>{
      if ((id==="creators")!==(shelf==="creators")) category("all");
      if (id==="creators") formatAs("");
      filter(id);
    }}>{zh?cn:en}</button>)}
  </div>;
}
function readList(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(ids)) return ids.filter(id => filmTemplates.some(f => f.id === id));
  } catch { /* Private browsing: fall back to memory. */ }
  return [];
}
function useShelf(key) {
  const [owner,bind]=useState(key);
  const [ids,setIds] = useState(() => readList(key));
  if (owner!==key) {bind(key);setIds(readList(key));}
  return [ids, (id,remove=false) => {
    const rest = ids.filter(value => value !== id);
    const next = remove ? rest : [id,...rest];
    setIds(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session only. */ }
  }];
}

function FilmDetail({item, zh, busy, error, close, copy, redraft, style, saved, favorite, enabled,account,pending,login,inStudio}) {
  const t = (cn,en) => zh ? cn : en;
  const [retry,setRetry] = useState(0);
  const title = t(item.title,item.titleEn);
  const player=useRef(null),sidebar=useRef(null);
  const [draft,update]=useState(()=>pending || remixDefaults(item,zh));
  const [applied,preview]=useState(()=>pending || remixDefaults(item,zh));
  const [editing,edit]=useState(!!pending);
  const original=useFilmPreview(item,zh,false,false,retry);
  const modified=JSON.stringify(filmOptions(draft))!==JSON.stringify(filmOptions(applied));
  const ready=!!original?.film;
  const result=useMemo(()=>{
    if (!ready) return null;
    if (JSON.stringify(applied)===JSON.stringify(remixDefaults(item,zh))) return original.film;
    return filmPreview(item,zh,original.film.pictures,applied);
  },[ready,original,item,zh,applied]);
  const pauseSample=()=>sidebar.current?.querySelectorAll("audio").forEach(node=>node.pause());
  const beats=applied.shots?.map(s=>s.title) || t(item.beats,item.beatsEn);
  const story=result?.story;
  const canCopy=ready && !modified && !remixProblem(item,draft) && !busy && enabled;
  return <Modal label={title} className="film-dialog" onClose={close}>
    <button className="film-close" aria-label={t("关闭","Close")} disabled={busy} onClick={close}><X size={18}/></button>
    <div className="film-detail">
      {result?<AnimationPreview key={JSON.stringify(applied)} {...result} ref={player} onStart={pauseSample}/>:
        <div className="film-loading" role="status">{original?.error ? <button onClick={()=>setRetry(n=>n+1)}>{t("素材加载失败，重试","Media unavailable. Retry")}</button> : t("正在读取样片…","Loading film…")}</div>}
      <aside ref={sidebar}>
        <small>{topicOf(item,zh)}　·　{item.kind.toUpperCase()}　·　{applied.ratio}　·　{applied.duration}s</small>
        <h2>{applied.title}</h2><p>{applied.variant?variableDescription(applied.variant,zh):applied.chart?`${applied.chart.unit} · ${applied.chart.source}`:t(item.motif,item.motifEn)}</p>
        <button className="film-configure" type="button" aria-expanded={editing} onClick={()=>{pauseSample();edit(!editing);}}>{editing?t("查看分镜节奏","View sequence"):t("改成我的内容 · 先预览","Customize & preview")}</button>
        {editing?<FilmRemix {...{item,zh,account,busy,draft,update,player,modified}} login={()=>login(draft)} apply={()=>{
          pauseSample();preview(filmOptions(draft));
          if (window.matchMedia("(max-width:780px)").matches) sidebar.current.closest(".film-dialog").scrollTop=0;
        }}/>:<>
          <h3>{item.kind === "svg" ? t("循环设计","Loop design") : t("分镜节奏","Shot sequence")}</h3>
          <ol>{beats.map((line,i)=>{
            const start=result?.scenes[i]?.start;
            return <li key={i}>{item.kind==="html" ? <button className="film-jump" disabled={start==null} onClick={()=>player.current?.seek(start)}><time>{start==null?"…":start.toFixed(1)+"s"}</time>{line}</button>:line}</li>;
          })}</ol>
          {story && <details className="film-story">
            <summary>{t("内容编排","Story plan")} · {story.question}</summary>
            <p>{story.thread}</p>
            {result.scenes.map(scene=>{
              const proof=story.beats[scene.beat-1]?.proof;
              const at=scene.start+(templateFocus(scene)?.start || 0);
              return <div key={scene.index}>
                <button type="button" className="film-jump" onClick={()=>player.current?.seek(at)}>
                  <time>{at.toFixed(1)}s</time>
                  <span>{t("说到","On")} “{scene.focusPhrase}”</span>
                </button>
                <p>{proof}</p>
              </div>;
            })}
            <p><strong>{t("结尾","Payoff")}</strong> · {story.takeaway}</p>
          </details>}
          {result && applied.shots && !story && <p>{t("文稿已修改，原提纲已解除关联。复制会沿用手绘画面，换题可按新稿重新分镜。","The draft has changed and its original outline is detached. Remix keeps the artwork. Replan to match a new topic.")}</p>}
          {applied.shots && <details><summary>{t("可编辑旁白稿 · 未录制","Editable narration · not yet voiced")}</summary>
            {applied.shots.map((s,i)=><p key={i}>{s.narration}</p>)}
          </details>}
        </>}
        {item.kind==="html" && <>
          <button type="button" className="film-configure" disabled={busy || !enabled || !!remixProblem(item,draft)}
            onClick={()=>{pauseSample();redraft(filmOptions(draft));}}>{t("按文稿重新分镜","Replan from script")}</button>
          <p>{t("带入文稿、画面资料、编排思路和风格，按内容重新决定镜数和时长。确认生成后按用量计费。","Bring the script, visual references, story approach and style into a new plan. Shot count and timing follow the content. Billing starts after confirmation.")}</p>
        </>}
        <h3>{t("原样片公开提示词","Original public prompt")}</h3><p>{recipeText(item,zh)}</p>
        <p>{t("复制当前预览的画面与声音方案，不含人声，不消耗积分。","Copies the preview and sound settings without recorded speech or charges.")}</p>
        <p>{item.kind === "svg" ? t("可替换矢量图形与节奏。SVG 源文件无声。","Replace vector shapes and timing. SVG source is silent.") : t("可替换主题、文案、素材和配音。只用风格会保留当前讲稿。","Replace topic, copy, assets and speech. Style only keeps your draft.")}</p>
        <p>{item.author} · {item.license} {item.attribution}</p>
        {item.adaptation && <p>{t("开源改编","Open adaptation")} · <a href={item.adaptation.source} target="_blank" rel="noreferrer">{item.adaptation.name}</a> · <a href={item.adaptation.licensePath} target="_blank" rel="noreferrer">{item.adaptation.license}</a></p>}
        {item.icon && <a href="/video/fluent/LICENSE.txt" target="_blank" rel="noreferrer">Microsoft Fluent Emoji · MIT</a>}
        {!enabled && <p role="status">{t("此账号尚未开放该制作方式。","This mode is unavailable on your account.")}</p>}
        {error && <p role="alert">{error}</p>}
        {modified && <p role="status">{t("请先预览修改，再复制到新工程。","Preview your changes before copying.")}</p>}
        <footer><button disabled={!canCopy} onClick={()=>{pauseSample();if(account)copy(filmOptions(applied));else login(draft);}}>{busy ? t("正在复制…","Copying…") : inStudio?t("新建同款工程","New project"):t("做同款","Remix")}<ArrowUpRight size={15}/></button>
          <button disabled={busy || !enabled || !ready} onClick={()=>{pauseSample();style();}}>{t("只用风格","Style only")}</button>
          <button onClick={favorite} aria-pressed={saved} aria-label={t("收藏","Save")}><Bookmark size={16} fill={saved?"currentColor":"none"}/></button></footer>
      </aside>
    </div>
  </Modal>;
}
export default function FilmGallery({films,zh,account,modes,onDetail,selected,visible,hidden=false}) {
  const t = (cn,en) => zh ? cn : en;
  const auth=useAuth(), router=useNavigationRouter(), drafts=useVideoDrafts(), {mode,setMode}=useVideoMode();
  const [active,hover]=useState("");
  const [query,search]=useState(""),[genre,category]=useState("all"),[shelf,filter]=useState("all");
  const [kind,setKind]=useState(""),[ratio,setRatio]=useState(""),[length,setLength]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const filterKey=JSON.stringify([shelf,genre,kind,ratio,length,query.trim().toLowerCase()]);
  const section=useRef(null);
  useLayoutEffect(()=>{
    // The sticky filters can be used several screens down the previous list.
    if (section.current && section.current.getBoundingClientRect().top<0) {
      section.current.scrollIntoView({block:"start",behavior:"instant"});
    }
  },[filterKey]);
  const [saved,favorite]=useShelf(`film:saved:${account||"guest"}`);
  const [recent,remember]=useShelf(`film:recent:${account||"guest"}`);
  const item=films.find(row=>row.id===selected);
  const featured=films.filter(f=>f.featured);
  const starters=films.filter(f=>f.starter).filter((f,i,all)=>i===all.findIndex(other=>other.genre===f.genre)).slice(0,6);
  const candidates=shelf==="recent"?recent.map(id=>films.find(f=>f.id===id)).filter(Boolean):shelf==="featured"?featured:shelf==="open"?films.filter(f=>f.adaptation):films;
  const results=candidates.filter(row=> (shelf!=="saved"||saved.includes(row.id)) && matchesFilm(row,shelf,genre,query) && (!kind||kind===row.kind) && (!ratio||ratio===row.ratio) && (!length||(length==="short"?row.duration<=15:row.duration>15)));
  function card(row,key) {
    return { type:"button",onMouseEnter:()=>hover(key),onMouseLeave:()=>hover(""),onFocus:()=>hover(key),onBlur:()=>hover(""),
      onClick:()=>{setError("");hover("");onDetail(row.id);} };
  }
  function style() {
    // A style can travel across formats. Do not switch away from the user's existing script.
    const target = ["html","svg"].includes(mode) && modes.includes(mode) && drafts.draft(mode).prompt ? mode : item.kind;
    drafts.edit(target,recipeDraft(item,zh,true)); setMode(target); remember(item.id); onDetail(null);
    router.push(`/video?mode=${target}`);
  }
  const remix=useRemix({item,account,zh,drafts,auth,router,onDetail,remember,setMode,setError,setBusy});
  if (hidden) return null;
  return <>
    {starters.length>0 && <section className="lh-scenes" aria-labelledby="film-start">
      <header><div><p className="lh-kicker">{t("快速上手","Start here")}</p><h2 id="film-start">{t("从这些场景开始","Pick a starting point")}</h2></div>
        <button type="button" className="lh-more" onClick={()=>{search("");filter("all");category("all");setKind("");setRatio("");setLength("");document.getElementById("film-inspiration")?.scrollIntoView();}}>{t("浏览全部作品","Browse all works")}<ArrowUpRight size={14}/></button></header>
      <div className="lh-scene-row">{starters.map((row,i)=>{
        const Icon=icons[row.genre] || Sparkles,key=`start-${row.id}`;
        return <button key={key} {...card(row,key)} className="lh-scene" style={{"--i":i}}>
          <span className="lh-scene-art"><FilmTile item={row} zh={zh} portrait playing={!item && active===key}/><span className="lh-scene-go">{t("做同款","Remix")}<ArrowUpRight size={13}/></span></span>
          <span className="lh-scene-label"><Icon size={15}/>{topicOf(row,zh)}</span></button>;
      })}</div>
    </section>}
    <section id="film-inspiration" ref={section} className="cr-inspiration ig-section">
      <div className="cr-section-heading"><div><h2><Sparkles size={18}/>{t("灵感发现","Discover")}</h2><p>{t(`${films.length} 套视频模板 · 先看样片，再带着分镜和配乐开始创作。`,`${films.length} video templates · Preview a film and start with its scenes and score.`)}</p></div></div>
      <div className="cr-filter-bar"><div className="cr-categories">{[["all","全部场景","All topics"],...topics(shelf)].map(([id,cn,en])=><button key={id} className={genre===id?"active":""} aria-pressed={genre===id} onClick={()=>category(id)}>{t(cn,en)}</button>)}</div>
        <label className="cr-search"><Search size={15}/><input type="search" value={query} onChange={e=>search(e.target.value)} aria-label={t("搜索视频","Search films")} placeholder={t("搜索作品、旁白或提示词","Films, narration or prompts")}/></label></div>
      <div className="film-filters">
        <FilmCollections {...{zh,shelf,filter,category}} formatAs={setKind}/>
        {shelf!=="creators" && <Choice zh={zh} value={kind} onChange={e=>setKind(e.target.value)}><option value="">{t("全部方式","All formats")}</option><option value="html">HTML</option><option value="svg">SVG</option></Choice>}
        <Choice zh={zh} value={ratio} onChange={e=>setRatio(e.target.value)}><option value="">{t("画幅","Frame")}</option>{["16:9","9:16","1:1","4:3"].map(r=><option key={r}>{r}</option>)}</Choice>
        <Choice zh={zh} value={length} onChange={e=>setLength(e.target.value)}><option value="">{t("时长","Duration")}</option><option value="short">≤ 15s</option><option value="long">&gt; 15s</option></Choice>
      </div>
      <FilmGrid key={filterKey} rows={results} visible={visible && !item}>{row=><button key={row.id} {...card(row,row.id)} className="ig-card" aria-label={`${t(row.title,row.titleEn)} · ${row.duration}s`}>
        <span className="ig-cover" style={{aspectRatio:ratioOf(row)}}><FilmTile item={row} zh={zh} playing={!item && active===row.id}/><small>{row.kind.toUpperCase()} · {row.duration}s</small></span>
        <span>{t(row.title,row.titleEn)}</span></button>}</FilmGrid>
      {!results.length && <div className="cr-no-results">{t("没有匹配的视频。","No matching films.")}<button onClick={()=>{search("");filter("all");category("all");setKind("");setLength("");setRatio("");}}>{t("查看全部","Show all")}</button></div>}
    </section>
    {item && visible && <FilmDetail key={`${item.id}:${item.version}:${zh}`} {...{item,zh,busy,error,style,account}} {...remix} enabled={modes.includes(item.kind)} saved={saved.includes(item.id)} favorite={()=>favorite(item.id,saved.includes(item.id))} close={()=>{if(!busy)onDetail(null);}}/>}
  </>;
}

function useRemix({item,account,zh,drafts,auth,router,onDetail,remember,setMode,setError,setBusy,close,origin="home"}) {
  const {handoff}=useVideoMode();
  const operation=useRef(null),lock=useRef(false);
  const resume=item && drafts.draft(item.kind).filmRemix;
  const pending=resume && resume.id===item.id && resume.version===item.version && resume.zh===zh ? resume.draft:null;
  function login(value) {
    if (!remixProblem(item,value)) drafts.edit(item.kind,{filmRemix:{id:item.id,version:item.version,zh,draft:value}});
    handoff(origin,item.kind,item.id);auth.open();
  }
  async function copy(remix) {
    if (lock.current) return;
    if (!account) return login(remix);
    const body={template:item.id,version:item.version,zh,remix};
    const digest=JSON.stringify(body);
    if (operation.current?.digest!==digest) operation.current={digest,key:requestKey()};
    lock.current=true; setBusy(true); setError("");
    try {
      const {sessionId}=await api("/api/animation/agent?action=template",{method:"POST",key:operation.current.key,body});
      invalidateProjectLists(account);
      operation.current=null; drafts.edit(item.kind,{filmRemix:null});remember(item.id); setMode(item.kind); onDetail(null);
      router.push(`/animation/${sessionId}`);
    } catch (failure) { setError(animationMessage(failure.code||failure.message,zh)); }
    finally {lock.current=false;setBusy(false);}
  }
  function redraft(options) {
    const next=redraftFilm(item,zh,options);
    if (next.material.text.length>12000) return setError(zh?"请将文稿缩短到 12000 字符内。":"Shorten your script to 12,000 characters.");
    const old=drafts.draft("html");
    if ((old.prompt || old.material || old.direction || old.style) && !window.confirm(zh?
      "将替换创作页现有的文稿、参考资料、画幅、时长和风格。继续吗？":
      "Replace the current video brief, source notes, frame, duration and style?")) return;
    drafts.edit("html",next);
    remember(item.id);
    setMode("html");
    onDetail(null);
    close?.();
    if (origin==="home") router.push("/video?mode=html");
  }
  return {pending,login,copy,redraft};
}

// The shelf loads only when opened. No project data is sent to the public
// catalog. A complete remix creates a separate project, never overwrites one.
export function StudioTemplates({account,zh,kind,close,applyStyle,styles,revision=false,guest=false,initial=null,modes=["html","svg"]}) {
  const t=(cn,en)=>zh?cn:en;
  const drafts=useVideoDrafts(),auth=useAuth(),router=useNavigationRouter(),{setMode}=useVideoMode();
  const [films,show]=useState(null),[attempt,retry]=useState(0),[selected,onDetail]=useState(initial);
  const [saved,favorite]=useShelf(`film:saved:${account||"guest"}`),[recent,remember]=useShelf(`film:recent:${account||"guest"}`);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[active,hover]=useState(null),[query,search]=useState("");
  const [shelf,filter]=useState("all"),[genre,category]=useState("all"),[format,formatAs]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    api("/api/animation/templates",{signal:controller.signal}).then(({items})=>{
      if (!controller.signal.aborted) show(items.flatMap(row=>{
        const recipe=filmRecipe(row.id,row.version);
        return recipe?[{...recipe,...row}]:[];
      }));
    }).catch(()=>{if(!controller.signal.aborted)show(false);});
    return ()=>controller.abort();
  },[attempt]);
  const item=films && films.find(f=>f.id===selected);
  const remix=useRemix({origin:"studio",close,item,account,zh,drafts,auth,router,onDetail,remember,setMode,setError,setBusy});
  const [browseStyles,setBrowseStyles]=useState(false);
  const title=t("模板与风格","Templates & styles");
  if (item) return <FilmDetail {...{item,zh,busy,error,account}} {...remix} inStudio enabled={(guest || !!account) && modes.includes(item.kind)} saved={saved.includes(item.id)}
    favorite={()=>favorite(item.id,saved.includes(item.id))} close={()=>{if(!busy)onDetail(null);}}
    style={()=>{remember(item.id);applyStyle(templateDirection(item),styles && !styles.some(s=>s.id===item.style)?"":filmStyleId(item));}}/>;
  const rows=(films || []).filter(f=>matchesFilm(f,shelf,genre,query) && (!format || f.kind===format) &&
    (shelf==="all" || shelf==="creators" || shelf==="recent" && recent.includes(f.id) || shelf==="saved" && saved.includes(f.id) || shelf==="featured" && f.featured || shelf==="open" && f.adaptation))
    .sort((a,b)=>shelf==="recent"?recent.indexOf(a.id)-recent.indexOf(b.id):Number(b.kind===kind)-Number(a.kind===kind));
  return <Modal className="film-dialog film-shelf" label={title} onClose={close}>
    <button type="button" className="film-close" aria-label={t("关闭","Close")} onClick={close}><X size={18}/></button>
    <h2>{title}{!browseStyles && !!films?.length && <small className="film-count">{rows.length} / {films.length}</small>}</h2>
    {kind==="html" && <div className="lt-shelf-switch">
      <button type="button" aria-pressed={!browseStyles} onClick={()=>setBrowseStyles(false)}>{t("成片案例","Remix films")}</button>
      <button type="button" aria-pressed={browseStyles} onClick={()=>setBrowseStyles(true)}>{t("风格模板","Style templates")}</button>
    </div>}
    {browseStyles && kind==="html"?<AnimationStyles gallery revision={revision} allowGroup={!revision} styles={styles} zh={zh} value={null}
      onChange={id=>{const pick=styles?.find(item=>item.id===id);applyStyle(pick?styleBrief(pick):"",id);}}/>:<>
    <p>{t("做同款会创建独立工程。只用风格不会替换讲稿、画幅或声音。","Remix creates a separate project. Style only keeps your script, frame and sound.")}</p>
    <input type="search" aria-label={title} value={query} onChange={e=>search(e.target.value)} placeholder={t("搜索主题、旁白或制作方式","Search topics, narration or formats")}/>
    <div className="film-shelf-filters">
      <FilmCollections {...{zh,shelf,filter,category,formatAs}}/>
      {shelf==="creators"?<div className="film-topics" role="group" aria-label={t("题材","Genre")}>
        {[["all","全部场景","All topics"],...creatorTopics].map(([id,cn,en])=><button key={id} type="button" aria-pressed={genre===id} onClick={()=>category(id)}>{t(cn,en)}</button>)}
      </div>:<>
        <Choice zh={zh} aria-label={t("题材","Genre")} value={genre} onChange={e=>category(e.target.value)}><option value="all">{t("全部场景","All topics")}</option>{filmGenres.map(([id,cn,en])=><option value={id} key={id}>{t(cn,en)}</option>)}</Choice>
        <Choice zh={zh} aria-label={t("方式","Format")} value={format} onChange={e=>formatAs(e.target.value)}><option value="">{t("全部方式","All formats")}</option><option value="html">HTML</option><option value="svg">SVG</option></Choice>
      </>}
    </div>
    {selected && films && !item && <p role="alert">{t("之前选择的模板已撤下，请选择替代作品。","The previous template was removed. Choose another film.")}</p>}
    {films===null?<p role="status">{t("正在加载…","Loading…")}</p>:!films?.length?<p>{films===false?t("模板加载失败。","Could not load templates."):t("暂无上架模板。","No published templates.")} <button type="button" onClick={()=>retry(n=>n+1)}>{t("重试","Retry")}</button></p>:!rows.length?<p>{t("没有匹配的模板。","No matching templates.")}</p>:null}
    <div className="film-shelf-grid">{rows.map(f=><button type="button" key={f.id} onFocus={()=>hover(f.id)} onBlur={()=>hover(null)} onMouseEnter={()=>hover(f.id)} onMouseLeave={()=>hover(null)} onClick={()=>{hover(null);setError("");onDetail(f.id);}}>
      <span style={{aspectRatio:ratioOf(f)}}><FilmTile item={f} zh={zh} playing={f.id===active}/></span>
      <b>{t(f.title,f.titleEn)}</b><small>{f.kind.toUpperCase()} · {f.ratio} · {f.duration}s</small>
    </button>)}</div>
    </>}
  </Modal>;
}
