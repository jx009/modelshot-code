"use client";

import {useEffect,useRef,useState} from "react";
import {Check, ChevronRight, Pause, Play, Search} from "lucide-react";
import PersonalVoices from "./PersonalVoices";
import {rateLabel} from "@/lib/video/speech-selection";

export function voiceOptions(library,zh) {
  return (library || []).flatMap(p=>p.voices.map((v,i)=>({
    ...v,p,traits:v.personal?(zh?"我的音色":"My voice"):v.traits,key:`${p.provider}:${v.id}`,
    label:v.label && v.label!==v.id?v.label:zh?`音色 ${i+1}`:`Voice ${i+1}`,
  })));
}

// The inspector plays platform and account-owned samples. Custom auditions and synthesis
// stay in VoiceCenter with its scope, quote and reuse checks.
export default function VoicePicker({library,zh,speaker,refresh,review,reason,onListen,correction}) {
  const t=(cn,en)=>zh?cn:en;
  const audio=useRef(null),listening=useRef(null);
  const [query,search]=useState(""),[selected,choose]=useState(null),[playing,play]=useState(null),[failed,fail]=useState(false);
  const options=voiceOptions(library,zh);
  const original=options.find(v=>v.p.provider===speaker?.provider && v.id===speaker?.id);
  const picked=selected===null?original:options.find(v=>v.key===selected);
  const matches=options.filter(v=>[v.label,v.traits,v.p.language,v.p.scenarios].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const rows=original && matches.includes(original)?[original,...matches.filter(v=>v!==original)]:matches;
  useEffect(()=>{
    const node=audio.current;
    return ()=>node?.pause();
  },[]);
  function listen(v) {
    const node=audio.current;
    const stopping=listening.current===v.key && !node.paused;
    node.pause();fail(false);
    if (stopping) return;
    listening.current=v.key;
    onListen();
    node.src=v.sample;
    node.play().catch(error=>{if(error.name!=="AbortError" && listening.current===v.key)fail(true);});
  }
  return <section className="vt-voice-picker" aria-label={t("选择音色","Choose voice")}>
    <audio ref={audio} preload="none" onPlaying={()=>play(listening.current)} onPause={e=>{if(e.currentTarget.paused)play(null);}} onEnded={()=>play(null)} onError={()=>{play(null);fail(true);}}/>
    <div className="vt-section-title"><strong>{t("选择音色","Choose voice")}</strong><small>{t("样音免费","Free samples")}</small></div>
    <PersonalVoices {...{zh,library,refresh}} onListen={()=>{audio.current.pause();onListen();}} onPick={v=>{audio.current.pause();search("");choose(v.key);}}/>
    {!library?<p role="status">{t("正在读取音色库…","Loading voices…")}</p>:!options.length?<div className="vt-empty">
      {t("暂无可用音色","No voices available")}<button type="button" className="vt-link" onClick={refresh}>{t("重新加载","Reload")}</button>
    </div>:<>
      <label className="vt-voice-find"><Search size={15}/><input type="search" aria-label={t("搜索音色","Search voices")} placeholder={t("搜索名称、音色特征或语言","Name, traits or language")} value={query} onChange={e=>{audio.current.pause();search(e.target.value);}}/></label>
      <div className="vt-voice-list">
        {rows.map(v=>{
          const active=playing===v.key;
          const label=!v.sample?t("暂无样音","No sample"):active?t("暂停试听","Pause"):t("免费试听","Free sample");
          return <div key={v.key} data-selected={v===picked}>
            <button type="button" disabled={!v.sample} title={label} aria-label={`${label} · ${v.label}`} aria-pressed={active} onClick={()=>listen(v)}>{active?<Pause size={14}/>:<Play size={14}/>}</button>
            <button type="button" aria-pressed={picked===v} onClick={()=>{if(!active)audio.current.pause();choose(v.key);}}>
              <span><b>{v.label}</b>{v===original && <em>{t("当前","Current")}</em>}<small>{[v.p.language,v.traits].filter(Boolean).join(" · ")}</small></span>{picked===v && <Check size={16}/>}
            </button>
          </div>;
        })}
        {!rows.length && <button type="button" className="vt-link" onClick={()=>search("")}>{t("未找到音色，清空搜索","No matches. Clear search")}</button>}
      </div>
      {failed && <p role="alert">{t("样音暂时无法播放，请重试。","Sample unavailable. Try again.")}</p>}
      {picked && <p className="vt-credit">{picked.label} · {rateLabel(picked.p,zh)}</p>}
      {reason?<p role="status">{reason}</p>:<button type="button" className="an-primary-action" aria-haspopup="dialog" disabled={!picked} onClick={()=>{audio.current.pause();review(picked.key);}}>
        {correction?t("用新文稿试配与核价","Review new narration"):t("试配文稿与选择换声范围","Review voice & scope")}<ChevronRight size={15}/>
      </button>}
    </>}
  </section>;
}
