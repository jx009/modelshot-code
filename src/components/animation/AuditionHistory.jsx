"use client";
import StudioAudio from "./StudioAudio";
import {useRef,useState} from "react";
import {api} from "@/lib/client-api";
import {useDecision} from "./DirectorControls";
import {animationMessage} from "./messages";

export default function AuditionHistory({zh,disabled,onRedeem,library=[]}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,dialog]=useDecision(zh);
  const [items,show]=useState([]),[busy,work]=useState(false),[error,fail]=useState("");
  const [held,filter]=useState(false),[before,older]=useState(null),[missing,mark]=useState([]);
  const pending=useRef(false);
  async function load(item=null,more=false,onlyHeld=held) {
    if (disabled || pending.current) return;
    if (item && !await ask(t(`按原价 ${item.credits} 积分取回试听？不会再次合成。`,`Release the sample for ${item.credits} credits without another synthesis?`))) return;
    if (pending.current) return;
    pending.current=true;work(true);fail("");
    try {
      if (item) {
        await api("/api/animation/agent?action=redeem",{method:"POST",timeoutMs:45000,body:{id:item.id,amount:item.credits}});
        onRedeem?.();
        // Stay at the same point in history even if this take is many pages old.
        show(list=>list.map(r=>r.id===item.id?{...r,status:"succeeded"}:r));
        return;
      }
      const params=new URLSearchParams({auditions:"1",held:onlyHeld?"1":"0"});
      if (more && before) params.set("before",before);
      const page=await api(`/api/animation/agent?${params}`);
      filter(onlyHeld);older(page.before);mark([]);
      show(list=>more?[...list,...page.items.filter(row=>!list.some(old=>old.id===row.id))]:page.items);
    } catch (e) {fail(animationMessage(e.code,zh));} finally {pending.current=false;work(false);}
  }
  const states={running:t("正在处理，请稍后刷新。","Processing. Refresh later."),uncertain:t("结果未确认，未自动重发。","Unknown outcome. Not resubmitted."),
    unavailable:t("已结算的录音不可用，未重新合成。","Settled recording unavailable. Not re-recorded."),rejected:t("未发出请求，未扣费。","Not submitted. No charge.")};
  const names=new Map(library.flatMap(p=>p.voices.map(v=>[v.id,v.label])));
  return <details className="an-audition-history" onToggle={e=>{if (e.currentTarget.open) load();else e.currentTarget.querySelectorAll("audio").forEach(a=>a.pause());}}>
    <summary>{t("最近试听与待取回录音","Recent samples & held takes")}</summary>
    {dialog}
    <div className="an-shot-tools">
      <button type="button" aria-pressed={held} disabled={busy || disabled} onClick={()=>load(null,false,!held)}>{held?t("显示全部","Show all"):t("只看待取回","Held only")}</button>
      <button type="button" className="text-primary" disabled={busy || disabled} onClick={()=>load()}>{busy?t("加载中…","Loading…"):t("刷新","Refresh")}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!busy && !error && !items.length && <p>{held?t("没有待取回的录音。","No held recordings."):t("没有试听记录。","No samples yet.")}</p>}
    {items.map(item=><div key={item.id} className="space-y-1 border-t border-divider py-2">
      <div className="vs-track-title"><strong>{names.get(item.voice) || t("旁白试听","Speech sample")}</strong><small>{new Date(item.createdAt).toLocaleString(zh?"zh-CN":"en-US",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small></div>
      {item.characters!=null && <small>{t(`${item.characters} 字`,`${item.characters} characters`)}</small>}
      {item.status==="succeeded"?<><small>{t(`已结算 ${item.credits} 积分，重播免费`,`Settled ${item.credits} credits. Free replay.`)}</small>
        <StudioAudio zh={zh} duration={item.audioMs/1000} label={names.get(item.voice) || t("旁白试听","Speech sample")} src={`/api/assets/${encodeURIComponent(item.id)}`} onError={()=>mark(ids=>ids.includes(item.id)?ids:[...ids,item.id])}/>
        {missing.includes(item.id) && <p role="alert">{states.unavailable}</p>}</>:
        item.status==="held"?<button type="button" className="text-primary" disabled={busy || disabled} onClick={()=>load(item)}>{t("按原价取回","Release")} · {item.credits}</button>:<p>{states[item.status]}</p>}
    </div>)}
    {before && <button type="button" className="text-primary" disabled={disabled || busy} onClick={()=>load(null,true)}>{t("更早的试听","Load earlier samples")}</button>}
  </details>;
}
