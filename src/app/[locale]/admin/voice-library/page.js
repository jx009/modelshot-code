"use client";

import {useEffect,useState} from "react";
import {useLocale} from "next-intl";
import {useAdminReason} from "@/hooks/useAdminReason";
import {api} from "@/lib/client-api";
import {DOUBAO_TTS} from "@/lib/studio/doubao-speech";
import {SEED_AUDIO_MODEL} from "@/lib/studio/voice-plans";
import {rateLabel} from "@/lib/video/speech-selection";

const control="min-w-0 w-full rounded-lg border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text";
function PersonalRouting({settings,enabled,busy,save,cloning,channel}) {
  const {configured,invalid,...saved}=settings;
  const [form,set]=useState({...saved,apiKey:""});
  const edit=(name,value)=>set(old=>({...old,[name]:value}));
  const number=name=>({type:"number",className:control,min:1,step:1,value:form[name]??"",
    onChange:e=>edit(name,e.target.value===""?null:Number(e.target.value))});
  const available=cloning?.free>0 && enabled && channel?.ready && channel?.rollout;
  return <section className="min-w-0 rounded-2xl border border-divider bg-bg-card p-4 text-xs leading-5 text-secondary-text">
    <h2 className="text-sm font-medium text-primary-text">个人音色与计费</h2>
    {invalid?<p role="alert">配置读取失败，已暂停新建。请检查个人音色配置。</p>:
    <form className="mt-3" onSubmit={e=>{e.preventDefault();if (!busy) save(form);}}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <h3 className="text-sm font-medium text-primary-text">专属音色 · 一次性复刻</h3>
            <label className="grid min-w-0 gap-1">复刻积分 / 个
              <input {...number("slotCredits")} max={1000000} placeholder="留空暂停新购，保留已购音色"/>
            </label>
            <p>用户确认后扣一次积分，复刻失败原路退回。后续试配和配音按{channel?"「"+channel.name+"」的价格收取，当前为 "+rateLabel(channel,true):"指定的火山旁白通道收费"}。</p>
            {!available && <p className="text-primary">请在下方「火山音色复刻」中配置可用槽位。</p>}
          </div>
          <div className="min-w-0 space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium text-primary-text">
              <input type="checkbox" checked={form.referenceEnabled} disabled={!enabled && !form.referenceEnabled}
                onChange={e=>set(old=>({...old,referenceEnabled:e.target.checked,apiKey:""}))}/>
              启用按分钟配音 · Seed Audio 1.5
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1">配音积分 / 分钟<input {...number("minuteCredits")} required max={100000}/></label>
              <label className="grid min-w-0 gap-1">每人可存录音数<input {...number("perUser")} required max={100}/></label>
            </div>
            {form.referenceEnabled && <label className="grid min-w-0 gap-1">火山方舟 API Key
              <input type="password" autoComplete="new-password" maxLength={512} required={!configured}
                className={control} placeholder={configured?"已加密保存，留空不变":"填写已开通模型的方舟密钥"} value={form.apiKey} onChange={e=>edit("apiKey",e.target.value.trim())}/>
            </label>}
            <p className="break-words">免费保存录音，无需槽位。新配音按模型原始输出时长计费，同一版本累计后向上取整到 1 积分。单独试听独立结算。</p>
            <p className="break-words">{SEED_AUDIO_MODEL} · 参考音频成本约 1 元 / 分钟。关闭后保留录音并暂停使用。</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-3">
          <button type="submit" className="rounded-xl bg-primary px-3 py-2 text-primary-btn-text disabled:opacity-40">保存个人音色设置</button>
          <span>原百炼音色已停止新合成。原有视频和录音可继续播放，切换方案需重新录制。</span>
        </div>
      </fieldset>
    </form>}
  </section>;
}

function VoiceCloning({data,busy,save}) {
  const channel=data.channels.find(item=>item.selected);
  const setup=data.cloning;
  const [mode,choose]=useState(setup?.mode || "off");
  const [limit,setLimit]=useState(String(setup?.limit || 1));
  const [ids,edit]=useState("");
  const [consent,confirm]=useState(false);
  const slots=[...new Set(ids.split(/[\s,，]+/).filter(Boolean))];
  const paid=mode==="postpaid";
  const invalid=paid ? !consent || !Number.isInteger(Number(limit)) || Number(limit)<1 || Number(limit)>1000000 :
    mode==="prepaid" && ((!slots.length && !setup?.prepaid) || slots.length>1000 || slots.some(id=>!/^S_[a-zA-Z0-9_-]{1,62}$/.test(id)));
  const unavailable=!data.enabled || !channel?.ready || !channel.rollout;
  let status;
  if (!channel || !setup) status="先在下方指定视频旁白通道";
  else if (setup.legacyAuth) status="当前通道使用旧版 App ID，请切换到 API Key 通道";
  else if (setup.invalid) status="复刻配置异常，已暂停个人音色。请核对数据库中的复刻配置。";
  else if (unavailable) status="请检查语音合成工具、密钥、样音审核和开放比例";
  else if (setup.mode==="off") status="未启用";
  else if (setup.free==null) status="槽位状态读取失败，请核对数据库迁移后刷新";
  else status=`${setup.mode==="postpaid"?"自动分配":"预付费"} · 剩余 ${setup.free} / ${setup.total} 个名额`;
  return <details className="rounded-2xl border border-divider bg-bg-card px-4 py-3 text-xs leading-5 text-secondary-text">
    <summary className="cursor-pointer"><strong className="mr-3 text-sm font-medium text-primary-text">火山音色复刻</strong>{status}</summary>
    {channel && setup && !setup.legacyAuth && !setup.invalid && <div className="mt-3 space-y-3 border-t border-divider pt-3">
      <p>使用当前旁白通道「{channel.name}」和已保存的 API Key。每个通道和模型版本单独管理复刻权限。</p>
      {setup.imported && <p>已识别旧配置中的 {setup.prepaid} 个预购音色。保存后由管理台接管，原有绑定保留。</p>}
      <fieldset disabled={busy} className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">分配方式
            <select aria-label="分配方式" className="rounded-lg border border-divider bg-bg-page px-3 py-2 text-primary-text" value={mode}
              onChange={event=>{choose(event.target.value);confirm(false);}}>
              <option value="off">关闭音色复刻</option>
              <option value="postpaid" disabled={unavailable}>自动分配 · 火山后付费</option>
              <option value="prepaid" disabled={unavailable}>导入已购音色 · 预付费</option>
            </select>
          </label>
          {paid && <label className="grid gap-1">本通道自动分配总上限
            <input className="w-40 rounded-lg border border-divider bg-bg-page px-3 py-2 text-primary-text" type="number" min={1} max={1000000}
              step={1} value={limit} onChange={event=>{setLimit(event.target.value);confirm(false);}}/>
          </label>}
        </div>
        {paid ? <>
          <p>请确认当前 API Key 所属项目已开通火山声音复刻和后付费音色服务。用户提交本人录音时自动分配 ID，原有预付费音色可继续使用。</p>
          <p>名额按本站分配记录统计，含已移除的音色。未调用合成接口的音色可能在 7 天后被火山清理。</p>
          <p>注册时生成的试听样音按字符计费。首次用新音色合成旁白或试配新稿时，火山还会收取音色槽位费。</p>
          <label className="flex items-start gap-2 text-primary-text">
            <input className="mt-1" type="checkbox" checked={consent} onChange={event=>confirm(event.target.checked)}/>
            我已了解费用，确认按上述名额上限开放后付费音色。
          </label>
        </> : mode==="prepaid" ? <>
          <label className="grid gap-1">追加专用音色 ID · 已配置 {setup.prepaid} 个
            <textarea rows={3} className="w-full rounded-lg border border-divider bg-bg-page px-3 py-2 font-mono text-primary-text"
              value={ids} onChange={event=>edit(event.target.value)} placeholder="粘贴已购 S_ 开头的 ID，用逗号或换行分隔"/>
          </label>
          <p>仅导入同一应用和模型版本下的专用空闲槽位。请勿填入公共音色。已有 ID 将自动去重，切换后暂停使用后付费音色。注册试听样音按字符计费。</p>
          {invalid && <p role="alert">请提供有效的预购音色 ID，单次最多导入 1000 个。</p>}
        </> : <p>关闭后暂停新建和使用专属音色。已有录音、视频和账号绑定会保留。关闭不会取消火山侧的订阅。</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={invalid || (unavailable && mode!=="off")} className="rounded-xl bg-primary px-3 py-2 text-primary-btn-text disabled:opacity-40"
            onClick={()=>save({id:channel.id,channelRevision:channel.revision,revision:setup.revision,mode,
              limit:paid?Number(limit):setup.limit,slots:mode==="prepaid"?slots:[],confirmCharges:paid && consent})}>保存复刻设置</button>
          <span>可用槽位和复刻积分均已配置后，用户即可购买专属音色。按分钟配音独立开放。</span>
        </div>
      </fieldset>
    </div>}
  </details>;
}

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
  async function saveCloning(input) {
    const approval=await reason.ask();
    if (!approval) return;
    lock(true);
    try {
      await api("/api/admin/voice-library",{method:"PATCH",key:approval.key,body:{...input,reason:approval.reason}});
      notify("复刻设置已保存。用户重新打开「我的音色」即可查看。");
      reload();
    } catch(error) {
      notify(error.code==="PROVIDER_CONFIGURATION_CHANGED"?"当前通道或复刻设置已变更，请刷新后重新确认。":
        error.code==="PERSONAL_VOICE_SLOTS_INVALID"?"请检查 ID 格式，专用槽位不能与公共音色重复。":
        error.code==="PERSONAL_VOICE_WORKSPACE_BOUND"?"已有音色绑定当前业务空间，无法切换。":
        error.code==="VOICE_NOT_CONFIGURED"?"请检查语音合成工具和所选通道的 API Key。":"复刻设置保存失败，请刷新核对。");
    } finally {lock(false);}
  }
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
        <p className="mt-2 text-xs text-secondary-text">系统旁白使用指定的火山通道。个人音色可单独设置，用户只需选择声音。</p></div>
      <div className="flex gap-4 items-center text-primary"><button disabled={busy} onClick={()=>{notify("");reload();}}>刷新</button>
        <a href={settings}>设置火山密钥、音色与价格 →</a></div>
    </header>
    {message && <p role="status">{message}</p>}
    {!data && !message && <p>正在读取配置…</p>}
    {data?.plans && <PersonalRouting settings={data.plans} cloning={data.cloning} channel={data.channels.find(c=>c.selected)} enabled={data.enabled} busy={busy} save={saveCloning}/>}
    {data && <VoiceCloning data={data} busy={busy} save={saveCloning}/>}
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
