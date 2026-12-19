"use client";

import {useEffect,useState} from "react";
import {useLocale} from "next-intl";
import {useAdminReason} from "@/hooks/useAdminReason";
import {api} from "@/lib/client-api";
import {DOUBAO_TTS} from "@/lib/studio/doubao-speech";
import {COSY_MODELS} from "@/lib/studio/cosyvoice";
import {rateLabel} from "@/lib/video/speech-selection";

const control="min-w-0 w-full rounded-lg border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text";
const limits=[
  ["limit","本站音色总上限",1,1000],["perUser","每人可保存音色",1,1000],
  ["daily","每人每日提交次数",1,100],["credits","每段配音积分",0,1000000],
];

function PersonalRouting({settings,enabled,busy,save}) {
  const {configured,used,invalid,...saved}=settings;
  const [form,set]=useState({...saved,apiKey:""});
  const [probe,result]=useState(""),[testing,test]=useState(false);
  const ali=form.mode==="aliyun";
  function edit(name,value) {
    result("");
    // Leaving the Alibaba form must not silently submit hidden drafts.
    set(old=>name==="mode" && value!=="aliyun"?{...saved,mode:value,apiKey:""}:{...old,[name]:value});
  }
  const ready=form.workspace && (form.apiKey.trim() || configured && form.workspace===saved.workspace);
  async function check() {
    if (testing) return;
    test(true);result("");
    try {
      const {count}=await api("/api/admin/voice-library",{method:"POST",body:form,timeoutMs:40000});
      result("连接成功，当前业务空间查到 "+count+" 个音色。账号配额由多个模型共享。");
    } catch {result("未能查询音色。请核对北京地域、业务空间 ID、API Key 和访问权限。");}
    finally {test(false);}
  }
  const status=saved.mode==="aliyun"?"阿里云百炼 · "+(saved.model===COSY_MODELS[0]?"3.5 Plus":"3.5 Flash"):
    saved.mode==="volc"?"沿用火山设置":"暂停新建";
  return <section className="min-w-0 rounded-2xl border border-divider bg-bg-card p-4 text-xs leading-5 text-secondary-text">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-medium text-primary-text">个人音色</h2>
      <span>当前新建通道 · {status}</span>
    </div>
    {invalid?<p role="alert">配置读取失败，已暂停新建。请核对个人音色配置。</p>:
    <form className="mt-3" onSubmit={e=>{e.preventDefault();if (!busy && !testing) save(form);}}>
      <fieldset disabled={busy || testing} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1">新建音色使用
            <select className={control} value={form.mode} onChange={e=>edit("mode",e.target.value)}>
              <option value="volc">沿用火山复刻设置</option>
              <option value="aliyun">阿里云百炼 · 北京</option>
              <option value="paused">暂停新建，保留已有音色</option>
            </select>
          </label>
          {ali && <label className="grid min-w-0 gap-1">复刻与合成模型
            <select className={control} value={form.model} onChange={e=>edit("model",e.target.value)}>
              <option value={COSY_MODELS[0]}>CosyVoice 3.5 Plus</option>
              <option value={COSY_MODELS[1]}>CosyVoice 3.5 Flash</option>
            </select>
          </label>}
        </div>
        {ali && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1">百炼业务空间 ID
              <input className={control} required readOnly={!!used} placeholder="填写北京地域的业务空间 ID" value={form.workspace}
                pattern="[a-z0-9](?:[a-z0-9]|-){0,61}[a-z0-9]" title="请填写业务空间 ID，无需填写域名" onChange={e=>edit("workspace",e.target.value.trim())}/>
            </label>
            <label className="grid min-w-0 gap-1">API Key
              <input type="password" autoComplete="new-password" maxLength={512} required={!configured || form.workspace!==saved.workspace}
                className={control} placeholder={configured?"已加密保存，留空不变":"填写该业务空间的 API Key"} value={form.apiKey} onChange={e=>edit("apiKey",e.target.value.trim())}/>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="rounded-lg border border-divider px-3 py-1.5 text-primary-text disabled:opacity-50" type="button" disabled={!ready} onClick={check}>{testing?"查询中…":"测试连接并查询音色"}</button>
            <span role="status">{probe || "仅查询列表，不创建音色或合成语音。"}</span>
          </div>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            {limits.map(([name,label,min,max])=><label key={name} className="grid min-w-0 gap-1">{label}
              <input className={control} type="number" required min={min} max={max} step="1" value={form[name]}
                onChange={e=>edit(name,e.target.value===""?"":Number(e.target.value))}/>
            </label>)}
          </div>
          <p>本站已占用 {used??"未知"} / {saved.limit} 个名额。百炼账号共享 1,000 个名额，其他业务也可能占用。复刻后合成试听样音会产生供应商费用，用户保存和回听样音免费。用新文稿试配和正式配音按段扣积分。</p>
          {used>0 && <p>已有音色绑定当前业务空间。更换密钥时请使用同一空间，已绑定的音色仍用原模型合成。</p>}
          {used>=form.limit*.8 && form.limit>0 && <p role="alert" className="text-primary">本站占用已达到所设上限的 80% 或以上，请留意剩余名额。</p>}
        </>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={ali && !enabled} className="rounded-xl bg-primary px-3 py-2 text-primary-btn-text disabled:opacity-40">保存个人音色设置</button>
          <span>切换通道只影响新建音色。系统旁白和已合成的录音保持不变。</span>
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
    <summary className="cursor-pointer"><strong className="mr-3 text-sm font-medium text-primary-text">{data.cosy?"火山音色复刻":"音色复刻"}</strong>{status}</summary>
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
        </> : <p>关闭后暂停新建和使用个人音色。已有录音、视频和账号绑定会保留。关闭不会取消火山侧的订阅。</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={invalid || (unavailable && mode!=="off")} className="rounded-xl bg-primary px-3 py-2 text-primary-btn-text disabled:opacity-40"
            onClick={()=>save({id:channel.id,channelRevision:channel.revision,revision:setup.revision,mode,
              limit:paid?Number(limit):setup.limit,slots:mode==="prepaid"?slots:[],confirmCharges:paid && consent})}>保存复刻设置</button>
          <span>{data.cosy && data.cosy.mode!=="volc"?"当前不通过火山新建音色。关闭火山复刻会暂停使用已有火山个人音色。":"保存立即生效。用户可在「音色 → 我的音色 → 录制与复刻」录制本人声音。"}</span>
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
        error.code==="VOICE_NOT_CONFIGURED"?"请检查语音合成工具、通道密钥和业务空间。":"复刻设置保存失败，请刷新核对。");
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
    {data?.cosy && <PersonalRouting settings={data.cosy} enabled={data.enabled} busy={busy} save={saveCloning}/>}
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
