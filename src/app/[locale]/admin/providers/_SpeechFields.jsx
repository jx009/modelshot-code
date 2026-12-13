"use client";

import {useState} from "react";
import {Choice} from "@/components/animation/DirectorControls";

const presets={
  compatible:{label:"OpenAI 兼容 / GPT-Best",baseURL:"",model:"",language:"zh-CN"},
  kokoro:{label:"独立服务 · sherpa-onnx / Kokoro",baseURL:"",model:"kokoro",language:"zh-CN"},
  google:{label:"Google Cloud Text-to-Speech",baseURL:"https://texttospeech.googleapis.com",model:"cloud-tts-v1",language:"cmn-CN"},
  volc:{label:"火山引擎 · 豆包语音合成 V3",baseURL:"https://openspeech.bytedance.com",model:"seed-tts-2.0",language:"zh-CN"},
};
export function SpeechFields({value,onChange,applyPreset}) {
  const protocol=value.protocol||"compatible";
  const patch=changes=>onChange({...value,...changes});
  return <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-secondary-text">
    <label>语音协议<Choice aria-label="语音协议" value={protocol} onChange={e=>{
      const key=e.target.value, preset=presets[key];
      patch({protocol:key,language:preset.language,appId:"",speed:false}); applyPreset(preset);
    }}>{Object.entries(presets).map(([key,p])=><option key={key} value={key}>{p.label}</option>)}</Choice></label>
    <label>语言（BCP 47）<input value={value.language??"zh-CN"} maxLength={24} onChange={e=>patch({language:e.target.value})}/></label>
    <label>服务区域<input maxLength={60} value={value.region||""} onChange={e=>patch({region:e.target.value})}/></label>
    <label>版本<input maxLength={48} value={value.version||""} onChange={e=>patch({version:e.target.value})}/></label>
    <label>适用场景<input maxLength={100} placeholder="讲解、故事、产品展示" value={value.scenarios||""} onChange={e=>patch({scenarios:e.target.value})}/></label>
    <label>级别<Choice aria-label="级别" value={value.tier||"standard"} onChange={e=>patch({tier:e.target.value})}><option value="standard">标准</option><option value="premium">高品质</option></Choice></label>
    <label>默认音色<Choice aria-label="默认音色" value={value.defaultVoice||""} onChange={e=>patch({defaultVoice:e.target.value})}><option value="">列表第一项</option>{value.voices?.filter(v=>!v.hidden).map(v=><option value={v.id} key={v.id}>{v.label}</option>)}</Choice></label>
    <label>每段最多字符<input type="number" min={1} max={400} value={value.textLimit??400} onChange={e=>patch({textLimit:Number(e.target.value)})}/></label>
    <label>灰度比例（账号 %）<input type="number" min={0} max={100} step={1} value={value.rollout??100} onChange={e=>patch({rollout:Number(e.target.value)})}/></label>
    <label>通道并发上限<input type="number" min={1} max={32} value={value.concurrency??2} onChange={e=>patch({concurrency:Number(e.target.value)})}/></label>
    <label>每日请求上限（0 不限）<input type="number" min={0} max={1000000} value={value.dailyRequests??0} onChange={e=>patch({dailyRequests:Number(e.target.value)})}/></label>
    <label>每日字符上限（0 不限）<input type="number" min={0} max={100000000} value={value.dailyCharacters??0} onChange={e=>patch({dailyCharacters:Number(e.target.value)})}/></label>
    <label>音色组标识<input maxLength={96} value={value.identity||""} onChange={e=>patch({identity:e.target.value})}/></label>
    <label>数据处理范围<input maxLength={100} value={value.dataScope||""} onChange={e=>patch({dataScope:e.target.value})}/></label>
    <label>同音色备用通道内部名<input maxLength={128} value={value.backup||""} onChange={e=>patch({backup:e.target.value})}/></label>
    <p className="md:col-span-3">按 UTC 日统计已准入的调用（含试音与失败），不代表用户扣费。只有已验收且音色组、版本、协议、模型、地区、数据处理范围、音色 ID 和积分一致时才允许用户选择备用。超时或已提交后不重发。</p>
    <label>动画旁白积分规则<Choice aria-label="动画旁白积分规则" value={value.meter?.unit||"clip"} onChange={e=>patch({meter:e.target.value==="clip"?undefined:{unit:e.target.value,rate:value.meter?.rate || 1}})}>
      <option value="clip">按段固定</option><option value="characters">按实际字符</option><option value="seconds">按实录时长</option>
    </Choice></label>
    {value.meter && <label>{value.meter.unit==="characters"?"每 100 字":"每 10 秒"}积分<input type="number" min={1} max={100000} value={value.meter.rate} onChange={e=>patch({meter:{...value.meter,rate:Number(e.target.value)}})}/></label>}
    {value.meter && <p>逐段按实际比例向上取整，使用通道的每次请求积分作为单段上限。仅在支持用量结算的动画导演与声音中心显示，不进入固定单价工具。</p>}
    <label>供应商单价（美元，留空为未记录）<input type="number" step="any" min={0} max={10000} value={value.supplierUSD??""} onChange={e=>patch({supplierUSD:e.target.value===""?undefined:Number(e.target.value)})}/></label>
    <label>供应商成本单位<Choice aria-label="成本单位" value={value.supplierUnit||"clip"} onChange={e=>patch({supplierUnit:e.target.value})}><option value="clip">每段</option><option value="thousandCharacters">每千字符</option><option value="minute">每分钟音频</option></Choice></label>
    <label>超时（秒）<input type="number" min={5} max={120} value={value.timeout??90} onChange={e=>patch({timeout:Number(e.target.value)})}/></label>
    <label><input type="checkbox" checked={!!value.speed} onChange={e=>patch({speed:e.target.checked})}/> 支持语速调节</label>
    {protocol==="volc" && <label>App ID（旧版鉴权）<input value={value.appId||""} maxLength={80} onChange={e=>patch({appId:e.target.value})}/></label>}
    <p className="md:col-span-3">{protocol==="google"?"将服务账号 JSON 填入密钥栏，音色 ID 填对应语言的完整 voice name。合成只发送文本、语言、音色与语速。":protocol==="volc"?"模型名填写已开通的资源 ID。新版填 API Key；旧版填 App ID 和 Access Key。音色必须属于同一资源。":protocol==="kokoro"?"使用独立部署的语音服务地址和服务令牌；Web 服务器不加载模型。":"接口需支持 /v1/audio/speech 并返回真实 MP3。"} 更换协议或地址请一并更换密钥。</p>
  </div>;
}

export function SpeechChecks({provider:p,busy,probe,onPatch}) {
  const [heard,setHeard]=useState({});
  const checks=p.config.speechProofs || [];
  const visible=p.config.voiceOptions.voices.filter(v=>!v.hidden);
  return <section className="space-y-3 border-t border-divider pt-4 text-xs" onPlayCapture={e=>{
    for (const node of e.currentTarget.querySelectorAll("audio")) if (node!==e.target) node.pause();
  }}>
    {p.config.speechRollback && <button type="button" disabled={busy} className="text-primary" onClick={()=>onPatch(p.id,{rollbackSpeech:p.updatedAt},"已恢复音色和计价配置。请复核样音后重新启用。")}>回滚音色配置与计价至 {new Date(p.config.speechRollback.at).toLocaleString()} · {p.config.speechRollback.creditCost} 积分上限（不回滚密钥或地址，立即停用待复核）</button>}
    <p>内部名：{p.name} · 今日准入 {p.speechUsage?.requests ?? 0} 次，{p.speechUsage?.characters ?? 0} 字符</p>
    <h3 className="font-bold">上架检查 · {visible.filter(v=>checks.some(c=>c.approved && c.voice===v.id)).length}/{visible.length} 个可见音色已验收</h3>
    <p className="text-secondary-text">先保存配置。每个音色生成一次短句，会产生供应商费用。播放后核对人声、专名和尾音；所有可见音色通过后再启用。改动关键配置会自动下架并要求重测。</p>
    <p>试音成本：{p.config.voiceOptions.supplierUSD==null?"未配置供应商成本，实际费用请核对供应商账单":`USD ${p.config.voiceOptions.supplierUSD} / ${{minute:"分钟音频",thousandCharacters:"千字符"}[p.config.voiceOptions.supplierUnit] || "段"}`}。试音不扣普通用户积分。</p>
    {p.config.voiceOptions.voices.map(v=>{
      const item=checks.find(c=>c.voice===v.id);
      return <div key={v.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-divider p-3">
        <b>{v.label}</b><span>{v.id}{v.hidden?" · 未上架":""}</span>
        {!p.isActive && <button className="text-primary" type="button" disabled={busy} onClick={()=>probe(p,v.id)}>{item?"重新合成（付费）":"合成试音（付费）"}</button>}
        {item && <><audio className="h-9 max-w-full" controls preload="none" src={item.src} onEnded={e=>{
            const audio=e.currentTarget,played=audio.played;
            const full=played.length===1 && played.start(0)<.12 && played.end(0)>=item.duration-.12 && !audio.muted && audio.volume>0;
            setHeard(old=>({...old,[item.id]:full}));
          }}/>
          <span>{item.characters} 字 · {item.duration.toFixed(2)} 秒 · {Math.ceil(item.bytes/1024)} KB · 耗时 {item.elapsedMs} ms</span>
          <small>MP3 · {item.sampleRate?`${item.sampleRate} Hz / ${item.channels} 声道`:"历史采样率未知"} · {item.timing==="sentence"?"逐句时间戳":item.timing==="pause"?"按停顿估计":"无逐句时间戳"}{item.activeSeconds>0?` · 有声约 ${item.activeSeconds.toFixed(2)}s`:""}</small>
          <small className="break-all">{item.hashed?"含 SHA-256 校验":"历史样音仅有长度记录"} · 估算成本 {item.costUsd==null?"未记录":`USD ${item.costUsd.toFixed(6)}`} · 上游请求 {item.requestId || "未记录"}</small>
          {item.approved ? <b>已验收</b> : <button type="button" className="text-primary disabled:opacity-40" disabled={busy || !heard[item.id]} onClick={()=>probe(p,v.id,item.id)}>听完并确认合格</button>}</>}
      </div>;
    })}
    {p.isActive && <button type="button" disabled={busy || p.config.studioDefault} onClick={()=>onPatch(p.id,{studioDefault:true},"已设为默认旁白")} className="text-primary">{p.config.studioDefault?"当前默认旁白":"设为默认旁白"}</button>}
  </section>;
}
