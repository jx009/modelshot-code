"use client";

import {ChevronDown, ChevronLeft, ChevronRight, Crosshair, FolderOpen, Search, Trash2, Upload, X} from "lucide-react";
import ShelfAudio from "./ShelfAudio";
import {imageUses,replaceImages} from "@/lib/video/image-references";
import {api} from "@/lib/client-api";
import {useState} from "react";
import {Choice,useDecision} from "./DirectorControls";

const pageSize=6;
function revealError(node) {
  node?.scrollIntoView({block:"nearest"});
}

// Keep references scoped to the current user's catalog or current project.
// An asset may appear in more than one shot. Replacing one use never edits the source.
export default function MediaShelf({picture,upload,locate,setScenes,zh,scenes,original,images,sounds,patch,current,locked,speechAsset,musicAsset,audioUse,locks=[],more,loadMore,disabled,onRemoved,protectedIds}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,decision]=useDecision(zh);
  const [query,search]=useState(""),[group,filter]=useState("all"),[scope,limit]=useState("");
  const [removing,remove]=useState(false),[error,fail]=useState("");
  const [replacement,choose]=useState(null);
  const [page,setPage]=useState(0);
  const [durations,measured]=useState({});
  const records=new Map();
  function collect(asset,audio,usage) {
    if (!asset.id) return;
    const item=records.get(asset.id) || {...asset,audio,uses:[]};
    if (usage) item.uses.push(usage);
    records.set(asset.id,item);
  }
  images.forEach(asset=>collect(asset,false));sounds.forEach(asset=>collect(asset,true));
  for (const use of imageUses(scenes,original)) {
    const layer=use.layerId?scenes[use.index].layers.findIndex(l=>l.id===use.layerId):-1;
    const track=layer>=0?t(`图层 ${layer+1}`,`Layer ${layer+1}`):use.panel!=null?t(`片段 ${use.panel+1}`,`Segment ${use.panel+1}`):t("配图","Image");
    collect({id:use.imageId},false,{...use,track,start:scenes[use.index].layers?.[layer]?.start});
  }
  scenes.forEach((s,i)=>{
    const takes=original[i].voiceId===s.voiceId && original[i].takes;
    for (const take of takes?.length?takes:[{asset:s.voiceId,start:0}]) collect({id:take.asset},true,{index:i,start:(s.voiceOffset || 0)+take.start,lane:"voice",track:t("人声","Speech")});
    for (const cue of s.fx || []) collect({id:cue.asset},true,{index:i,start:cue.start,lane:"effects",track:t("音效","Effect")});
  });
  collect({id:musicAsset},true,{track:t("全片音乐","Music bed")});
  collect({id:speechAsset},true,{track:t("整轨旁白","Full narration")});
  const catalog=[...records.values()].map((row,index)=>{
    const title=row.name || row.title || `${row.audio?t("音频","Audio"):t("图片","Image")} ${index+1}`;
    const type=["upload","original"].includes(row.kind)?"upload":row.kind==="stock"?"stock":row.kind?"generated":"project";
    return {...row,duration:row.duration || durations[row.id],title,type};
  });
  const source=catalog.find(r=>!r.audio && r.id===replacement?.id);
  const choices=catalog.filter(r=>!r.audio && r.id!==source?.id);
  const selected=source?.uses.filter((u,i)=>!u.locked && replacement.selected.includes(i)) || [];
  const rows=catalog.filter(row=>{
    const used=row.uses.some(u=>u.index===Number(scope));
    return (scope==="" || used) && (group==="all" || group===row.type || group==="project" && row.uses.length || group==="audio" && row.audio)
      && `${row.title} ${row.kind||""} ${row.uses.map(u=>u.track).join(" ")}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const pages=Math.ceil(rows.length/pageSize);
  const currentPage=Math.min(page,Math.max(0,pages-1));
  const visible=rows.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const shot=scenes[current];
  const artwork=shot.panels?.some(p=>p.imageId) || shot.imageId;
  const activeImage=picture!=null?shot.panels[picture].imageId:shot.panels?.some(p=>p.imageId!==shot.imageId)?null:shot.imageId;
  function resetFilters() {
    search("");filter("all");limit("");setPage(0);
  }
  async function replace() {
    const to=choices.find(r=>r.id===replacement.to);
    if (!to || !selected.length || disabled) return;
    const scope=selected.map(u=>`${u.index+1} · ${u.track}`).join(' / ');
    if (!await ask(t(`将「${source.title}」换为「${to.title}」？共 ${selected.length} 处：${scope}。不改其他引用、构图和声音，可撤销。`,`Replace “${source.title}” with “${to.title}” at ${selected.length} locations: ${scope}? Other uses, framing and audio are preserved. You can undo this.`))) return;
    setScenes(rows=>replaceImages(rows,original,selected,source.id,to.id));
    choose(null);fail("");
  }
  async function assign(item,lane) {
    if (disabled || !item.duration || locks.includes(lane)) return;
    const question=lane==="music"?t("替换全片配乐，保留旁白和音效？","Replace music and keep narration and effects?"):
      lane==="voice"?t("将整轨旁白替换为这段录音？逐镜人声将从本次混剪中移除，原版保留。","Use as full narration? Per-shot voices will be removed from this mix only."):
      t(`将音效放在第 ${current+1} 镜的播放头？超出镜尾的音效将被裁短。`,`Place an effect at the playhead in shot ${current+1}? Trim to the end of this shot.`);
    if (await ask(question)) audioUse(item,lane);
  }
  async function applyAsset(item) {
    if (disabled || (item.audio ? speechAsset || locks.includes("voice") || locked : locked)) return;
    const replacing=item.audio?shot.voiceId && shot.voiceId!==item.id:artwork && activeImage!==item.id;
    if (replacing && !await ask(!item.audio && picture!=null
      ? t(`只替换第 ${current+1} 镜的画面 ${picture+1}？保留其他画面和配音。`,`Replace only picture ${picture+1} in shot ${current+1} and keep the audio?`)
      : t(`只替换第 ${current+1} 镜的${item.audio?"旁白":"配图"}，不改变其他引用。`,`Replace ${item.audio?"speech":"artwork"} in shot ${current+1} only?`))) return;
    patch(item.audio ? {voiceId:item.id,voiceOffset:0}:{imageId:item.id});
  }
  async function removeUpload(item) {
    if (removing || disabled) return;
    fail("");
    const uses=item.uses.map(u=>u.index==null?u.track:`${u.track} · ${u.index+1}`).join(", ");
    if (uses || item.references || protectedIds?.has(item.id)) {
      fail(uses?t(`使用位置：${uses}。请先替换或移除引用。`,`Used by: ${uses}. Replace or remove references first.`):
        t("素材仍关联历史版本、撤销记录、素材库或其他工程，暂不能删除。","Used by version history, undo, your library or another project. Cannot delete."));return;
    }
    if (!await ask(t(`从账号删除上传素材「${item.title}」？此操作无法在时间轴撤销。`,`Delete upload “${item.title}” from your account? Timeline undo cannot restore it.`))) return;
    remove(true);
    try {
      await api(`/api/assets/${encodeURIComponent(item.id)}`,{method:"DELETE",timeoutMs:15000});
      onRemoved(item.id);
    } catch(e) { fail(e.code==="ASSET_IN_USE"?t("另有工程、草稿或素材库在用，未删除。","Referenced by a project, draft or library. Not deleted."):t("删除未确认，请刷新素材库。","Deletion not confirmed. Refresh the shelf.")); }
    finally {remove(false);}
  }
  return <details open className="an-media-shelf" onToggle={e=>{if (!e.currentTarget.open) e.currentTarget.querySelectorAll("audio").forEach(a=>a.pause());}}>
    <summary data-lane="references" className="vt-fold"><FolderOpen size={16}/><span>{t("素材库","Assets")}</span><small>{rows.length} / {records.size}</small><ChevronDown size={15}/></summary>
    {decision}
    {error && <p role="alert" ref={revealError}>{error}</p>}
    <div className="vt-artwork-tools">
      <label className="an-file"><Upload size={15}/>{picture!=null?t(`替换画面 ${picture+1}`,`Replace picture ${picture+1}`):t("上传配图","Upload image")}
        <input className="sr-only" type="file" accept="image/jpeg,image/webp,image/png" aria-label={picture!=null?t(`替换画面 ${picture+1}`,`Replace picture ${picture+1}`):t("上传配图","Upload image")} disabled={disabled || locked}
          onChange={event=>{
            const file=event.target.files?.[0];event.target.value="";
            if (!file || disabled || locked) return;
            resetFilters();void upload(file);
          }}/>
      </label>
      {artwork && picture==null && <button type="button" className="vt-link" disabled={disabled || locked} onClick={()=>patch({imageId:null})}>
        <X size={14}/>{t("移除本镜配图","Clear artwork")}
      </button>}
    </div>
    <div className="vt-filters">
      <Choice zh={zh} aria-label={t("来源","Source")} value={group} onChange={e=>{filter(e.target.value);setPage(0);}}>
        {[["all","全部","All"],["project","使用中","In use"],["upload","我的上传","Uploads"],["generated","AI 生成","Generated"],["stock","网络素材","Stock"],["audio","音频","Audio"]].map(([id,cn,en])=><option value={id} key={id}>{t(cn,en)}</option>)}
      </Choice>
      <Choice zh={zh} aria-label={t("镜头筛选","Filter by shot")} value={scope} onChange={e=>{limit(e.target.value);setPage(0);}}>
        <option value="">{t("全部镜头","All shots")}</option>{scenes.map((_,i)=><option key={i} value={i}>{t(`第 ${i+1} 镜`,`Shot ${i+1}`)}</option>)}
      </Choice>
    </div>
    <div className="vt-search vt-find"><div><Search size={15}/><input type="search" aria-label={t("搜索素材","Search media")} placeholder={t("搜索名称或用途","Search by name or use")} value={query} onChange={e=>{search(e.target.value);setPage(0);}}/></div></div>
    {(pages>1 || query || group!=="all" || scope!=="") && <div className="vt-shelf-nav">
      {(query || group!=="all" || scope!=="") && <button className="vt-link" type="button" onClick={resetFilters}>{t("清空筛选","Clear filters")}</button>}
      {pages>1 && <div role="group" aria-label={t("素材翻页","Asset pages")}>
        <button type="button" className="vt-link" disabled={!currentPage} onClick={()=>setPage(currentPage-1)} aria-label={t("上一页","Previous page")}><ChevronLeft size={16}/></button>
        <span aria-live="polite">{currentPage+1} / {pages}</span>
        <button type="button" className="vt-link" disabled={currentPage+1===pages} onClick={()=>setPage(currentPage+1)} aria-label={t("下一页","Next page")}><ChevronRight size={16}/></button>
      </div>}
    </div>}
    {source && <fieldset className="an-image-replace" disabled={disabled}>
      <legend>{t("替换引用","Replace uses")} · {source.title}</legend>
      <Choice zh={zh} aria-label={t("新图片","Replacement image")} value={replacement.to} onChange={e=>choose({...replacement,to:e.target.value})}>
        <option value="">{t("选择新图片","Choose another image")}</option>
        {choices.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
      </Choice>
      {replacement.to && <div className="an-replace-pair">{[source.id,replacement.to].map((id,i)=><span key={id} role="img" aria-label={i?t("替换后","After"):t("替换前","Before")} style={{backgroundImage:`url(/api/assets/${encodeURIComponent(id)}?preview=320)`}}/>)}</div>}
      <div className="an-shot-tools">{[true,false].map(all=><button type="button" key={String(all)} onClick={()=>choose({...replacement,selected:source.uses.flatMap((u,i)=>!u.locked && (all || u.index===current)?[i]:[])})}>{all?t("全部可编辑位置","All editable uses"):t("仅本镜","Current shot")}</button>)}</div>
      <div className="an-replace-uses">{source.uses.map((u,i)=><label key={i}>
        <input type="checkbox" disabled={u.locked} checked={!u.locked && replacement.selected.includes(i)} onChange={e=>choose({...replacement,selected:e.target.checked?[...replacement.selected,i]:replacement.selected.filter(n=>n!==i)})}/>
        {u.index+1} · {u.track} {u.locked?t("已锁定","Locked"):""}
      </label>)}</div>
      <div className="an-shot-tools"><button type="button" onClick={()=>choose(null)}>{t("取消","Cancel")}</button><button type="button" disabled={!selected.length || !replacement.to} onClick={replace}>{t(`替换 ${selected.length} 处`,`Replace ${selected.length} uses`)}</button></div>
    </fieldset>}
    <div className="an-shelf-rows">
      {visible.map(item=><article key={item.id} data-audio={item.audio} data-used={item.uses.some(use=>use.index===current)}>
        {!item.audio && <span role="img" aria-label={item.title} style={{backgroundImage:`url(/api/assets/${encodeURIComponent(item.id)}?preview=320)`}}/>}
        <div className="vt-section-title"><strong title={item.title}>{item.title}</strong>
          {onRemoved && item.kind==="upload" && <button className="vt-remove" title={t("检查并删除","Review deletion")} aria-label={`${t("检查并删除","Review deletion")} · ${item.title}`} disabled={disabled || removing} type="button" onClick={()=>removeUpload(item)}><Trash2 size={14}/></button>}
        </div>
        <small>{item.type==="upload"?t("上传","Upload"):item.type==="stock"?"Pexels":item.type==="generated"?t("生成","Generated"):t("工程引用","Project")} · {item.audio?"MP3":item.width?`${item.width} × ${item.height}`:t("图片","Image")}</small>
        {item.audio && <ShelfAudio item={item} zh={zh} onDuration={n=>measured(old=>({...old,[item.id]:n}))}/>}
        <div className="vt-actions">
          <button type="button" className="vt-accent" disabled={disabled || locked || (item.audio?!!speechAsset || locks.includes("voice"):activeImage===item.id)} onClick={()=>applyAsset(item)}>
            {item.audio?t("用作本镜旁白","Use as voice"):activeImage===item.id?t("本镜配图","Current artwork"):t("用作本镜配图","Use as artwork")}
          </button>
          {item.audio && audioUse && (item.duration>0?<>
            <button type="button" disabled={disabled || locks.includes("music")} onClick={()=>assign(item,"music")}>{t("用作配乐","Use as music")}</button>
            <button type="button" disabled={disabled || locks.includes("effects") || locked} onClick={()=>assign(item,"effects")}>{t("用作音效","Use as effect")}</button>
            <button type="button" disabled={disabled || locks.includes("voice") || original.some(s=>s.locked)} onClick={()=>assign(item,"voice")}>{t("用作整轨旁白","Full narration")}</button>
          </>:<small>{t("播放后可读取旧素材时长。","Play to load legacy audio duration.")}</small>)}
        </div>
        {!!item.uses.length && <details className="vt-uses">
          <summary className="vt-fold"><Crosshair size={14}/><span>{t(`使用位置 · ${item.uses.length}`,`Uses · ${item.uses.length}`)}</span><ChevronDown size={14}/></summary>
          <div>{item.uses.map((u,j)=>u.index==null?<small key={j}>{u.track}</small>:<button type="button" key={j} disabled={disabled} onClick={()=>locate(u)}>{t(`第 ${u.index+1} 镜`,`Shot ${u.index+1}`)} · {u.track}{item.audio?` · ${u.start.toFixed(2)}s`:""}</button>)}</div>
          {!item.audio && item.uses.some(u=>!u.locked) && <button className="vt-link" type="button" disabled={disabled} onClick={e=>{
            choose({id:item.id,to:"",selected:item.uses.flatMap((u,i)=>!u.locked && u.index===current?[i]:[])});
            e.currentTarget.closest(".an-media-shelf").scrollIntoView({block:"start"});
          }}>{t("选择替换位置","Replace uses")}</button>}
        </details>}
      </article>)}
      {!rows.length && <p className="vs-empty" role="status">{!records.size?t("尚未添加素材。可在上方上传图片，或在音色与配乐中添加录音。","Upload an image above or add audio in Voice or Music."):t("没有匹配的素材","No matching assets")}
      </p>}
      {more && <button type="button" className="vt-link" disabled={disabled} onClick={loadMore}>{t("载入更多素材","Load more assets")}</button>}
    </div>
  </details>;
}
