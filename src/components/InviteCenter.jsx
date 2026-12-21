"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, LoaderCircle, Pencil, RefreshCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { api } from "@/lib/client-api";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { useAuth } from "./auth/AuthProvider";
import InviteRecords from "./InviteRecords";
import Modal from "./ui/Modal";
import "./invite-center.css";

function InviteContent({ locale, zh }) {
  const t = (cn, en) => zh ? cn : en;
  const [currency, setCurrency] = useState(zh ? "cny" : "usd");
  const [selected, selectCode] = useState("");
  const [editor, setEditor] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState("");
  const [refresh, setRefresh] = useState(0);
  const { data, error, reload, refreshing } = useRemoteResource("/api/invite");
  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === "visible") { reload(); setRefresh(n => n+1); }
    };
    document.addEventListener("visibilitychange", refreshVisible);
    return () => document.removeEventListener("visibilitychange", refreshVisible);
  }, [reload]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  if (error) return <div className="ic-empty" role="alert">{t("邀请数据加载失败，请重试。","Could not load invite data.")}
    <button onClick={reload}>{t("重新加载","Retry")}</button></div>;
  if (!data) return <p className="ic-empty" role="status"><LoaderCircle className="animate-spin" size={18}/>{t("正在加载邀请数据","Loading invitations")}</p>;
  const {terms, codes, multi, inviteCode} = data;
  const s = { ...data.summary, ...data.balances?.[currency] };
  const active = codes.filter(row => row.isActive);
  const code = active.find(row => row.code === selected)?.code || inviteCode;
  const link = window.location.origin + "/" + locale + "/login?ref=" + encodeURIComponent(code);
  const text = (terms.shareText || t("来塔绘梦，和我一起创作图片和视频吧！{{inviteUrl}}","Create images and videos with me on 来塔绘梦! {{inviteUrl}}")).replaceAll("{{inviteUrl}}",link);
  const rate = terms.rateBps/100 + "%";
  const money = amount => new Intl.NumberFormat(zh ? "zh-CN" : "en-US", {style:"currency",currency}).format(amount);
  const validity = terms.validityDays ? t(`有效期 ${terms.validityDays} 天`, `Valid for ${terms.validityDays} days`) : t("永久有效","No expiry");
  const stats = [[t("邀请好友","Invited"),s.inviteeCount],[t("付费好友","Paying friends"),s.paidInviteeCount],
    [t("付费订单","Paid orders"),s.orderCount]];
  if (terms.cash) stats.push([t("待结算","Pending"),money(s.pendingCommission)],[t("已结算","Paid out"),money(s.settledCommission)]);
  else stats.push([t("累计奖励积分","Credits earned"),s.granted],[t("可用奖励积分","Available rewards"),s.availableCredits]);

  async function copy(kind) {
    try {
      await navigator.clipboard.writeText(kind === "link" ? link : text);
      setCopied(kind); setFeedback("");
    } catch { setFeedback(t("无法自动复制，请长按或选中上方链接手动复制。","Select the link above and copy it manually.")); }
  }
  async function save(action, value, enabled) {
    const next = value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(next)) { setFeedback(t("请填写 4 至 20 位英文字母或数字。","Use 4–20 letters or digits.")); return; }
    setSaving(true); setFeedback(""); setCopied("");
    try {
      await api("/api/invite", {method:"POST",body:{action,code:next,active:enabled}});
      selectCode(enabled === false ? "" : next);
      setEditor(""); reload(); setFeedback(t("邀请码已更新。","Invitation code updated."));
    } catch (err) {
      setFeedback(err.code === "INVITE_CODE_TAKEN" ? t("这个邀请码已被占用，请换一个。","That code is taken. Try another.")
        : err.status === 429 ? t("修改过于频繁，请稍后再试。","Too many changes. Try again later.") : t("保存失败，请刷新后再试。","Could not save. Refresh and retry."));
    } finally { setSaving(false); }
  }
  function edit(action) { setEditor(editor === action ? "" : action); setFeedback(""); }
  return <div className="ic-scroll">
    {terms.enabled ? <>
      <div className="ic-rule">
        {terms.cash ? <p>{t("好友每笔实付订单，你可获得 ","Earn ")}<strong>{rate}</strong>{t(" 佣金，按支付币种分别结算。"," commission on every paid order, settled by currency.")}</p>
          : <p>{t("好友每次充值，你可获得基础积分的 ","Earn ")}<strong>{rate}</strong>{t("，向下取整。"," of every friend's base credit purchase, rounded down. ")}{validity}{t("。",".")}</p>}
        <p>{t("仅通过链接新注册的好友可绑定。已绑定的好友再次购买也有奖励，退款会扣回对应奖励。","Only new signups through your link qualify. Repeat purchases count. Refunds reverse rewards.")}</p>
        {terms.description && <p>{terms.description}</p>}
      </div>
      <div className="ic-code-card">
        <div><span>{t("专属邀请码","Your code")}</span>
          {active.length > 1 ? <select aria-label={t("选择邀请码","Choose code")} value={code} onChange={e=>{selectCode(e.target.value);setCopied("");}}>
            {active.map(item=><option key={item.code}>{item.code}</option>)}</select> : <strong>{code}</strong>}
          <button className="ic-edit" onClick={() => edit("primary")}><Pencil size={13}/>{t("修改主码","Edit primary")}</button>
        </div>
        <div className="ic-share">
          <label htmlFor="ic-link">{t("邀请链接","Invitation link")}</label>
          <div className="ic-copy">
            <input id="ic-link" readOnly value={link} onFocus={e=>e.target.select()}/>
            <button onClick={()=>copy("link")}>{copied === "link" ? <Check size={15}/> : <Link2 size={15}/>}{copied === "link" ? t("已复制","Copied") : t("复制链接","Copy link")}</button>
          </div>
          <button className="ic-edit" onClick={()=>copy("text")}><Copy size={13}/>{copied === "text" ? t("分享文案已复制","Message copied") : t("复制分享文案和链接","Copy message with link")}</button>
        </div>
      </div>
      {multi && <div className="ic-codes">
        <div className="ic-between"><b>{t("渠道邀请码","Channel codes")}</b><button onClick={()=>edit("add")}>{t("新增邀请码","Add code")}</button></div>
        {codes.map(row => <div className="ic-code-row" key={row.code}>
          <b>{row.code}</b><span>{row.primary ? t("主码","Primary") : row.isActive ? t("使用中","Active") : t("已停用","Inactive")}</span>
          <span>{t(`${row.count} 人注册`, `${row.count} joined`)}</span>
          {row.managed && <button disabled={saving} onClick={()=>save("toggle",row.code,!row.isActive)}>{row.isActive ? t("停用","Disable") : t("启用","Enable")}</button>}
        </div>)}
      </div>}
      {editor && <form key={editor} className="ic-editor" onSubmit={e => {e.preventDefault(); save(editor,e.currentTarget.elements.code.value);}}>
        <label htmlFor="ic-newcode">{editor === "primary" ? t("修改主邀请码","Edit primary code") : t("新增渠道码","New channel code")}</label>
        <div className="ic-copy">
          <input id="ic-newcode" name="code" type="text" defaultValue={editor === "primary" ? inviteCode : ""} maxLength={20} placeholder={t("4–20 位字母或数字","4–20 letters or digits")} required/>
          <button disabled={saving}>{t("保存","Save")}</button>
          <button type="button" onClick={()=>edit(editor)}>{t("取消","Cancel")}</button>
        </div>
        {editor === "primary" && <p>{multi ? t("原主码会保留为渠道码。","The previous code stays active as a channel code.") : t("保存后旧主码将停止接受新注册，已有好友不受影响。","Your previous primary link will stop accepting new signups. Existing invites stay linked.")}</p>}
      </form>}
      {feedback && <p className="ic-feedback" role="status">{feedback}</p>}
    </> : <p className="ic-rule">{t("邀请活动已暂停，仍可查看历史记录。","Invitations are paused. Your records remain available.")}</p>}
    <div className="ic-between ic-overview">
      <h3>{t("邀请概览","Overview")}</h3>
      {data.showCash && <select aria-label={t("结算币种","Currency")} value={currency} onChange={e=>setCurrency(e.target.value)}>
        <option value="cny">{t("人民币","CNY")}</option><option value="usd">{t("美元","USD")}</option>
      </select>}
      <button disabled={refreshing} onClick={()=>{reload();setRefresh(n=>n+1);}}><RefreshCw className={refreshing ? "animate-spin" : ""} size={13}/>{t("刷新","Refresh")}</button>
    </div>
    <div className="ic-stats">{stats.map(([label,value],i)=><div key={label} data-accent={i===3 ? "" : undefined}><span>{label}</span><strong>{value}</strong></div>)}</div>
    {terms.cash && <p className="ic-feedback">{t("该币种好友实付合计（已扣退款） ","Net payments in this currency ")}{money(s.totalOrderAmount || 0)}</p>}
    {!terms.cash && data.showCash && <p className="ic-feedback">{t("历史佣金待结算 ","Previous commission due ")}{money(s.pendingCommission)} · {t("已结算 ","Paid ")}{money(s.settledCommission)}</p>}
    {s.adjustment < 0 && <p className="ic-feedback">{t("待结算已计入历史退款抵扣 ","Pending balance includes refund adjustments of ")}{money(s.adjustment)}</p>}
    <InviteRecords zh={zh} currency={currency} showCash={data.showCash} refresh={refresh}/>
  </div>;
}

export default function InviteCenter({ onClose, returnFocusRef }) {
  const locale = useLocale(), zh = locale === "zh", t = useTranslations("invite");
  const { data:session, status } = useSession();
  const auth = useAuth();
  return <Modal label={t("title")} className="ic-dialog" onClose={onClose} returnFocusRef={returnFocusRef}>
    <header className="ic-header"><h2>{t("title")}</h2><button className="ic-close" aria-label={zh ? "关闭" : "Close"} onClick={onClose}><X size={17}/></button></header>
    {status === "loading" ? <div className="ic-empty"><LoaderCircle className="animate-spin" size={18}/></div>
      : session?.user?.id ? <InviteContent key={session.user.id} locale={locale} zh={zh}/> :
        <div className="ic-empty"><button onClick={()=>{onClose();auth.open({callbackUrl:`/${locale}?panel=invite`});}}>{zh ? "登录后查看邀请中心" : "Sign in to view invites"}</button></div>}
  </Modal>;
}
