"use client";
import {useEffect,useState,useEffectEvent,useRef} from "react";
import {TIMELINE_SLOTS} from "@/lib/video/shot-plan";
import {api} from "@/lib/client-api";
import Modal from "@/components/ui/Modal";

// Only the editable document is journalled. Never retain source HTML, binary
// media, an audition, payment consent, provider terms or an in-flight command.
function localCopy(key) {
  try {return JSON.parse(sessionStorage.getItem(key));} catch {return null;}
}
function remember(key,value) {
  try {
    if (value) sessionStorage.setItem(key,JSON.stringify(value));
    else sessionStorage.removeItem(key);
    return true;
  } catch {return false;}
}
function compatible(value,script,ids) {
  if (!value || script!==value.script || (!value.mix && !value.rows)) return false;
  if (value.rows && (!Array.isArray(value.rows) || !value.rows.length || value.rows.length>TIMELINE_SLOTS ||
      value.rows.some(r=>!r || typeof r.title!=="string" || !Number.isFinite(r.duration) ||
      (script ? typeof r.description!=="string" || typeof r.narration!=="string" : !ids.includes(r.source || r.shotId))))) return false;
  if (!value.mix) return true;
  const {scenes,bed}=value.mix;
  return !script && !!bed && Array.isArray(scenes) && scenes.length===ids.length && scenes.every(s=>s &&
    typeof s.narration==="string" && Array.isArray(s.labels) && Array.isArray(s.fx) && Array.isArray(s.layers));
}
export default function ProjectDraft({account,sessionId,run,script,ids,rows,mix,index,apply,disabled,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const {id:runId,revision}=run;
  const key=`film-draft:1:${account}:${sessionId}:${runId}:${script?`script:${run.steps}`:"film"}`;
  const [initial]=useState(()=>localCopy(key));
  const currentRead=useRef(0);
  const [flush,saveNow]=useState(false);
  const [remote,loaded]=useState(null),[attempt,retry]=useState(0),[failed,fail]=useState(false);
  const [pending,offer]=useState(null),[open,show]=useState(false),[writing,write]=useState(false);
  const [offline,localOnly]=useState(false);
  const json=rows || mix ? JSON.stringify({script,rows,mix,index}):null;
  const currentDraft=useEffectEvent(()=>json);
  useEffect(()=>{
    const controller=new AbortController();
    const read=++currentRead.current;
    api("/api/animation/agent?action=draft",{method:"POST",body:{sessionId,runId,revision},signal:controller.signal,timeoutMs:12000})
      .then(data=>{
        if (controller.signal.aborted) return;
        const copy=read===1?initial:localCopy(key);
        const cloud=data.payload?JSON.stringify(data.payload):null;
        loaded({cursor:data.cursor,json:cloud,revision,read});fail(false);
        const current=currentDraft();
        if (copy?.json && copy.json!==current || cloud && cloud!==current || attempt>0 && cloud!==current) {
          offer({cloud,local:copy?.json,updated:data.updatedAt});
        }
      }).catch(()=>{
        if (controller.signal.aborted) return;
        fail(true);
        const copy=read===1?initial:localCopy(key);
        if (copy?.json && copy.json!==currentDraft()) offer({local:copy.json});
      });
    return ()=>controller.abort();
  },[key,sessionId,runId,revision,attempt,initial]);
  useEffect(()=>{
    if (pending || (!remote && (!json || initial?.json && !failed))) return;
    const saved=remember(key,json && json!==remote?.json ? {json}:null);
    const timer=setTimeout(()=>localOnly(!saved),0);
    return ()=>clearTimeout(timer);
  },[key,json,pending,remote,initial,failed]);
  useEffect(()=>{
    if (!remote || remote.revision!==revision || pending || failed || writing || remote.json===json) return;
    const timer=setTimeout(()=>{
      write(true);
      api("/api/animation/agent?action=draft",{method:"POST",timeoutMs:15000,
        body:{sessionId,runId,revision,cursor:remote.cursor,payload:json?JSON.parse(json):null}})
        .then(data=>{if (currentRead.current===remote.read) loaded({...remote,cursor:data.cursor,json});})
        .catch(error=>{
          if (currentRead.current!==remote.read) return;
          fail(true);
          if (error.status===409) {loaded(null);retry(n=>n+1);show(true);}
        }).finally(()=>{write(false);saveNow(false);});
    },flush?0:json?2400:180);
    return ()=>clearTimeout(timer);
  },[remote,pending,failed,writing,json,sessionId,runId,revision,flush]);
  const use=source=>{
    const value=JSON.parse(source);
    if (compatible(value,script,ids)) {apply(value);offer(null);show(false);}
  };
  const canUse=source=>{try{return compatible(JSON.parse(source),script,ids);}catch{return false;}};
  if (pending) return <>
    <button type="button" className="an-draft-action" onClick={()=>show(true)}>{t("查看未应用草稿","Review draft")}</button>
    {open && <Modal className="ad-confirm" label={t("选择要保留的草稿","Choose a draft")} onClose={()=>show(false)}>
      <h2>{t("发现未应用的修改","Unapplied edits found")} · V{run.version}</h2>
      <p>{t("恢复仅替换编辑区，不会创建版本、发起制作或扣费。选择后其他草稿会被替换。","Restore replaces editor changes only. Other drafts will be replaced. No new version, generation or charge.")}</p>
      {pending.updated && <small>{t("上次云端保存","Cloud save")} · {new Date(pending.updated).toLocaleString()}</small>}
      <footer>
        {pending.cloud && <button type="button" disabled={disabled || !canUse(pending.cloud)} onClick={()=>use(pending.cloud)}>{t("恢复云端草稿","Restore cloud draft")}</button>}
        {pending.local && pending.local!==pending.cloud && <button type="button" disabled={disabled || !canUse(pending.local)} onClick={()=>use(pending.local)}>{t("恢复本页草稿","Restore tab draft")}</button>}
        <button type="button" disabled={disabled} onClick={()=>{remember(key,null);offer(null);show(false);}}>{json?t("以当前编辑区为准","Keep editor changes"):t("丢弃草稿，使用已保存版本","Discard draft")}</button>
      </footer>
    </Modal>}
  </>;
  if (failed) return <button type="button" onClick={()=>retry(n=>n+1)}>{t("草稿未同步 · 重试","Draft offline · retry")}</button>;
  if (!json && !writing && !remote?.json) return null;
  const saved=remote?.revision===revision && remote.json===json && !writing;
  return <>
    <span role="status">{saved?t("云端草稿已保存","Draft synced"):!json?t("正在清除草稿…","Clearing draft…"):offline?t("草稿尚未保存","Draft not saved"):t("草稿同步中…","Syncing draft…")}</span>
    {!saved && json && <button className="an-draft-action" type="button" disabled={disabled || writing || !remote} onClick={()=>saveNow(true)}>{t("立即同步","Sync now")}</button>}
  </>;
}
