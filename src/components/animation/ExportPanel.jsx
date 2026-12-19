"use client";

import {useEffect,useRef,useState} from "react";
import {api,requestKey} from "@/lib/client-api";
import {animationMessage} from "./messages";

const endpoint="/api/animation/export";
const busy=job=>job && ["queued","running"].includes(job.status);

export function useFilmExports(sessionId) {
  const [state,set]=useState(null),[revision,reload]=useState(0),[error,fail]=useState("");
  const [submitting,submit]=useState(false);
  const keys=useRef(new Map()),locked=useRef(false);
  const refresh=()=>reload(n=>n+1);
  useEffect(()=>{
    if (!sessionId) return;
    const controller=new AbortController();
    let timer,loading=false;
    async function poll() {
      if (document.hidden || loading || controller.signal.aborted) return;
      clearTimeout(timer);loading=true;
      try {
        const data=await api(`${endpoint}?sessionId=${encodeURIComponent(sessionId)}`,{signal:controller.signal});
        if (controller.signal.aborted) return;
        set({...data,sessionId});
        const expiry=data.jobs.filter(j=>j.status==="succeeded").map(j=>Date.parse(j.expiresAt)).filter(Number.isFinite);
        if (data.jobs.some(busy)) timer=setTimeout(poll,data.online?4000:15000);
        else if (expiry.length) timer=setTimeout(poll,Math.max(5000,Math.min(...expiry)-Date.now()+1000));
      } catch {
        if (controller.signal.aborted) return;
        set(previous=>({...(previous?.sessionId===sessionId?previous:{}),sessionId,stale:true}));
        timer=setTimeout(poll,20000);
      } finally {loading=false;}
    }
    poll();document.addEventListener("visibilitychange",poll);
    return ()=>{controller.abort();clearTimeout(timer);document.removeEventListener("visibilitychange",poll);};
  },[sessionId,revision]);
  async function change(run,cancel) {
    if (locked.current || (!cancel && (!data?.enabled || !Number.isInteger(data.price)))) return;
    locked.current=true;submit(true);fail("");
    try {
      if (cancel) await api(endpoint,{method:"DELETE",body:{id:cancel}});
      else {
        if (!keys.current.has(run.id)) keys.current.set(run.id,requestKey());
        const job=await api(endpoint,{method:"POST",key:keys.current.get(run.id),body:{sessionId,runId:run.id,steps:run.steps,queue:true,price:data.price},timeoutMs:20000});
        keys.current.delete(run.id);
        set(previous=>previous?.sessionId!==sessionId?previous:{...previous,sessionId,jobs:[job,...(previous?.jobs||[]).filter(j=>j.id!==job.id)]});
      }
    } catch(e) {fail(e.code || "REQUEST_FAILED");}
    finally {locked.current=false;submit(false);refresh();}
  }
  const data=state?.sessionId===sessionId?state:null;
  return {checked:!!data && !data.stale,enabled:data?.enabled,price:data?.price,online:!!data?.online,jobs:data?.jobs||[],stale:data?.stale,submitting,error,refresh,request:run=>change(run),cancel:id=>change(null,id)};
}

export default function ExportPanel({exports:history,run,zh,retry,onShare}) {
  const t=(cn,en)=>zh?cn:en;
  const active=history.jobs.filter(busy), past=history.jobs.filter(j=>!busy(j));
  const labels={queued:t("排队中","Queued"),running:t("渲染中","Rendering"),succeeded:t("可下载","Ready"),failed:t("导出失败","Failed"),expired:t("已过期","Expired"),cancelled:t("已取消","Cancelled")};
  function row(job) {
    const available=job.status==="succeeded";
    return <div className="an-export-progress" key={job.id}>
      <span>V{job.version} · MP4 · {job.status==="running" && job.progress===96?t("核对人声","Checking narration"):job.status==="running" && job.progress===97?t("正在保存","Saving"):labels[job.status]}</span>
      {busy(job) && job.billingRate>0 && <small>{t(`成功后扣 ${job.billingRate} 积分`,`${job.billingRate} credits on delivery`)}</small>}
      {available && <small>{job.credits?t(`已扣 ${job.credits} 积分 · 重复下载免费`,`${job.credits} credits paid · Free downloads`):t("免费","Free")}</small>}
      {["failed","cancelled"].includes(job.status) && <small>{t("未扣费","No charge")}</small>}
      {busy(job) && <><progress value={job.progress} max={100}/><span>{job.progress}%</span>
        <button type="button" disabled={history.submitting} onClick={()=>history.cancel(job.id)}>{t("取消","Cancel")}</button></>}
      {available && <a href={`/api/animation/export?download=${encodeURIComponent(job.id)}`} download title={new Date(job.expiresAt).toLocaleString()}>{t("下载","Download")} · {(job.resultBytes/1048576).toFixed(1)} MB · {t("有效至","Until")} {new Date(job.expiresAt).toLocaleString()}</a>}
      {available && onShare && <button type="button" aria-haspopup="dialog" onClick={()=>onShare({runId:job.runId,version:job.version})}>{t(`分享 V${job.version}`,`Share V${job.version}`)}</button>}
      {job.status==="failed" && <small>{job.shot && t(`第 ${job.shot} 镜 · `,`Shot ${job.shot} · `)}{animationMessage(job.errorCode,zh)}</small>}
      {job.runId===run?.id && !available && !busy(job) && !active.some(j=>j.runId===job.runId) && retry && <button type="button" onClick={retry}>{t("重新导出","Retry")}</button>}
    </div>;
  }
  if (!history.jobs.length && !history.error && !history.stale && history.checked!==false) return null;
  return <div className="an-export-jobs">
    {active.length>0 && !history.online && !history.stale && <p role="status">{t("暂未收到导出节点心跳，任务仍保留。节点恢复后将继续处理，也可取消。","No recent exporter heartbeat. Jobs are retained for recovery and can be cancelled.")}</p>}
    {history.checked===false && !history.stale && <p role="status">{animationMessage("ANIMATION_EXPORT_UNCONFIRMED",zh)}</p>}
    {history.error && <p role="alert">{animationMessage(history.error,zh)}</p>}
    {history.stale && <button type="button" onClick={history.refresh}>{t("导出进度暂时不可用，刷新","Export status unavailable. Refresh")}</button>}
    {active.map(row)}{past.length>0 && row(past[0])}
    {past.length>1 && <details><summary>{t("导出历史 · 文件保留 7 天","Exports · files kept for 7 days")}</summary>{past.slice(1).map(row)}</details>}
  </div>;
}
