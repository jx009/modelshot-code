"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { api, requestKey } from "@/lib/client-api";
import Modal from "@/components/ui/Modal";
import InviteRecords from "@/components/InviteRecords";

const errors = {
  INVITEE_NOT_FOUND:"找不到这个邮箱对应的账号。",
  INVITE_CYCLE:"不能邀请自己，或形成循环邀请。",
  INVITEE_ALREADY_BOUND:"该用户已有邀请人，不能重复绑定或换绑。",
  INVITE_DISABLED:"邀请活动已暂停。",
  NO_ELIGIBLE_REWARDS:"没有可以补发的订单，请检查奖励比例和订单状态。",
  INVALID_PAYOUT:"请输入有效金额，且不能超过当前待结算余额。",
  NO_PAYABLE_COMMISSION:"当前没有可结算的余额。",
  ADMIN_SCOPE_DENIED:"权限不足，或目标账号当前不可操作。",
  MULTI_INVITE_DENIED:"请先开启多邀请码并保存。",
  INVITE_CODE_TAKEN:"此邀请码已被使用。",
  INVALID_INPUT:"请检查填写的内容。",
  IDEMPOTENCY_CONFLICT:"操作内容发生变化，请刷新后重新核对。",
};
const sourceNames = { email_code:"邮箱验证码预绑定", email_signup:"注册提交时绑定", google:"Google 注册", admin:"管理员补绑" };
export const money = (value, currency) => new Intl.NumberFormat("zh-CN",{style:"currency",currency}).format(value);

function useMutation(onSaved) {
  const [message,setMessage] = useState(null);
  const [busy,setBusy] = useState(false);
  const last = useRef(null);
  const lock = useRef(false);
  async function submit(body, success, method = "PATCH") {
    if (lock.current) return;
    const payload = JSON.stringify(body);
    if (last.current?.payload !== payload) last.current = {payload,key:requestKey()};
    lock.current = true;
    setBusy(true); setMessage(null);
    try {
      const result = await api("/api/admin/commissions", {method,body,key:last.current.key});
      last.current = null;
      setMessage({text:result.replayed ? "该操作已完成，请查看最新记录。" : success(result)});
      onSaved();
      return result;
    } catch (error) {
      setMessage({error:true,text:errors[error.code] || "提交结果尚未确认，请重试同一操作或刷新核对。"});
    } finally { lock.current = false; setBusy(false); }
  }
  const feedback = message && <p role={message.error ? "alert" : "status"} className={message.error ? "ia-error" : "ia-ok"}>{message.text}</p>;
  return {busy, feedback, submit};
}

export function InviteSettings({ settings, canConfigure, onSaved }) {
  const {busy,feedback,submit} = useMutation(onSaved);
  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rate = name => Math.round(Number(fields.get(name))*100);
    submit({action:"settings",reason:"更新邀请活动配置",settings:{
      enabled:fields.has("enabled"), creditRateBps:rate("credits"), commissionRateBps:rate("cash"),
      validityDays:Number(fields.get("days")), description:fields.get("description"), shareText:fields.get("text"),
    }},()=>"邀请设置已保存，新规则从下一笔支付起生效。");
  }
  return <details className="ia-settings">
    <summary>邀请设置 <span>{settings.enabled ? "已开启" : "已暂停"} · 返积分 {settings.creditRateBps/100}% · 默认佣金 {settings.commissionRateBps/100}%</span></summary>
    {!canConfigure && <p>仅超级管理员可修改全局设置。</p>}
    <form onSubmit={save}>
      <fieldset disabled={busy || !canConfigure}>
        <label className="ia-check"><input type="checkbox" defaultChecked={settings.enabled} name="enabled"/>开放邀请绑定和新奖励</label>
        <p>暂停后不再绑定新用户或发放新奖励。历史记录、退款扣回和佣金结算保留。</p>
        <div className="ia-fields">
          <label>普通用户返积分（%）<input name="credits" type="number" min="0" max="100" required step="0.01" defaultValue={settings.creditRateBps/100}/></label>
          <label>流量手默认佣金（%）<input name="cash" type="number" min="0" max="100" required step="0.01" defaultValue={settings.commissionRateBps/100}/></label>
          <label>奖励有效天数（0 永久）<input name="days" type="number" min="0" max="3650" required defaultValue={settings.validityDays}/></label>
        </div>
        <label>邀请说明<textarea name="description" rows={3} maxLength={1500} placeholder="可选，显示在奖励规则下方，使用纯文本。" defaultValue={settings.description}/></label>
        <label>分享文案<textarea name="text" rows={3} maxLength={1000} defaultValue={settings.shareText} placeholder="留空使用默认文案，也可以写入包含 {{inviteUrl}} 的文案。"
          onChange={e=>e.target.setCustomValidity(e.target.value.trim() && !e.target.value.includes("{{inviteUrl}}") ? "请在文案中加入 {{inviteUrl}}，复制时会换成用户的邀请链接。" : "")}/></label>
        <p>复制时会将 {"{{inviteUrl}}"} 换成该用户选中的邀请链接。</p>
        {canConfigure && <button className="ia-primary">保存邀请设置</button>}
      </fieldset>
    </form>{feedback}
  </details>;
}

function AccountForm({ account:a, settings, onSaved }) {
  const {busy,feedback,submit} = useMutation(onSaved);
  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rate = fields.get("rate");
    submit({action:"account",agentId:a.id,reason:"更新邀请人配置",
      agentNote:fields.get("note").trim(),multiInviteCodeEnabled:fields.has("multi"),
      ...(a.role === "agent" ? {agentCommissionRate:rate ? Math.round(Number(rate)*100)/10000 : null} : {}),
    },()=>"已保存邀请人配置。");
  }
  return <form className="ia-block" onSubmit={save}>
    <h3>邀请人设置</h3>
    <div className="ia-fields">
      {a.role === "agent" && <label>个人佣金（%）<input type="number" min="0" max="100" step="0.01" name="rate"
        defaultValue={a.agentCommissionRate == null ? "" : Math.round(a.agentCommissionRate*10000)/100}
        placeholder={`留空使用默认 ${settings.commissionRateBps/100}%`}/></label>}
      <label>渠道备注<input type="text" name="note" maxLength={500} defaultValue={a.agentNote || ""} placeholder="合作方式或渠道名称"/></label>
    </div>
    <label className="ia-check"><input type="checkbox" name="multi" defaultChecked={a.multiInviteCodeEnabled}/>允许使用多个渠道邀请码</label>
    <p>关闭后渠道码停止接受新注册，主码和已绑定的好友不受影响。</p>
    <button disabled={busy} className="ia-primary">保存设置</button>{feedback}
  </form>;
}

function Codes({ agentId, onSaved, data }) {
  const {busy,feedback,submit} = useMutation(onSaved);
  function change(code,active) {
    return submit({agentId,action:"code",code,active,reason:"管理渠道邀请码"},()=>"渠道邀请码已更新。");
  }
  return <section className="ia-block"><h3>邀请码与注册人数</h3>
    {data.codes.map(row=><div className="ia-line" key={row.code}>
      <b>{row.code}</b><span>{row.primary ? "主码" : row.isActive ? "使用中" : "已停用"}</span><span>{row.count} 人</span>
      {row.managed && <button disabled={busy || !data.terms.enabled} onClick={()=>change(row.code,!row.isActive)}>{row.isActive ? "停用" : "启用"}</button>}
    </div>)}
    {data.multi && data.terms.enabled && <form className="ia-line" onSubmit={async event=>{
      event.preventDefault();
      const form = event.currentTarget;
      if (await change(form.elements.code.value)) form.reset();
    }}>
      <input name="code" aria-label="新渠道邀请码" placeholder="4–20 位字母或数字" required pattern="[a-zA-Z0-9]{4,20}" maxLength={20}/>
      <button disabled={busy}>新增渠道码</button>
    </form>}{feedback}
  </section>;
}

function BindForm({ agentId, onSaved }) {
  const {busy,feedback,submit} = useMutation(onSaved);
  const [backfill,setBackfill] = useState(false);
  async function bind(event) {
    event.preventDefault();
    const form = event.currentTarget, fields = new FormData(form);
    const result = await submit({action:"bind",agentId,email:fields.get("email").trim(),reason:fields.get("reason").trim(),backfill},
      r => (backfill ? `已核对邀请关系，补发 ${r.count} 笔奖励。` : "已补绑，之后的有效订单将开始计奖。") + (r.more ? "还有订单，请再次提交继续核对。" : ""));
    if (result && !result.more) { form.reset(); setBackfill(false); }
  }
  return <details className="ia-block"><summary>补绑好友与历史补发</summary>
    <p>仅可补绑尚未有邀请人的账号，操作将写入审计记录。默认从补绑后开始计奖。</p>
    <form onSubmit={bind}>
      <label>被邀请人邮箱<input name="email" type="email" maxLength={254} required/></label>
      <label>核对依据<input name="reason" placeholder="填写补绑或补发依据" minLength={3} maxLength={500} required/></label>
      <label className="ia-check"><input type="checkbox" checked={backfill} onChange={e=>setBackfill(e.target.checked)}/>同时补发历史订单奖励</label>
      {backfill && <p className="ia-warn">按当前身份、比例和有效期补发，每次最多 30 笔。已绑定给本人的好友也可单独补发。已计奖的订单将跳过。</p>}
      <button disabled={busy} className="ia-primary">{backfill ? "确认关系并补发" : "确认补绑"}</button>
    </form>{feedback}
  </details>;
}

function SettlementForm({ account, currency, onSaved }) {
  const {busy,feedback,submit} = useMutation(onSaved);
  const amount = account.pendingCommission;
  async function settle(event) {
    event.preventDefault();
    const form = event.currentTarget, fields = new FormData(form);
    const result = await submit({agentId:account.id,amountMinor:Math.round(Number(fields.get("amount"))*100),
      currency,remark:fields.get("remark").trim()},r=>`已登记 ${money(r.amount,currency)}，剩余 ${money(r.pendingAfter,currency)}。`,"POST");
    if (result) form.reset();
  }
  return <section className="ia-block">
    <h3>登记结算 · {currency.toUpperCase()}</h3>
    <p>待结算 {money(amount,currency)}，已结算 {money(account.settledCommission,currency)}。只记账，请在实际转账后登记。</p>
    {account.adjustment < 0 && <p>待结算已抵扣历史退款 {money(-account.adjustment,currency)}。</p>}
    {amount > 0 && <form onSubmit={settle}>
      <div className="ia-fields">
        <label>本次结算金额<input name="amount" type="number" min="0.01" step="0.01" max={amount} required placeholder={`最多 ${amount.toFixed(2)}`}/></label>
        <label>结算备注<input name="remark" minLength={3} maxLength={500} required placeholder="付款日期、凭证编号等"/></label>
      </div>
      <button disabled={busy} className="ia-primary">确认登记结算</button>
    </form>}{feedback}
  </section>;
}

export function InviteManagement({ account, settings, currency, onClose, onSaved }) {
  const [version,setVersion] = useState(0);
  const {data,error,reload} = useRemoteResource(`/api/admin/commissions?agentId=${encodeURIComponent(account.id)}&currency=${currency}`);
  function refresh() { setVersion(n=>n+1); reload(); onSaved(); }
  return <Modal label="邀请管理" className="ia ia-dialog" onClose={onClose}>
    <header><div><h2>{account.email || account.name}</h2><p>{account.role === "agent" ? "流量手" : "普通用户"} · 邀请 {account.inviteeCount} 人</p></div>
      <button onClick={onClose} aria-label="关闭"><X size={17}/></button>
    </header>
    <div className="ia-body">
      <section className="ia-block">
        <h3>该账号的邀请来源</h3>
        {account.inviterId ? <>
          <p>邀请人　{account.inviterEmail || account.inviterId}</p>
          <p>{sourceNames[account.inviteSource] || "历史绑定"}{account.inviteCodeUsed && " · " + account.inviteCodeUsed}{account.invitedAt && " · " + new Date(account.invitedAt).toLocaleString("zh-CN")}</p>
        </> : <p>该账号还没有绑定邀请人。如需补绑，请在邀请人的管理页填写此账号邮箱。</p>}
      </section>
      {account.status === "active" && <>
        {error && <button onClick={reload}>加载失败，重试</button>}
        {data && <Codes data={data} agentId={account.id} onSaved={refresh}/>}
        <AccountForm account={account} settings={settings} onSaved={refresh}/>
        {(account.role === "agent" || account.pendingCommission || account.settledCommission) ?
          <SettlementForm account={account} currency={currency} onSaved={refresh}/> : null}
        {settings.enabled && <BindForm agentId={account.id} onSaved={refresh}/>}
      </>}
      <InviteRecords zh currency={currency} agentId={account.id} refresh={version}/>
    </div>
  </Modal>;
}
