"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import { videoTools } from "@/lib/seo/video-tools";
import s from "./VideoShare.module.css";

export default function PublishFilm({runId,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const [data,setData]=useState(null), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    api("/api/video/publication?runId="+encodeURIComponent(runId),{signal:controller.signal}).then(result=>{
      if (!controller.signal.aborted) setData(result);
    }).catch(()=>{if (!controller.signal.aborted) setError(zh?"读取失败，请重试。":"Unable to fetch publication status.");});
    return ()=>controller.abort();
  },[runId,revision,zh]);
  function refresh(){setError("");setData(null);reload(n=>n+1);}
  async function save(payload) {
    if (busy) return;
    setBusy(true);setError("");
    try {
      await api("/api/video/publication",{method:"POST",body:{runId,...payload}});
      refresh();
    } catch {setError(t("未完成，导出文件可能过期或审核状态已变化，请刷新后重试。","The export may have expired or the review has changed. Refresh to retry."));}
    finally {setBusy(false);}
  }
  const current=data?.current;
  const live=current?.status==="published", pending=current?.status==="pending";
  return <section className={s.publish}>
    {error && <><p role="alert">{error}</p><button type="button" onClick={refresh}>{t("刷新状态","Refresh")}</button></>}
    {!data ? !error && <p role="status">{t("读取公开状态…","Checking publication…")}</p> :
      live || pending ? <>
        <p role="status">{live?t("本版已公开，可被搜索引擎收录。","Published and available to search engines."):
          current.expired?t("这次投稿的 MP4 已过期或即将过期，无法继续审核。请先撤回，再用有效的导出文件投稿。","This export has expired or is about to expire. Withdraw the submission and submit a valid export."):
          t("已提交，等待管理员审核。","Submitted for review.")}</p>
        {live && <a href={"/"+current.locale+"/watch/"+current.id} target="_blank" rel="noreferrer">{t("查看公开作品","View public page")}</a>}
        <p>{t("撤回后站内立即停止公开。搜索缓存和他人已保存的副本可能仍然存在。","Withdrawal ends public access here. Search caches and saved copies may remain.")}</p>
        <button type="button" disabled={busy} className={s.danger} onClick={()=>save({action:"withdraw",id:current.id,updatedAt:current.updatedAt})}>{live?t("撤回公开作品","Unpublish"):t("撤回投稿","Withdraw submission")}</button>
      </> : <>
      {current?.status==="rejected" && <p>{t("本次投稿未通过或已下架。","This submission was declined or removed.")}</p>}
      {current?.status==="withdrawn" && <p role="status">{t("已撤回。","Withdrawn.")}</p>}
      {!data.exportId ? <p>{t("投稿需要本版已导出的有效 MP4。可在工作台查看导出费用，普通分享不需要导出。","To submit, first export this version as MP4. Review the price in the studio. Link sharing needs no export.")}</p> :
        <form onSubmit={e=>{
          e.preventDefault();
          const fields=Object.fromEntries(new FormData(e.currentTarget));
          if(fields.title.trim().length<2 || fields.summary.trim().length<8) return setError(t("标题至少 2 个字，简介至少 8 个字。","Enter a title of at least 2 characters and a summary of 8."));
          save({...fields,action:"submit",exportId:data.exportId,consent:true,locale:zh?"zh":"en"});
        }}>
          <label>{t("公开标题","Public title")}<input required name="title" minLength={2} maxLength={90}/></label>
          <label>{t("作品简介","Description")}<textarea required name="summary" rows={3} minLength={8} maxLength={500}/></label>
          <label>{t("公开逐字稿（可选）","Public transcript (optional)")}<textarea name="transcript" rows={2} maxLength={7000}/></label>
          <label>{t("同款工具","Related tool")}<select name="tool">{videoTools.filter(item=>item.kind==="html").map(item=><option key={item.slug} value={item.slug}>{item[zh?"zh":"en"][0]}</option>)}</select></label>
          <label className={s.agree}><input required type="checkbox"/>
            {t("我有权公开成片及声音，同意审核通过后长期展示本版 MP4、封面和上面填写的文字，允许搜索引擎收录。关闭临时链接不会撤回公开作品。","I have permission to publish the film and voices. I agree to public access and indexing of this MP4, cover and text after review until withdrawn, independently of link sharing.")}</label>
          <button className={s.primary} disabled={busy}>{t("提交公开审核","Submit for review")}</button>
        </form>}
    </>}
  </section>;
}
