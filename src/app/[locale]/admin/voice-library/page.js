"use client";

import {useEffect,useState} from "react";
import {useLocale} from "next-intl";
import {useAdminReason} from "@/hooks/useAdminReason";
import {api} from "@/lib/client-api";
import {DOUBAO_TTS} from "@/lib/studio/doubao-speech";
import {rateLabel} from "@/lib/video/speech-selection";

export default function VoiceLibrary() {
  const locale=useLocale(), reason=useAdminReason();
  const [data,setData]=useState(null), [message,notify]=useState(""), [busy,lock]=useState(false);
  const [revision,refresh]=useState(0);
  const settings=`/${locale}/admin/providers?category=voice`;
  useEffect(()=>{
    const ctrl=new AbortController();
    api("/api/admin/voice-library",{signal:ctrl.signal}).then(result=>{
      if (!ctrl.signal.aborted) setData(result);
    }).catch(error=>{
      if (!ctrl.signal.aborted) notify(error.status===403?"仅超级管理员可管理旁白。":"读取失败，请重试。");
    });
    return ()=>ctrl.abort();
  },[revision]);
  function reload() {setData(null); refresh(n=>n+1);}
  async function activate(channel) {
    const approval=await reason.ask();
    if (!approval) return;
    lock(true);
    try {
      await api("/api/admin/providers",{method:"PATCH",key:approval.key,body:{id:channel.id,isActive:true,
        studioDefault:true,speechRevision:channel.revision,reason:approval.reason}});
      notify(`已指定 ${channel.name}。用户刷新后将看到该通道的已审核音色。`);
    } catch(error) {
      notify(error.code==="SPEECH_SAMPLE_UNAVAILABLE"?"默认样音读取失败，未切换。请核对存储，必要时重新合成并听审。":
        error.code==="PROVIDER_CONFIGURATION_CHANGED"?"通道已被修改，请重新核对后再切换。":"未确认切换成功，请核对下方当前通道和样音审核状态。");
    } finally {lock(false);reload();}
  }
  return <div className="space-y-5 text-sm" onPlayCapture={e=>{
    for (const player of e.currentTarget.querySelectorAll("audio")) if (player!==e.target) player.pause();
  }}>
    {reason.dialog}
    <header className="flex flex-wrap justify-between gap-3">
      <div><h1 className="text-base font-medium">视频旁白与音色</h1>
        <p className="mt-2 text-xs text-secondary-text">仅指定一个通道。用户选择音色，不选择模型。切换保留原录音，未提交的旧报价需重新确认。</p></div>
      <div className="flex gap-4 items-center text-primary"><button disabled={busy} onClick={()=>{notify("");reload();}}>刷新</button>
        <a href={settings}>设置密钥、音色与价格 →</a></div>
    </header>
    {message && <p role="status">{message}</p>}
    {!data && !message && <p>正在读取配置…</p>}
    {data && !data.enabled && <p role="alert">语音合成工具已关闭。请先在工具配置中启用 TTS。</p>}
    {data && !data.channels.some(c=>c.selected) && <p role="alert">还没有指定视频旁白。请先配置一个版本，试听并审核所有可见音色，再在这里启用。</p>}
    {data && <div className="grid gap-4 xl:grid-cols-2">{Object.entries(DOUBAO_TTS).map(([protocol,spec])=>{
      const entries=data.channels.filter(c=>c.protocol===protocol);
      return <section key={protocol} className="space-y-4 rounded-2xl border border-divider bg-bg-card p-5">
        <div className="flex items-center justify-between gap-2"><h2 className="font-medium">{spec.label}</h2>
          <a className="text-xs text-primary" href={`${settings}&purpose=${protocol}`}>＋ 新增配置</a></div>
        {!entries.length && <p className="text-secondary-text text-xs">尚未配置。新增时自动填入接口、模型与候选音色。</p>}
        {entries.map(channel=><article key={channel.id} className="space-y-3 border-t border-divider pt-4">
          <div className="flex items-center justify-between gap-2"><b>{channel.name}</b>
          {channel.selected?<strong className="text-primary">当前指定</strong>:<button type="button" className="rounded-xl px-3 py-2 bg-primary text-primary-btn-text disabled:opacity-40" disabled={busy || !data.enabled || !channel.ready || !channel.rollout} onClick={()=>activate(channel)}>启用并指定</button>}</div>
          <p className="text-xs text-secondary-text">{rateLabel(channel,true)} · 已审核 {channel.voices.filter(v=>v.sample).length}/{channel.voices.length} · 开放 {channel.rollout}%</p>
          {channel.rollout<100 && <p role="alert" className="text-xs text-secondary-text">{channel.rollout?"仅对部分账号开放，其他账号不会自动改用另一版本。":"开放比例为 0，无法指定。"}</p>}
          {!channel.ready && <a className="text-primary text-xs" href={settings}>完成配置与听审 →</a>}
          {channel.voices.map((v,i)=><div key={i} className="flex flex-wrap gap-2 items-center justify-between text-xs">
            <span>{v.name}{v.primary?" · 默认":""}{v.english?" · 英文默认":""}</span>
            {v.sample?<audio className="h-8 max-w-full" controls preload="none" aria-label={`${v.name} 样音`} src={v.sample}/>:<span>待听审</span>}
          </div>)}
        </article>)}
      </section>;
    })}</div>}
  </div>;
}
