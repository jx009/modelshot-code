"use client";

import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { InvitePager } from "@/components/InviteRecords";
import { InviteManagement, InviteSettings, money } from "@/components/admin/InviteManagement";
import "@/components/admin/invite-management.css";

const scopes = [["agent","流量手"],["ordinary","普通邀请人"],["all","全部账号"]];

export default function AdminCommissions() {
  const [currency,setCurrency] = useState("cny");
  const [scope,setScope] = useState("agent");
  const [page,setPage] = useState(1);
  const [q,setQ] = useState("");
  const [selected,select] = useState(null);
  const stats = useRemoteResource("/api/admin/commissions?tab=stats");
  const {data,error,loading,reload,refreshing} = useRemoteResource("/api/admin/commissions?" + new URLSearchParams({currency,scope,page,q}));
  const account = data?.agents.find(row=>row.id === selected);
  function refresh() { reload(); stats.reload(); }
  const counts = stats.data && [
    ["普通邀请人",stats.data.inviters],["邀请好友",stats.data.invitees],["付费好友",stats.data.paying],
    ["累计返积分",stats.data.granted],["退款扣回",stats.data.reversed],["到期积分",stats.data.expired],
  ];
  return <main className="ia">
    <div className="ia-heading"><h1>邀请与佣金</h1>
      <button onClick={refresh} disabled={refreshing}><RefreshCw className={refreshing ? "animate-spin":""} size={14}/>刷新</button>
    </div>
    <p>普通邀请人按好友充值的基础积分获得奖励。流量手按订单实付金额获得佣金，人民币和美元分别结算。</p>
    {counts && <div className="ia-stats">{counts.map(([label,n])=><div key={label}><span>{label}</span><strong>{n.toLocaleString("zh-CN")}</strong></div>)}</div>}
    {stats.error && <button onClick={stats.reload}>概览加载失败，点击重试</button>}
    {data && <InviteSettings settings={data.settings} canConfigure={data.canConfigure} onSaved={refresh}/>}
    <div className="ia-toolbar">
      <div className="ia-line">{scopes.map(([id,name])=><button key={id} aria-pressed={id === scope} onClick={()=>{ setScope(id); setPage(1); }}>{name}</button>)}</div>
      <select value={currency} aria-label="结算币种" onChange={event=>{ setCurrency(event.target.value); setPage(1); }}>
        <option value="cny">人民币</option><option value="usd">美元</option>
      </select>
    </div>
    <form className="ia-line ia-search" onSubmit={event=>{event.preventDefault(); setQ(event.currentTarget.elements.term.value.trim()); setPage(1);}}>
      <input type="search" name="term" maxLength={128} placeholder="搜索邮箱、昵称、邀请码或渠道备注" aria-label="搜索邀请人"
        onChange={event=>{if (!event.target.value && q) {setQ("");setPage(1);}}}/>
      <button><Search size={14}/>搜索</button>
    </form>
    {loading ? <p role="status">正在加载邀请人…</p> : error ? <p role="alert">邀请数据加载失败。 <button onClick={refresh}>重试</button></p>
      : data && <>
        {!data.agents.length && <p className="ia-block">当前没有匹配的账号。可切换到“全部账号”，为普通用户开通渠道码或补绑好友。</p>}
        {data.agents.map(a=><article key={a.id} className="ia-account">
          <div className="ia-owner"><b>{a.email || a.name}</b><p>{a.role === "agent" ? "流量手" : "普通用户"} · {a.inviteCode || "尚无邀请码"}{a.multiInviteCodeEnabled ? " · 多码" : ""}{a.status !== "active" && " · 已停用"}</p>
            {a.agentNote && <p>{a.agentNote}</p>}</div>
          <div className="ia-metrics">
            <div><span>好友</span><b>{a.inviteeCount}</b></div>
            <div><span>累计返积分</span><b>{a.granted}</b></div>
            <div><span>{a.role === "agent" ? "佣金比例" : "返积分比例"}</span><b>{(a.role === "agent" ?
              a.agentCommissionRate == null ? data.settings.commissionRateBps : Math.round(a.agentCommissionRate*10000)
              : data.settings.creditRateBps)/100}%</b></div>
            <div><span>待结算</span><b>{money(a.pendingCommission,currency)}</b></div>
            <div><span>已结算</span><b>{money(a.settledCommission,currency)}</b></div>
          </div>
          <button onClick={()=>select(a.id)}>管理与明细</button>
        </article>)}
        <InvitePager data={data} setPage={setPage}/>
        {account && <InviteManagement key={account.id} account={account} settings={data.settings} currency={currency} onClose={()=>select(null)} onSaved={refresh}/>}
      </>}
  </main>;
}
