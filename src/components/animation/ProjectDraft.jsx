"use client";
import {useEffect,useState,useEffectEvent,useRef} from "react";
import {CloudCheck,CloudOff,CloudUpload,FilePenLine,RefreshCw,Save} from "lucide-react";
import {TIMELINE_SLOTS} from "@/lib/video/shot-plan";
import {api} from "@/lib/client-api";
import Modal from "@/components/ui/Modal";
import {Flyout} from "./AnimationWorkspace";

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
export function DraftMenu({zh,version,disabled,edit,save,blocked,status="local",sync,syncDisabled}) {
  const t=(cn,en)=>zh?cn:en;
  const failed=status==="failed" || status==="offline";
  const Icon=failed?CloudOff:status==="synced"?CloudCheck:status==="local"?FilePenLine:CloudUpload;
  const label=failed?t("草稿未同步","Sync failed"):status==="synced"?t("草稿已同步","Draft synced"):
    status==="local"?t("编辑草稿","Edit draft"):t("草稿同步中","Syncing draft");
  const message=version?t(`分轨音量可实时试听。导出仍使用 V${version}，请先保存新版以包含草稿修改。`,`Track levels can be auditioned live. Export still uses V${version}. Save a new version to include your edits.`):null;
  const icon=<>{version && <small>{t(`成片 V${version}`,`Video V${version}`)}</small>}<Icon size={16}/></>;
  return <Flyout className={`vs-draft-menu${failed?" is-offline":""}`} align="left" label={label} hint={message} icon={icon}>
    <div className="vs-draft-summary">
      <header><strong>{version?t("视频草稿","Video draft"):t("脚本草稿","Script draft")}</strong>
        {status!=="local" && <span role="status"><Icon size={14}/>{status==="synced"?t("已同步到云端","Synced to cloud"):label}</span>}
      </header>
      {message && <p>{message}</p>}
      {failed && <p role="alert">{status==="offline"?t("无法在本页备份，请先不要关闭页面。","Local backup unavailable. Keep this tab open."):t("云端同步失败，请在离开前重试。","Cloud sync failed. Retry before leaving.")}</p>}
      {blocked && !disabled && <p role="alert">{t("请先处理编辑面板中标出的问题。","Resolve the issues flagged in the editor first.")}</p>}
    </div>
    {sync && <button type="button" disabled={syncDisabled} onClick={sync}>{failed?<RefreshCw size={15}/>:<CloudUpload size={15}/>}{failed?t("重新同步","Retry sync"):t("立即同步","Sync now")}</button>}
    {edit && <button type="button" data-dismiss disabled={disabled} onClick={edit}><FilePenLine size={15}/>{blocked && !disabled?t("检查修改","Check edits"):t("继续编辑","Continue editing")}</button>}
    {save && <button type="button" data-dismiss className="vs-draft-save" disabled={disabled || blocked} onClick={save}><Save size={15}/>{t("保存为新版","Save as new version")}</button>}
  </Flyout>;
}

export default function ProjectDraft({account,sessionId,run,script,ids,rows,mix,index,apply,menu}) {
  const {zh,disabled}=menu;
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
    <button type="button" className="an-draft-action" onClick={()=>show(true)}><FilePenLine size={15}/>{t("查看已有草稿","Review draft")}</button>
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
  if (!json) {
    if (failed) return <button type="button" onClick={()=>retry(n=>n+1)}><RefreshCw size={14}/>{t("草稿同步失败，重试","Retry draft sync")}</button>;
    return writing || remote?.json?<span role="status">{t("正在清除草稿…","Clearing draft…")}</span>:null;
  }
  const saved=remote?.revision===revision && remote.json===json && !writing;
  return <DraftMenu {...menu} status={failed?"failed":saved?"synced":offline?"offline":"syncing"}
    syncDisabled={disabled || writing || (!failed && !remote)} sync={failed?()=>retry(n=>n+1):saved?null:()=>saveNow(true)}/>;
}
