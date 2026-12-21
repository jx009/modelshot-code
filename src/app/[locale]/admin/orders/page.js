"use client";

import { useState } from "react";
import { Metric, PageHead, Pagination } from "@/components/admin/AdminUI";
import { useRemoteResource } from "@/hooks/useRemoteResource";

const labels = { pending: "待支付", paid: "已支付", failed: "支付失败", refunded: "已退款", subscription: "订阅", credits: "积分包" };
const tones = { paid: "text-success", pending: "text-warning", failed: "text-danger", refunded: "text-secondary-text" };
const STATUSES = ["", "pending", "paid", "failed", "refunded"];
const TYPES = ["", "subscription", "credits"];

/**
 * 订单管理 — 筛选（状态/类型）+ 汇总（总收入/本月/退款）+ 漏单提示（pending>24h）
 */
export default function AdminOrders() {
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({ page: String(page), status, type });
  const { data, loading, refreshing, error, reload: load } = useRemoteResource(`/api/admin/orders?${params}`);

  const summary = data?.summary;
  return (
    <div className="ac-page">
      <PageHead title="订单管理" description="收入按美元订单统计，已扣除退款。" refresh={load} busy={refreshing} />
      {summary && (
        <div className="ac-stats">
          <Metric label="累计收入" value={`$${summary.totalRevenue.toFixed(2)}`} />
          <Metric label="本月收入" value={`$${summary.monthRevenue.toFixed(2)}`} tone="primary" />
          <Metric label="累计退款" value={`$${summary.totalRefunded.toFixed(2)}`} />
          <Metric label="待支付超过 24 小时" value={summary.stalePending} tone={summary.stalePending ? "warning" : undefined} />
        </div>
      )}
      <div className="ac-tabs" role="group" aria-label="订单状态">
        {STATUSES.map(item => <button key={item} aria-pressed={status === item} onClick={() => { setStatus(item); setPage(1); }}>
          {labels[item] || "全部订单"}
        </button>)}
      </div>
      <div className="ac-row">
        <div className="ac-toolbar">
          <select aria-label="订单类型" value={type} onChange={e => { setType(e.target.value); setPage(1); }}>
            {TYPES.map(item => <option key={item} value={item}>{labels[item] || "全部类型"}</option>)}
          </select>
          {(status || type) && <button className="ac-btn" onClick={() => { setType(""); setStatus(""); setPage(1); }}>重置</button>}
        </div>
        {data && <span className="ac-note">共 {data.total} 笔订单</span>}
      </div>
      {error ? <p role="alert" className="text-sm text-danger">加载失败，请刷新重试。</p> : loading ? (
        <div className="ac-empty" role="status">正在加载订单</div>
      ) : !data?.orders.length ? (
        <p className="ac-empty">暂无订单</p>
      ) : (
        <>
          <div className="ac-table ac-stack">
            <table>
              <thead><tr><th>订单号</th><th>用户</th><th>类型 / 套餐</th><th className="text-right">金额</th><th>状态</th><th>支付时间</th></tr></thead>
              <tbody>
                {data.orders.map(o => (
                  <tr key={o.id}>
                    <td data-label="订单号" className="ac-wide"><bdi title={o.id}>{o.id.slice(-8)}</bdi></td>
                    <td data-label="用户" className="ac-wide"><bdi>{o.User?.email || o.User?.name || o.userId || "—"}</bdi></td>
                    <td data-label="类型 / 套餐">{labels[o.type] || o.type}<div className="ac-note">{o.planId}</div></td>
                    <td data-label="金额" className="text-right font-medium">{new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency || "USD" }).format(o.amount)}</td>
                    <td data-label="状态"><span className={tones[o.status]}>{labels[o.status] || o.status}</span></td>
                    <td data-label="支付时间" className="text-secondary-text">{o.paidAt ? new Date(o.paidAt).toLocaleString("zh-CN") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={data.total} size={data.pageSize} page={page} setPage={setPage} unit="笔" />
        </>
      )}
    </div>
  );
}
