"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, FilePlus2, RefreshCw } from "lucide-react";
import { api, requestKey } from "@/lib/client-api";
import { builtinGuides, guideTools } from "@/lib/seo/guides";
import { parseSearchTable } from "@/lib/seo/search-csv";
import s from "./seo.module.css";

const tabs=[["report","搜索表现"],["guides","教程管理"],["films","作品审核"]];
const date=value=>new Date(value).toLocaleString("zh-CN",{hour12:false});
const metric = n=>Number(n).toLocaleString("zh-CN");
const emptyGuide=()=>({title:"",summary:"",locale:"zh",slug:"",tool:"/features/ai-product-images",cover:null,body:"",publishAt:null});
function PreviewLink({href,children}) {
  return <a target="_blank" rel="noreferrer" href={href}>{children}<ArrowUpRight size={14}/></a>;
}

function SearchTable() {
  const [rows,setRows]=useState([]), [error,setError]=useState("");
  async function choose(file) {
    if(!file) return;
    setRows([]);setError("");
    try {
      if(file.size>3*1024*1024) throw new Error();
      const data=parseSearchTable(await file.text());
      if(!data.length) throw new Error();
      setRows(data);
    } catch {setError("请导入 3 MB 内的 UTF-8 CSV，表头需有查询词或页面、点击次数和展示次数。");}
  }
  return <section className={s.panel}>
    <h2>搜索词与页面表现</h2>
    <p>选择站长平台导出的查询词或页面 CSV，在当前浏览器分析。数据日期以导出文件为准，刷新后清除。</p>
    <div className={s.line}>
      <label className={s.file}>选择 CSV<input type="file" accept=".csv,.tsv" className="sr-only" onChange={e=>{choose(e.target.files[0]);e.target.value="";}}/></label>
      <PreviewLink href="https://search.google.com/search-console">Google Search Console</PreviewLink>
      <PreviewLink href="https://ziyuan.baidu.com/">百度搜索资源平台</PreviewLink>
      <PreviewLink href="https://www.bing.com/webmasters/">Bing</PreviewLink>
    </div>
    {error && <p role="alert">{error}</p>}
    {rows.length>0 && <><p>按点击数展示前 {Math.min(100,rows.length)} 条，共 {metric(rows.length)} 条</p>
      <div className={s.scroll}><table><thead><tr><th>搜索词 / 页面</th><th>展示</th><th>点击</th><th>点击率</th><th>平均排名</th></tr></thead>
        <tbody>{rows.slice(0,100).map((row,i)=><tr key={i}><td>{row.label}</td><td>{metric(row.views)}</td><td>{metric(row.clicks)}</td><td>{row.views?(row.clicks*100/row.views).toFixed(2)+"%":"—"}</td><td>{row.position??"—"}</td></tr>)}</tbody></table></div></>}
  </section>;
}
function Report({data}) {
  const sum=field=>data.rows.reduce((total,row)=>total+row[field],0);
  return <>
    <div className={s.metrics}>
      {[["搜索进入",sum("visits")],["新注册",sum("registered")],["付费用户",sum("paid")]].map(([label,n])=>
        <div key={label}><span>{label}</span><strong>{metric(n)}</strong></div>)}
      <div><span>实际付款 · 已减退款</span>{data.revenue.length?data.revenue.map(item=>
        <strong key={item.currency}>{item.currency.toUpperCase()} {(Number(item.minor)/100).toFixed(2)}</strong>):<strong>—</strong>}</div>
    </div>
    <section className={s.panel}>
      <h2>自然搜索来源</h2>
      <p>近 30 个 UTC 自然日，统计可识别的搜索引擎访问，以及同一标签页内 30 分钟内完成注册的新用户和他们的付款。浏览器隐私设置可能造成漏记。</p>
      {data.rows.length ? <div className={s.scroll}><table><thead><tr><th>渠道</th><th>落地页</th><th>进入</th><th>注册</th><th>付费</th></tr></thead>
        <tbody>{data.rows.map(row=><tr key={row.source+row.landing}><td>{row.source}</td><td>{row.landing}</td><td>{metric(row.visits)}</td><td>{metric(row.registered)}</td><td>{metric(row.paid)}</td></tr>)}</tbody></table></div>
        : <p>暂时没有搜索来源记录。统计从本功能上线时开始。</p>}
    </section>
    <SearchTable/>
    <section className={s.panel}><h2>可提交的站点地图</h2><div className={s.line}>
      <PreviewLink href="/sitemap.xml">工具、模板与图片</PreviewLink>
      <PreviewLink href="/published-sitemap.xml">已发布的教程和视频</PreviewLink>
    </div></section>
  </>;
}
function asLocal(dateString) {
  if(!dateString) return "";
  const local=new Date(dateString);
  return new Date(local.getTime()-local.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function Guides({data,save,busy}) {
  const [edit,setEdit]=useState(null), [schedule,setSchedule]=useState("");
  function select(row) {
    const {id,locale,title,slug,summary,tool,cover,body,publishAt,updatedAt}=row;
    setEdit({id,locale,title,slug,summary,tool,cover,body,publishAt,updatedAt});
    setSchedule(publishAt && Date.parse(publishAt)>Date.now()?asLocal(publishAt):"");
  }
  if(!edit) return <section className={s.panel}>
    <div className={s.line}><h2>教程与文章</h2><button className={s.primary} onClick={()=>select(emptyGuide())}><FilePlus2 size={16}/>新增文章</button></div>
    <p>另有 {builtinGuides.length} 篇内置教程，展示范围随功能开关调整。这里管理自己添加的内容。</p>
    {data.rows.map(row=><div key={row.id} className={s.row}>
      <div><b>{row.title}</b><p>{row.locale} · {row.publishAt?(Date.parse(row.publishAt)>data.now?"定时发布 ":"已发布 ")+date(row.publishAt):"草稿"}</p></div>
      <div className={s.line}>{row.publishAt && Date.parse(row.publishAt)<=data.now && <PreviewLink href={"/"+row.locale+"/guides/"+row.slug}>查看</PreviewLink>}<button onClick={()=>select(row)}>编辑</button></div>
    </div>)}
  </section>;
  function field(key) {return {value:edit[key]||"",onChange:e=>setEdit({...edit,[key]:e.target.value})};}
  async function submit(e) {
    e.preventDefault();
    const publish=e.nativeEvent.submitter?.value==="publish";
    const publishAt=publish?(schedule?new Date(schedule).toISOString():edit.publishAt&&Date.parse(edit.publishAt)<Date.now()?edit.publishAt:new Date().toISOString()):null;
    if(!publish && edit.publishAt && !window.confirm("保存为草稿将立即下架这篇教程，继续吗？")) return;
    if (await save({action:"guide",reason:publish?"发布或更新教程":"保存教程草稿",guide:{...edit,cover:edit.cover||null,publishAt}})) setEdit(null);
  }
  return <form className={s.panel} onSubmit={submit}>
    <h2>{edit.id?"编辑文章":"新增文章"}</h2>
    <fieldset disabled={busy} className={s.fields}>
      <label>标题 / SEO 标题<input required minLength={3} maxLength={90} {...field("title")}/></label>
      <label>摘要 / 搜索描述<textarea required minLength={10} maxLength={240} rows={2} {...field("summary")}/></label>
      <div className={s.pair}>
        <label>网址短名，保存后固定<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="my-first-guide" disabled={!!edit.id} maxLength={70} {...field("slug")}/></label>
        <label>语言<select disabled={!!edit.id} {...field("locale")}><option value="zh">中文</option><option value="en">English</option></select></label>
        <label>关联工具<select {...field("tool")}>{guideTools.map(item=><option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
        <label>封面选自公开灵感库<select {...field("cover")}><option value="">不使用封面</option>{data.covers.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      </div>
      <label>正文，至少 50 字符。段落之间留空行，二级标题用 ## 开头<textarea required minLength={50} maxLength={24000} rows={12} {...field("body")}/></label>
      <label>定时发布（本地时间，留空立即发布）<input type="datetime-local" value={schedule} onChange={e=>setSchedule(e.target.value)}/></label>
      <div className={s.line}><button className={s.primary} type="submit" value="publish">{schedule?"定时发布":"发布文章"}</button>
        <button type="submit" value="draft">{edit.publishAt?"下架并保存草稿":"保存草稿"}</button><button type="button" onClick={()=>setEdit(null)}>取消</button></div>
    </fieldset>
  </form>;
}

function Review({item,busy,save,now}) {
  const video=useRef(null);
  const [failed,setFailed]=useState(false);
  const live=item.status==="published";
  const expired=!live && Date.parse(item.video.expiresAt)<now+60000;
  async function decide(action) {
    let poster;
    if(action==="publish"){
      const player=video.current;
      if(!player || !player.videoWidth || player.readyState<2){setFailed(true);return;}
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,960/Math.max(player.videoWidth,player.videoHeight));
      canvas.width=Math.round(player.videoWidth*scale);canvas.height=Math.round(player.videoHeight*scale);
      try {
        canvas.getContext("2d").drawImage(player,0,0,canvas.width,canvas.height);
        poster=canvas.toDataURL("image/jpeg",.82);
      } catch {setFailed(true);return;}
    }
    const label=action==="publish"?"使用当前画面作封面并公开作品":live?"立即下架这条作品":"拒绝这次投稿";
    if(!window.confirm(label+"？")) return;
    await save({action,id:item.id,updatedAt:item.updatedAt,reason:label,poster});
  }
  return <details className={s.review}>
    <summary>{item.title} · {item.locale} · {date(item.consentAt)}</summary>
    <p>{item.summary}</p>
    <p>关联工具　{guideTools.find(tool=>tool.value==="/tools/"+item.tool)?.label}</p>
    {item.transcript && <p className={s.transcript}>{item.transcript}</p>}
    {live ? <PreviewLink href={"/"+item.locale+"/watch/"+item.id}>查看公开作品</PreviewLink> :
      expired ? <p role="alert">原导出已过期或即将过期，请拒绝后等待用户重新投稿。</p> :
        <><video src={"/api/public-films/"+item.id+"/review.mp4"} ref={video} controls playsInline preload="none" onLoadedData={()=>setFailed(false)}/>
          <p>请检查画面、声音与公开文字。暂停在适合作封面的一帧，通过后将持续保留该版 MP4。</p></>}
    {failed && <p role="alert">请先播放视频，待画面出现后再选择封面。</p>}
    <div className={s.line}>
      {!live && !expired && <button disabled={busy} className={s.primary} onClick={()=>decide("publish")}>通过并发布</button>}
      <button disabled={busy} onClick={()=>decide(live?"remove":"reject")}>{live?"下架":"拒绝投稿"}</button>
    </div>
  </details>;
}

export default function SeoAdmin() {
  const [tab,setTab]=useState("report"),[page,setPage]=useState(1),[status,setStatus]=useState("pending");
  const [version,refresh]=useState(0),[busy,setBusy]=useState(false),[snapshot,setSnapshot]=useState(null);
  const [error,setError]=useState(""),[message,setMessage]=useState("");
  const key=[tab,page,status,version].join("/");
  const data=snapshot?.key===key ? snapshot.data : null;
  useEffect(()=>{
    const controller=new AbortController();
    api("/api/admin/seo?"+new URLSearchParams({tab,page,status}),{signal:controller.signal})
      .then(row=>{if(!controller.signal.aborted){setError("");setSnapshot({key,data:row});}})
      .catch(()=>{if(!controller.signal.aborted)setError("读取失败，请刷新重试。");});
    return ()=>controller.abort();
  },[tab,status,page,key]);
  async function save(body) {
    if (busy) return false;
    setBusy(true);setError("");setMessage("");
    try {
      await api("/api/admin/seo",{method:"PATCH",key:requestKey(),body});
      setMessage("已保存");refresh(n=>n+1);return true;
    } catch(err) {
      setError(({GUIDE_DUPLICATE:"该网址已使用，请更换短名。",GUIDE_CHANGED:"文章已更新，请刷新后重新编辑。",PUBLICATION_UNAVAILABLE:"投稿已变化或导出过期，请刷新。",INVALID_INPUT:"请检查必填内容和网址，短名不能与内置文章重复。",INVALID_POSTER:"请另选一帧作为封面。",INVALID_COVER:"该封面已从灵感库下架，请重新选择。"})[err.code]||"保存失败，请重试。");return false;
    } finally {setBusy(false);}
  }
  return <div className={s.page}>
    <header className={s.line}><h1>SEO 与内容</h1><button disabled={busy} onClick={()=>refresh(n=>n+1)}><RefreshCw size={15}/>刷新</button></header>
    <nav className={s.line}>{tabs.map(([key,name])=><button disabled={busy} key={key} aria-pressed={tab===key} onClick={()=>{if(key!==tab){setPage(1);setMessage("");setError("");setTab(key);}}}>{name}</button>)}</nav>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {tab==="films" && <div className={s.line}>{[["pending","待审核"],["published","已发布"]].map(([key,text])=><button disabled={busy} key={key} aria-pressed={status===key} onClick={()=>{setPage(1);setStatus(key);}}>{text}</button>)}</div>}
    {!data ? !error && <p role="status">正在加载…</p> : <>
      {tab==="report" && <Report data={data}/>}
      {tab==="guides" && <Guides data={data} busy={busy} save={save}/>}
      {tab==="films" && <section className={s.panel}>
        {data.rows.length?data.rows.map(item=><Review item={item} key={item.id} save={save} busy={busy} now={data.now}/>):<p>暂无对应作品。</p>}
      </section>}
      {(page>1||data.more) && <div className={s.line}><button disabled={page<=1||busy} onClick={()=>setPage(page-1)}>上一页</button>
        <span>{page}</span><button disabled={!data.more||busy} onClick={()=>setPage(page+1)}>下一页</button></div>}
    </>}
  </div>;
}
