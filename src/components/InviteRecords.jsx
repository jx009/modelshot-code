"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Gift, LoaderCircle, Search, UsersRound } from "lucide-react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import "./invite-center.css";

export function InvitePager({ data, setPage, zh = true }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (pages <= 1 && data.page <= 1) return null;
  return <div className="ic-pager">
    <span>{zh ? `共 ${data.total} 条` : `${data.total} records`}</span>
    <button type="button" disabled={data.page <= 1} aria-label={zh ? "上一页" : "Previous"} onClick={() => setPage(data.page - 1)}><ChevronLeft size={15}/></button>
    <span>{data.page} / {pages}</span>
    <button type="button" disabled={data.page >= pages} aria-label={zh ? "下一页" : "Next"} onClick={() => setPage(data.page + 1)}><ChevronRight size={15}/></button>
  </div>;
}

function tableContent(tab, zh, admin) {
  const t = (cn, en) => zh ? cn : en;
  const date = value => value ? new Date(value).toLocaleDateString(zh ? "zh-CN" : "en-US") : "—";
  const money = (amount, row) => new Intl.NumberFormat(zh ? "zh-CN" : "en-US", { style:"currency", currency:row.currency }).format(amount/100);
  const rate = row => row.rateBps/100 + "%";
  const order = admin ? [[t("订单号","Order"), r => r.orderId]] : [];
  const created = [t("时间","Date"), r => date(r.createdAt)];
  const state = r => r.status === "cancelled" ? t("已取消","Cancelled") : r.status === "settled"
    ? t("已结算","Settled") : r.settledMinor ? t("部分结算","Part paid") : t("待结算","Pending");
  if (tab === "invitees") return [
    [t("好友","Friend"), r => r.emailMasked], [t("邀请码","Code"), r => r.inviteCodeUsed || "—"],
    [t("加入时间","Joined"), r => date(r.invitedAt)], [t("付费订单","Paid orders"), r => r.orderCount],
  ];
  if (tab === "credits") return [
    created, ...order, [t("购买积分","Base credits"), r => r.baseCredits], [t("比例","Rate"), rate],
    [t("奖励","Earned"), r => "+" + r.granted],
    [t("已扣回","Reversed"), r => r.reversed], [t("已到期","Expired"), r => r.expired],
    [t("到期日","Expires"), r => r.expiresAt ? date(r.expiresAt) : t("永久","Never")],
    ...(admin ? [[t("待核对","Review"), r => r.outstanding || "—"]] : []),
  ];
  if (tab === "settlements") return [
    created, [t("结算金额","Payout"),r => money(r.amountMinor,r)], [t("涉及订单","Orders"),r => r.settledRecordCount],
    [t("结算后待付","Balance"),r => money(r.pendingMinorAfter,r)], ...(admin ? [[t("备注","Note"),r => r.remark]] : []),
  ];
  return [created, ...order, [t("订单实付","Order"),r => money(r.orderAmountMinor,r)], [t("比例","Rate"),rate],
    [t("净佣金","Commission"),r => money(r.amountMinor - r.reversedMinor,r)],
    [t("退款冲减","Reversed"),r => money(r.reversedMinor,r)], [t("待付","Due"),r => money(Math.round(r.pendingAmount*100),r)],
    [t("状态","Status"),state]];
}

export default function InviteRecords({ zh, currency, showCash, agentId, refresh = 0, hasInvites = true, enabled = true }) {
  const admin = !!agentId;
  const t = (cn,en) => zh ? cn : en;
  const [tab, setTab] = useState("invitees");
  const [cursor, setCursor] = useState({ currency, page:1 });
  const page = cursor.currency === currency ? cursor.page : 1;
  const setPage = value => setCursor({currency,page:value});
  const [q, setQ] = useState("");
  const query = new URLSearchParams({ tab, page, currency, refresh });
  if (q && tab === "invitees") query.set("q", q);
  if (admin) query.set("agentId", agentId);
  const {data, loading, error, reload} = useRemoteResource((admin ? "/api/admin/commissions?" : "/api/invite?") + query);
  const columns = tableContent(tab, zh, admin);
  const tabs = [["invitees",t("邀请明细","Invitees")],["credits",t("积分奖励","Credit rewards")]];
  if (showCash || admin) tabs.push(["commissions",t("佣金明细","Commission")],["settlements",t("结算记录","Payouts")]);
  const searching = q && tab === "invitees";
  const EmptyIcon = searching ? Search : tab === "invitees" ? UsersRound : Gift;
  return <section className="ic-records">
    <div className="ic-toolbar">
      <div className="ic-tabs">
        {tabs.map(([id,label]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setPage(1); }}>{label}</button>)}
      </div>
      {tab === "invitees" && (hasInvites || q || data?.total > 0) && <form className="ic-search" onSubmit={event => {
        event.preventDefault();
        setQ(event.currentTarget.elements.search.value.trim()); setPage(1);
      }}>
        <Search size={15} aria-hidden="true"/>
        <input type="search" name="search" aria-label={t("搜索邀请明细","Search invites")} defaultValue={q}
          placeholder={t("邀请码或好友完整邮箱","Code or full email")} maxLength={128} onChange={e => { if (!e.target.value && q) { setQ(""); setPage(1); } }}/>
        <button>{t("查询","Search")}</button>
      </form>}
    </div>
    {loading ? <p className="ic-empty" role="status"><LoaderCircle className="animate-spin" size={19}/>{t("正在加载记录","Loading records")}</p>
      : error ? <div role="alert" className="ic-empty">{t("记录加载失败","Could not load records")}<button onClick={reload}>{t("重试","Retry")}</button></div>
      : data && <>
        {data.rows.length ? <div className="ic-table-scroll"><table>
          <thead><tr>{columns.map(([label]) => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}>{columns.map(([label,render]) =>
            <td key={label} data-label={label}>{render(row)}</td>)}</tr>)}</tbody>
        </table></div> : <div className="ic-empty">
          {!admin && <EmptyIcon size={28} strokeWidth={1.5} aria-hidden="true"/>}
          <p>{searching ? t("没有匹配的好友","No matching friends") : tab === "invitees"
            ? t("暂无邀请记录","No invitations yet") : t("暂无记录","No records yet")}</p>
          {enabled && !admin && tab === "invitees" && !q &&
            <span>{t("好友通过你的链接注册后，会出现在这里。","Friends who join through your link will appear here.")}</span>}
        </div>}
        <InvitePager data={data} setPage={setPage} zh={zh}/>
      </>}
  </section>;
}
