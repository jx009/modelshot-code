"use client";

import Image from "next/image";
import {Link} from "@/i18n/navigation";
import {Metric} from "@/components/admin/AdminUI";
import {useEffect,useRef,useState} from "react";
import {api,requestKey} from "@/lib/client-api";
import {filmTemplates,recipeText,posterUrl} from "@/lib/video/film-templates";
import {filmPictures} from "@/lib/video/animation-media";
import {filmPreview} from "@/lib/video/film-art";
import AnimationPreview from "@/components/animation/AnimationPreview";
import {Choice} from "@/components/animation/DirectorControls";

const input="block w-full text-sm rounded-lg border border-divider p-2 bg-bg-page mt-1 text-primary-text";
function useFilmPreview(item,zh) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const save = value => { if (!controller.signal.aborted) setResult({item,zh,...value}); };
    (item.builtin ? Promise.resolve({}) : filmPictures(item.id, controller.signal))
      .then(images => save({film:filmPreview(item, zh, images)}))
      .catch(() => save({error:true}));
    return () => controller.abort();
  }, [item, zh]);
  return result?.item === item && result.zh === zh ? result : null;
}

function Listing({row,canManage,commit}) {
  const {posters,...fields}=row;
  const [draft,set]=useState(fields),[reason,explain]=useState(""),[error,fail]=useState(""),[busy,saving]=useState(false);
  const [zh,language]=useState(true);
  const item=filmTemplates.find(t=>t.id===row.id);
  const preview=useFilmPreview(item,zh);
  const player=useRef(null);
  const [time,seek]=useState(posters?.time ?? 0),[seen,mark]=useState({});
  const hasPosters=!!(posterUrl(row,true,true) && posterUrl(row,false,true) && Number.isFinite(posters?.time));

  async function capture() {
    if (busy || row.published || !reason.trim() || JSON.stringify(fields)!==JSON.stringify(draft)) return;
    saving(true);fail("");player.current?.pause();
    try {
      await api("/api/admin/film-templates",{method:"POST",timeoutMs:115000,key:requestKey(),body:{id:row.id,version:row.version,updatedAt:row.updatedAt,reason,time}});
      commit();
    } catch(err) {fail(err.status===409?"条目已更新，请刷新。":"封面未完成。请检查渲染节点和存储后重试，未自动上架。");}
    finally {saving(false);}
  }
  const update=(key,value)=>set(old=>({...old,[key]:value}));
  async function submit(e) {
    e.preventDefault();saving(true);fail("");
    try {
      await api("/api/admin/film-templates",{method:"PATCH",key:requestKey(),body:{...draft,reason}});
      commit();
    } catch(err) {fail(err.code==="FILM_POSTERS_REQUIRED"?"双语封面缺失或已损坏。请先下架，重新截帧并审核。":err.status===409?"该条目已由他人更新，请刷新。":"未保存。请核对工程、素材路径、许可与审核记录。");}
    finally {saving(false);}
  }
  return <div className="grid gap-5 xl:grid-cols-2">
    <section className="ac-panel space-y-3">
      <div className="flex items-center justify-between"><b>{item.title} · {item.kind.toUpperCase()} · V{row.version}</b><button className="text-sm text-primary" onClick={()=>language(!zh)}>{zh?"English":"中文"}</button></div>
      <div className="h-[58dvh] flex overflow-hidden rounded-xl border border-divider">{preview?.film?<AnimationPreview ref={player} key={String(zh)} {...preview.film}/>:<span>{preview?.error?"素材不可用，请勿上架":"正在加载样片…"}</span>}</div>
      <p className="text-sm">{recipeText(item,zh)}</p>
      {item.adaptation && <p className="text-xs">开源改编 · <a className="text-primary" href={item.adaptation.source} target="_blank" rel="noreferrer">{item.adaptation.repo} / {item.adaptation.name}</a> · <a className="text-primary" href={item.adaptation.licensePath} target="_blank" rel="noreferrer">{item.adaptation.license}</a></p>}
      <small>审核完整播放、首尾帧、动态构图、乐谱和可编辑配置。中英文均需检查；录制或精修案例不得标注为用户直接生成。</small>
    </section>
    <form className="ac-panel" onSubmit={submit}><fieldset className="space-y-3 text-xs text-secondary-text" disabled={!canManage || busy}>
      {[["source","来源及版本"],["author","作者 / 制作团队"],["license","许可证及版本（含站内底图的权利依据）"],["attribution","署名要求"]].map(([k,label])=><label key={k} className="block">{label}<input className={input} value={draft[k]} onChange={e=>update(k,e.target.value)}/></label>)}
      <label className="block">显示顺序（从小到大）<input type="number" className={input} min={1} max={5000} value={draft.position} onChange={e=>update("position",Number(e.target.value))}/></label>
      <label className="block"><input type="checkbox" checked={draft.published} onChange={e=>update("published",e.target.checked)}/> 在旧版接口上架</label>
      <label className="block"><input type="checkbox" checked={draft.approved} onChange={e=>update("approved",e.target.checked)}/> 已审核实际样片、源文件、商用、修改和再分发授权，已满足署名要求</label>
      <div className="space-y-2 rounded-xl border border-divider p-3">
        <b>真实工程封面 · {hasPosters?`已截取 ${posters.time.toFixed(2)} 秒`:"尚未生成"}</b>
        <p>修改过的表单请先保存为未上架。可暂停预览后取播放头位置，再填写原因生成两种语言的封面。只在独立渲染节点串行截帧，不调用模型；重新截取后需重新审核。</p>
        {hasPosters && <div className="grid grid-cols-2 gap-2">{[true,false].map(cn=><figure key={String(cn)}>
          <Image unoptimized width={320} height={200} className="w-full h-28 object-contain rounded-lg bg-bg-canvas" src={posterUrl(row,cn,true)} alt={cn?"中文封面":"英文封面"}
            onLoad={()=>mark(old=>({...old,[cn]:true}))} onError={()=>mark(old=>({...old,[cn]:false}))}/>
          <figcaption>{cn?"中文":"英文"} {seen[cn]===false?"加载失败，请重试":""}</figcaption>
        </figure>)}</div>}
        {!row.published && <div className="flex flex-wrap gap-2 items-center">
          <button type="button" className="text-primary" disabled={!preview?.film} onClick={()=>{
            player.current?.pause();seek(Math.max(0,Math.min(item.duration-.05,Math.round((player.current?.time() || 0)*100)/100)));
          }}>使用播放头时间</button>
          <input type="number" aria-label="封面时间（秒）" className="w-20 rounded border border-divider p-1" value={time} min={0} max={item.duration-.01} step={.01} onChange={e=>{seek(Number(e.target.value));player.current?.seek(Number(e.target.value));}}/> 秒
          <button type="button" className="text-primary disabled:opacity-40" disabled={busy || JSON.stringify(fields)!==JSON.stringify(draft) || reason.trim().length<3 || time<0 || time>=item.duration} onClick={capture}>{busy?"处理中…":"生成双语封面"}</button>
        </div>}
      </div>
      <label className="block">操作原因<input required minLength={3} maxLength={500} className={input} value={reason} onChange={e=>explain(e.target.value)}/></label>
      <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-primary-btn-text disabled:opacity-50" disabled={busy || draft.published && !(draft.approved && draft.license.trim() && preview?.film && hasPosters && seen.true && seen.false)}>{draft.published?"保存并发布":"保存为未上架"}</button>
      {error && <p role="alert">{error}</p>}
    </fieldset></form>
  </div>;
}
function BatchPosters({items,busy,setBusy,refresh}) {
  const [reason,explain]=useState(""),[progress,show]=useState("");
  const stop=useRef(false);
  const remaining=items.filter(item=>!item.published && !item.approved && !(item.posters?.zh && item.posters?.en));
  useEffect(()=>()=>{stop.current=true;},[]);
  async function capture() {
    if (busy || !remaining.length || reason.trim().length<3) return;
    setBusy(true);stop.current=false;
    const failures=[];
    let completed=0;
    try {
      for (const row of remaining) {
        if (stop.current) break;
        const film=filmTemplates.find(f=>f.id===row.id);
        show(`正在生成 ${completed+failures.length+1}/${remaining.length} · ${film.title}`);
        try {
          await api("/api/admin/film-templates",{method:"POST",key:requestKey(),timeoutMs:115000,
            body:{id:row.id,version:row.version,updatedAt:row.updatedAt,time:0,reason}});
          completed++;
        } catch(error) {
          failures.push(film.title);
          if ([401,403,429,503].includes(error.status) || !error.status) break;
        }
      }
    } finally {
      show(`已生成 ${completed} 套 · 待处理 ${remaining.length-completed} 套${failures.length?` · 失败：${failures.join("、")}`:""}`);
      setBusy(false);refresh();
    }
  }
  return <details className="space-y-3 rounded-xl border border-divider p-4 text-sm">
    <summary>批量准备双语首帧 · {remaining.length} 套待生成</summary>
    <p>保存为未上架或生成封面会撤下对应的旧版基础案例，审核通过后可发布运营版。批量生成仅处理已接管、尚未审核且没有双语封面的条目。逐个调用独立渲染服务，不会调用 AI、确认授权或自动上架。请先保存下方已修改的表单，批量操作后将重新载入数据。</p>
    <input className={input} aria-label="批量截帧原因" maxLength={500} disabled={busy} value={reason} onChange={e=>explain(e.target.value)} placeholder="批量截帧原因"/>
    <button type="button" className="text-primary disabled:opacity-40" disabled={!busy && (!remaining.length || reason.trim().length<3)} onClick={()=>busy?stop.current=true:capture()}>{busy?"当前模板完成后停止":"串行生成双语首帧"}</button>
    <p role="status">{progress}</p>
  </details>;
}
export default function FilmTemplates() {
  const [batch,setBatch]=useState(false);
  const [data,setData]=useState(null),[index,select]=useState(0),[revision,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    api("/api/admin/film-templates",{signal:controller.signal}).then(next=>{if(!controller.signal.aborted)setData(next);}).catch(()=>{if(!controller.signal.aborted)setData(false);});
    return ()=>controller.abort();
  },[revision]);
  if (!data) return data===false?<button onClick={()=>reload(i=>i+1)}>模板读取失败，重试</button>:<p>加载模板…</p>;
  const items=filmTemplates.map(f=>data.items.find(row=>row.id===f.id)).filter(Boolean);
  const builtin=new Set(data.builtin || []);
  const published=items.filter(row=>row.published && row.approved);
  return <div className="ac-page ac-settings">
    <div className="ac-head"><div><h1>旧版视频案例</h1>
    <p>这里仅管理旧版案例，下架后仍可打开历史项目。首页和工作台模板在动画模型的「风格库与网络素材」中管理。</p></div>
      <Link className="ac-btn" href="/admin/providers?category=animation">管理动画模型</Link>
    </div>
    <div className="ac-stats">
      <Metric label="基础版" value={builtin.size} />
      <Metric label="运营版" value={items.length} />
      <Metric label="运营版已上架" value={published.length} />
      <Metric label="已上架双语封面" value={published.filter(r=>r.posters?.zh && r.posters?.en).length} />
    </div>
    {data.canManage && <BatchPosters items={items.filter(row=>!builtin.has(row.id))} busy={batch} setBusy={setBatch} refresh={()=>reload(i=>i+1)}/>}
    {!items.length ? <div className="ac-empty">暂无旧版案例</div> : <Choice disabled={batch} value={index} aria-label="模板" onChange={e=>select(Number(e.target.value))}>{items.map((row,i)=><option key={row.id} value={i}>{builtin.has(row.id)?"随版基础模板":row.published?"已上架":"待审核"} · {filmTemplates.find(t=>t.id===row.id).title}</option>)}</Choice>}
    {builtin.has(items[index]?.id) && <p className="text-sm text-primary">当前公开的是纯矢量基础版。下方预览为运营版。保存未上架草稿或截取封面后，基础版将停止公开和复制。</p>}
    {items[index] && <Listing key={`${items[index].id}-${items[index].updatedAt}`} row={items[index]} canManage={data.canManage && !batch} commit={()=>reload(i=>i+1)}/>}
  </div>;
}
