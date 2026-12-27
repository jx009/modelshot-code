"use client";

import {useState} from "react";
import {useLocale} from "next-intl";
import {DOUBAO_TTS,doubaoPreset,isDoubaoChannel} from "@/lib/studio/doubao-speech";
import {DEFAULT_VOICE_SAMPLE} from "@/lib/video/speech-selection";
import {DEFAULT_VIDEO_CONCURRENCY} from "@/lib/video/concurrency";
import {Choice} from "@/components/animation/DirectorControls";

export function SpeechFields({value,onChange,applyPreset}) {
  const protocol=value.protocol||"compatible";
  const managed=Object.hasOwn(DOUBAO_TTS,protocol);
  const patch=changes=>onChange({...value,...changes});
  return <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-secondary-text">
    <label>语音合成版本<Choice aria-label="语音合成版本" value={protocol} onChange={e=>{
      const key=e.target.value;
      if (!Object.hasOwn(DOUBAO_TTS,key) || key===protocol) return;
      if (!window.confirm("切换版本会替换当前表单的音色列表，保存后必须重新听审。建议分别新增两个通道，保留已上架配置。")) return;
      onChange({...doubaoPreset(key),meter:value.meter}); applyPreset(DOUBAO_TTS[key]);
    }}>{!managed && <option value={protocol} disabled>历史通道 · 不用于视频旁白</option>}
      {Object.entries(DOUBAO_TTS).map(([key,p])=><option key={key} value={key}>{p.label}</option>)}</Choice></label>
    <label>语言（BCP 47）<input value={value.language??"zh-CN"} maxLength={24} onChange={e=>patch({language:e.target.value})}/></label>
    <label>服务区域<input maxLength={60} value={value.region||""} onChange={e=>patch({region:e.target.value})}/></label>
    <label>配置版本备注（修改需重审）<input maxLength={48} value={value.version||""} onChange={e=>patch({version:e.target.value})}/></label>
    <label>适用场景<input maxLength={100} placeholder="讲解、故事、产品展示" value={value.scenarios||""} onChange={e=>patch({scenarios:e.target.value})}/></label>
    <label>级别<Choice aria-label="级别" value={value.tier||"standard"} onChange={e=>patch({tier:e.target.value})}><option value="standard">标准</option><option value="premium">高品质</option></Choice></label>
    <label>默认音色<Choice aria-label="默认音色" value={value.defaultVoice||""} onChange={e=>patch({defaultVoice:e.target.value})}><option value="">第一项可见音色</option>{value.voices?.filter(v=>!v.hidden).map(v=><option value={v.id} key={v.id}>{v.label}</option>)}</Choice></label>
    {managed && <label>英文默认音色<Choice aria-label="英文默认音色" value={value.englishVoice||""} onChange={e=>patch({englishVoice:e.target.value})}><option value="">沿用默认音色</option>{value.voices?.filter(v=>!v.hidden).map(v=><option value={v.id} key={v.id}>{v.label}</option>)}</Choice></label>}
    <label>每段最多字符<input type="number" min={1} max={400} value={value.textLimit??400} onChange={e=>patch({textLimit:Number(e.target.value)})}/></label>
    <label>灰度比例（账号 %）<input type="number" min={0} max={100} step={1} value={value.rollout??100} onChange={e=>patch({rollout:Number(e.target.value)})}/></label>
    <label>通道并发上限<input type="number" min={1} max={32} value={value.concurrency??DEFAULT_VIDEO_CONCURRENCY} onChange={e=>patch({concurrency:Number(e.target.value)})}/></label>
    <label>每日请求上限（0 不限）<input type="number" min={0} max={1000000} value={value.dailyRequests??0} onChange={e=>patch({dailyRequests:Number(e.target.value)})}/></label>
    <label>每日字符上限（0 不限）<input type="number" min={0} max={100000000} value={value.dailyCharacters??0} onChange={e=>patch({dailyCharacters:Number(e.target.value)})}/></label>
    <label>音色组标识<input maxLength={96} value={value.identity||""} onChange={e=>patch({identity:e.target.value})}/></label>
    <label>数据处理范围<input maxLength={100} value={value.dataScope||""} onChange={e=>patch({dataScope:e.target.value})}/></label>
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
    <p className="md:col-span-3">使用豆包语音 API Key。两个版本需分别保存、听审。预置音色只勾选前两项，可展开下方列表调整。用户只看到「视频旁白与音色」中指定的通道。更换协议请重新填写密钥。</p>
  </div>;
}

export function SpeechChecks({provider:p,busy,probe,onPatch}) {
  const locale=useLocale();
  const [heard,setHeard]=useState({});
  if (!isDoubaoChannel(p.config)) return <p className="text-xs text-secondary-text">历史通道不用于视频旁白。请新增豆包语音 3.0 或 2.0，并重新听审。</p>;
  const checks=p.config.speechProofs || [];
  const visible=p.config.voiceOptions.voices.filter(v=>!v.hidden);
  const updated=visible.filter(v=>checks.some(c=>c.voice===v.id && c.approved && c.sampleText===DEFAULT_VOICE_SAMPLE)).length;
  return <section className="space-y-3 border-t border-divider pt-4 text-xs" onPlayCapture={e=>{
    for (const node of e.currentTarget.querySelectorAll("audio")) if (node!==e.target) node.pause();
  }}>
    {p.config.speechRollback && !p.config.studioDefault && <button type="button" disabled={busy} className="text-primary" onClick={()=>onPatch(p.id,{rollbackSpeech:p.updatedAt},"已恢复音色和计价配置。请复核样音后重新启用。")}>回滚音色配置与计价至 {new Date(p.config.speechRollback.at).toLocaleString()} · {p.config.speechRollback.creditCost} 积分上限（不回滚密钥或地址，立即停用待复核）</button>}
    <p>内部名：{p.name} · 今日准入 {p.speechUsage?.requests ?? 0} 次，{p.speechUsage?.characters ?? 0} 字符</p>
    <h3 className="font-bold">新版样音已验收 · {updated} / {visible.length} 个可见音色</h3>
    <p>试听文案「{DEFAULT_VOICE_SAMPLE}」</p>
    {!p.isActive && <p className="text-secondary-text">先保存配置，逐个合成并完整试听，核对品牌名和尾音。所有可见音色验收后再启用。</p>}
    {p.isActive && updated<visible.length && <p className="text-secondary-text">旧版录音仍可试听。逐个点击「合成新版」，完整听完后点击「验收并替换」，无需停用通道。</p>}
    <p>合成试音会产生供应商费用，{p.config.voiceOptions.supplierUSD==null?"未配置供应商成本，实际费用请核对供应商账单":`USD ${p.config.voiceOptions.supplierUSD} / ${{minute:"分钟音频",thousandCharacters:"千字符"}[p.config.voiceOptions.supplierUnit] || "段"}`}。试音不扣普通用户积分。</p>
    {p.config.voiceOptions.voices.map(v=>{
      const current=checks.find(c=>c.voice===v.id && c.approved);
      const draft=checks.find(c=>c.voice===v.id && !c.approved);
      const latest=draft || current;
      const canReplace=p.isActive && !v.hidden && current && current.sampleText!==DEFAULT_VOICE_SAMPLE;
      return <div key={v.id} className="space-y-2 rounded-xl border border-divider p-3">
        <div className="flex flex-wrap items-center gap-2">
          <b>{v.label}</b><span className="break-all text-secondary-text">{v.id}{v.hidden?" · 未上架":""}</span>
          {(!p.isActive || canReplace) && <button className="ml-auto text-primary disabled:opacity-40" type="button" disabled={busy}
            onClick={()=>probe(p,v.id,undefined,canReplace?latest.id:undefined)}>
            {!latest?"合成试音":latest.sampleText===DEFAULT_VOICE_SAMPLE?"重新合成":"合成新版"}（付费）
          </button>}
        </div>
        {[current,draft].filter(Boolean).map(item=><div key={item.id} className="flex flex-wrap items-center gap-2 border-t border-divider pt-2">
          <span className={item.approved?"text-secondary-text":"text-primary"}>
            {item.sampleText!==DEFAULT_VOICE_SAMPLE?"旧版样音":item.approved?"新版样音":"新版待验收"}
            {item.approved && p.isActive && p.config.studioDefault && !v.hidden?" · 线上播放":""}
          </span>
          <audio aria-label={`${v.label} · ${item.approved?"已验收":"待验收"}`} className="h-9 max-w-full" controls preload="none" src={item.src} onEnded={e=>{
            const audio=e.currentTarget,played=audio.played;
            const full=played.length===1 && played.start(0)<.12 && played.end(0)>=item.duration-.12 && !audio.muted && audio.volume>0;
            setHeard(old=>({...old,[item.id]:full}));
          }}/>
          {item.approved ? <b>已验收</b> : item.sampleText===DEFAULT_VOICE_SAMPLE &&
            <button type="button" className="text-primary disabled:opacity-40" disabled={busy || !heard[item.id]} onClick={()=>probe(p,v.id,item.id)}>
              {current?"验收并替换":"听完并确认合格"}
            </button>}
          <span>{item.characters} 字 · {item.duration.toFixed(2)} 秒 · {Math.ceil(item.bytes/1024)} KB · 耗时 {item.elapsedMs} ms</span>
          <small>MP3 · {item.sampleRate?`${item.sampleRate} Hz / ${item.channels} 声道`:"历史采样率未知"} · {item.timing==="sentence"?"逐句时间戳":item.timing==="pause"?"按停顿估计":"无逐句时间戳"}{item.activeSeconds>0?` · 有声约 ${item.activeSeconds.toFixed(2)}s`:""}</small>
          <small className="break-all">{item.hashed?"含 SHA-256 校验":"历史样音仅有长度记录"} · 估算成本 {item.costUsd==null?"未记录":`USD ${item.costUsd.toFixed(6)}`} · 上游请求 {item.requestId || "未记录"}</small>
        </div>)}
      </div>;
    })}
    <a className="text-primary" href={`/${locale}/admin/voice-library`}>前往「视频旁白与音色」切换通道、查看音色复刻配置 →</a>
  </section>;
}
