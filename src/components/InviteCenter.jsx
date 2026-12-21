"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Link2, LoaderCircle, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { api } from "@/lib/client-api";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { useAuth } from "./auth/AuthProvider";
import InviteRecords from "./InviteRecords";
import Modal from "./ui/Modal";
import "./invite-center.css";

function InviteOffer({ terms, zh }) {
  const t = (cn, en) => zh ? cn : en;
  const [expanded, setExpanded] = useState(false);
  const { cash, validityDays, rateBps } = terms;
  const validity = validityDays ? t(`有效期 ${validityDays} 天`, `Valid for ${validityDays} days`) : t("永久有效", "No expiry");
  return <>
    <div className="ic-offer">
      <h3><span>{t("邀请好友，赚取", "Earn")}</span>{" "}<span><strong>{rateBps / 100}%</strong>
        {cash ? t(" 佣金", " commission") : t(" 积分奖励", " in credits")}</span>
      </h3>
      <div className="ic-subline">
        <p>{cash
          ? t("按好友每笔订单的实付金额计算。", "Based on each friend's payment. ")
          : t("按好友每次充值的基础积分计算。", "Applies to base credits on every purchase. ")}
          <span>{cash ? t("分币种结算。","Settled by currency.") : t(`奖励${validity}。`, `${validity}.`)}</span>
        </p>
        <button className="ic-quiet" aria-expanded={expanded} aria-controls="ic-rules" onClick={() => setExpanded(!expanded)}>
          {t("奖励规则", "How it works")}<ChevronDown size={14}/>
        </button>
      </div>
    </div>
    <div id="ic-rules" className="ic-rules" hidden={!expanded}>
      <p>{t("好友需通过你的邀请链接注册。首次购买和后续复购都计入奖励。", "Only new signups through your link qualify. First and repeat purchases both count.")}</p>
      <p>{cash ? t("订单退款后，会扣回相应佣金。", "Refunds reverse the corresponding commission.")
        : t("每笔奖励积分向下取整，退款后会扣回相应积分。", "Credits are rounded down per order. Refunds reverse the corresponding credits.")}</p>
    </div>
  </>;
}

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
  const money = amount => new Intl.NumberFormat(zh ? "zh-CN" : "en-US", {style:"currency",currency}).format(amount);
  const stats = [[t("已邀好友","Invited"),s.inviteeCount],[t("付费好友","Paying friends"),s.paidInviteeCount],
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
  const codeEditor = editor && <form key={editor} className="ic-editor" onSubmit={e => {e.preventDefault(); save(editor,e.currentTarget.elements.code.value);}}>
    <label htmlFor="ic-newcode">{editor === "primary" ? t("修改主邀请码","Edit primary code") : t("新增渠道码","New channel code")}</label>
    <div className="ic-copy">
      <input id="ic-newcode" name="code" type="text" defaultValue={editor === "primary" ? inviteCode : ""} maxLength={20} placeholder={t("4–20 位字母或数字","4–20 letters or digits")} required/>
      <button className="ic-primary" disabled={saving}>{t("保存","Save")}</button>
      <button type="button" disabled={saving} onClick={()=>edit(editor)}>{t("取消","Cancel")}</button>
    </div>
    {editor === "primary" && <p>{multi ? t("原主码会保留为渠道码。","The previous code stays active as a channel code.") : t("保存后旧主码将停止接受新注册，已有好友不受影响。","Your previous primary link will stop accepting new signups. Existing invites stay linked.")}</p>}
    {feedback && <p className="ic-feedback" role="status">{feedback}</p>}
  </form>;
  return <div className="ic-scroll">
    {terms.enabled ? <>
      <section className="ic-ticket">
        <InviteOffer terms={terms} zh={zh}/>
        <div className="ic-sharing">
          <div className="ic-code">
            <div className="ic-label">
              {t("专属邀请码","Your code")}
              <button className="ic-quiet ic-edit" title={t("修改主码","Edit primary")} aria-expanded={editor === "primary"} onClick={() => edit("primary")}>
                <Pencil size={13}/><span className="sr-only">{t("修改主码","Edit primary")}</span>
              </button>
            </div>
            <div className="ic-code-value" data-long={code.length > 10 || undefined}>
              <strong aria-hidden={active.length > 1}>{code}</strong>
              {active.length > 1 && <>
                <ChevronDown size={16} aria-hidden="true"/>
                <select aria-label={t("选择邀请码","Choose code")} value={code} onChange={e=>{selectCode(e.target.value);setCopied("");}}>
                  {active.map(item=><option key={item.code}>{item.code}</option>)}
                </select>
              </>}
            </div>
          </div>
          <div className="ic-share">
            <label className="ic-label" htmlFor="ic-link">{t("邀请链接","Invitation link")}</label>
            <input id="ic-link" readOnly value={link} title={link} onFocus={e=>e.target.select()}/>
            <button className="ic-primary" onClick={()=>copy("link")} aria-live="polite">
              {copied === "link" ? <Check size={16}/> : <Link2 size={16}/>}
              {copied === "link" ? t("已复制","Copied") : t("复制链接","Copy link")}
            </button>
            <button className="ic-quiet ic-message" onClick={()=>copy("text")} aria-live="polite">
              {copied === "text" ? <Check size={14}/> : <Copy size={14}/>}
              {copied === "text" ? t("分享文案已复制","Message copied") : t("复制分享文案和链接","Copy message with link")}
            </button>
          </div>
        </div>
      </section>
      {editor === "primary" && codeEditor}
      {!editor && feedback && <p className="ic-feedback" role="status">{feedback}</p>}
      {terms.description && <p className="ic-description">{terms.description}</p>}
      {multi && <details className="ic-codes" onToggle={e=>{if (!e.currentTarget.open && editor === "add") edit("add");}}>
        <summary>{t("渠道邀请码","Channel codes")}<span>{codes.length}</span><ChevronDown size={15}/></summary>
        <button className="ic-quiet" onClick={()=>edit("add")} aria-expanded={editor === "add"}><Plus size={15}/>{t("新增邀请码","Add code")}</button>
        {editor === "add" && codeEditor}
        {codes.map(row => <div className="ic-code-row" key={row.code}>
          <b>{row.code}</b><span>{row.primary ? t("主码","Primary") : row.isActive ? t("使用中","Active") : t("已停用","Inactive")}</span>
          <span>{t(`${row.count} 人注册`, `${row.count} joined`)}</span>
          {row.managed && <button disabled={saving} onClick={()=>save("toggle",row.code,!row.isActive)}>{row.isActive ? t("停用","Disable") : t("启用","Enable")}</button>}
        </div>)}
      </details>}
    </> : <p className="ic-paused">{t("邀请活动已暂停，仍可查看历史记录。","Invitations are paused. Your records remain available.")}</p>}
    <div className="ic-overview">
      <h3>{t("邀请概览","Overview")}</h3>
      {data.showCash && <select aria-label={t("结算币种","Currency")} value={currency} onChange={e=>setCurrency(e.target.value)}>
        <option value="cny">{t("人民币","CNY")}</option><option value="usd">{t("美元","USD")}</option>
      </select>}
      <button className="ic-quiet" disabled={refreshing} onClick={()=>{reload();setRefresh(n=>n+1);}}><RefreshCw className={refreshing ? "animate-spin" : ""} size={14}/>{t("刷新","Refresh")}</button>
    </div>
    <dl className="ic-stats">{stats.map(([label,value],i)=><div key={label} data-accent={i === (terms.cash ? 3 : 4) ? "" : undefined}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    {terms.cash && <p className="ic-description">{t("该币种好友实付合计（已扣退款） ","Net payments in this currency ")}{money(s.totalOrderAmount || 0)}</p>}
    {!terms.cash && data.showCash && <p className="ic-description">{t("历史佣金待结算 ","Previous commission due ")}{money(s.pendingCommission)} · {t("已结算 ","Paid ")}{money(s.settledCommission)}</p>}
    {s.adjustment < 0 && <p className="ic-description">{t("待结算已计入历史退款抵扣 ","Pending balance includes refund adjustments of ")}{money(s.adjustment)}</p>}
    <InviteRecords zh={zh} currency={currency} showCash={data.showCash} refresh={refresh}
      hasInvites={s.inviteeCount > 0} enabled={terms.enabled}/>
  </div>;
}

export default function InviteCenter({ onClose, returnFocusRef }) {
  const locale = useLocale(), zh = locale === "zh", t = useTranslations("invite");
  const { data:session, status } = useSession();
  const auth = useAuth();
  return <Modal label={t("title")} className="ic-dialog" onClose={onClose} returnFocusRef={returnFocusRef}>
    <header className="ic-header"><h2 tabIndex={-1}>{t("title")}</h2><button className="ic-close ic-quiet" aria-label={zh ? "关闭" : "Close"} onClick={onClose}><X size={20}/></button></header>
    {status === "loading" ? <div className="ic-empty"><LoaderCircle className="animate-spin" size={18}/></div>
      : session?.user?.id ? <InviteContent key={session.user.id} locale={locale} zh={zh}/> :
        <div className="ic-empty"><button onClick={()=>{onClose();auth.open({callbackUrl:`/${locale}?panel=invite`});}}>{zh ? "登录后查看邀请中心" : "Sign in to view invites"}</button></div>}
  </Modal>;
}
