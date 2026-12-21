"use client";
import { useState } from "react";
import { useLocale } from "next-intl";
import { RefreshCw, RotateCcw, Undo2 } from "lucide-react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import Modal from "@/components/ui/Modal";
import { api, requestKey } from "@/lib/client-api";

const metricLabels = {
  queued: "排队中", oldestQueueSeconds: "最长排队时间（秒）", outbox: "待投递事件", outboxDelaySeconds: "投递延迟（秒）",
  unknown: "结果未知", staleReservations: "超时预留", paymentErrors: "支付异常", exportErrors: "导出异常",
  reviews: "待审核", workerAgeSeconds: "距上次心跳（秒）",
};

const states = {
  queued: "排队中", pending: "待处理", processing: "处理中", done: "已完成", succeeded: "成功",
  failed: "失败", paid: "已支付", partially_refunded: "部分退款", refunded: "已退款", review: "待审核",
};

function Records({ rows, columns, empty }) {
  if (!rows.length) return <p className="ac-empty">{empty}</p>;
  return <div className="ac-table ac-stack">
    <table>
      <thead><tr>{columns.map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        {columns.map(([label, render], i) =>
          <td key={label} data-label={label} className={i === 0 ? "ac-full" : undefined}>{render(row) ?? "—"}</td>
        )}
      </tr>)}</tbody>
    </table>
  </div>;
}

export default function OperationsPage() {
  const zh = useLocale() === "zh";
  const { data, error, loading, refreshing, reload } = useRemoteResource("/api/admin/operations");
  const [tab, setTab] = useState("events");
  const [operation, setOperation] = useState(null);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const choose = (action, id) => { setOperation({ action, id, key: requestKey() }); setReason(""); setAmount(""); setFailure(""); };
  async function submit(event) {
    event.preventDefault(); setSaving(true); setFailure("");
    try { const { key, ...body } = operation; await api("/api/admin/operations", { method: "POST", key, body: { ...body, reason, ...(body.action === "refund" ? { amountMinor: Number(amount) } : {}) } }); setOperation(null); reload(); }
    catch (err) { setFailure(err.code || (zh ? "提交失败，请核对处理结果。" : "Submission failed. Check the result.")); } finally { setSaving(false); }
  }
  const tabs = {
    events: zh ? "支付事件" : "Payment events",
    orders: zh ? "退款与审核" : "Refunds and review",
    subscriptionChanges: zh ? "订阅变更" : "Subscription changes",
    audit: zh ? "管理审计" : "Audit log",
  };
  const empty = zh ? "暂无记录" : "No records";
  const actions = zh ? "操作" : "Actions";
  const state = zh ? "状态" : "Status";
  const displayState = value => zh && states[value] ? <span title={value}>{states[value]}</span> : value;
  const status = row => <>{displayState(row.state)}<div className="ac-note">{row.errorCode}</div></>;
  const action = (label, name, row, icon) => (
    <button className="ac-btn" onClick={() => choose(name, row.id)}>{icon}{label}</button>
  );
  return <div className="ac-page">
    <header className="ac-head">
      <h1>{zh ? "运行与账务处理" : "Operations"}</h1>
      <div className="ac-actions">
        <button onClick={() => choose("compensate", "")}><Undo2 size={15} />{zh ? "退还生成费用" : "Compensate output"}</button>
        <button disabled={refreshing} onClick={reload}><RefreshCw size={14} />{zh ? "刷新" : "Refresh"}</button>
      </div>
    </header>
    {error && <p role="alert" className="text-danger">{zh ? "加载失败" : "Load failed"}</p>}
    {loading ? <p className="ac-empty">{zh ? "加载中" : "Loading"}</p> : data && <>
      <section className="ac-panel">
        <div className="ac-row">
          <h2>{zh ? "运行状态" : "Service status"}</h2>
          <p role="status" className={data.alerts.length ? "text-warning" : "text-success"}>
            {data.alerts.join(" / ") || (zh ? "未触发告警" : "No alerts")}
          </p>
        </div>
        <div className="ac-ops">
          {Object.entries(data.metrics).map(([key, value]) => (
            <div key={key} title={key}><span className="ac-note">{zh ? metricLabels[key] || key : key}</span><strong>{value ?? "—"}</strong></div>
          ))}
        </div>
      </section>
      <div className="ac-tabs" role="group" aria-label={zh ? "账务分类" : "Categories"}>
        {Object.entries(tabs).map(([id, title]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{title}</button>)}
      </div>
      {tab === "events" && <Records rows={data.events} empty={empty} columns={[
        [zh ? "事件编号" : "Event ID", row => <>{row.id}<div className="ac-note">{row.type}</div></>],
        [state, status],
        [zh ? "尝试次数" : "Attempts", row => row.attempts],
        [actions, row => action(zh ? "重放" : "Replay", "replay_payment", row, <RotateCcw size={14} />)],
      ]} />}
      {tab === "orders" && <>
        <Records rows={data.orders} empty={empty} columns={[
          [zh ? "订单号" : "Order", row => row.id],
          [zh ? "订单金额" : "Amount", row => new Intl.NumberFormat(undefined, { style: "currency", currency: row.currency }).format(row.amountMinor / 100)],
          [state, row => displayState(row.status)],
          [actions, row => <div className="ac-actions">
            {action(zh ? "退款" : "Refund", "refund", row)}
            {row.manualReview && action(zh ? "处理审核" : "Resolve review", "resolve_review", row)}
          </div>],
        ]} />
        <div className="ac-row"><h2>{zh ? "退款记录" : "Refund requests"}</h2></div>
        <Records rows={data.refunds} empty={empty} columns={[
          [zh ? "订单号" : "Order", row => row.orderId],
          [zh ? "退款金额（最小单位）" : "Amount (minor units)", row => row.amountMinor],
          [state, row => displayState(row.status)],
          [zh ? "错误码" : "Error", row => row.errorCode],
          [actions, row => row.status === "review" ? action(zh ? "核实未执行" : "Confirm not applied", "resolve_refund_request", row) : null],
        ]} />
      </>}
      {tab === "subscriptionChanges" && <Records rows={data.subscriptionChanges} empty={empty} columns={[
        [zh ? "订阅编号" : "Subscription", row => row.subscriptionId],
        [zh ? "变更类型" : "Change", row => row.input.action],
        [state, status],
        [actions, row => row.state === "review" ? action(zh ? "核实结果" : "Resolve outcome", "resolve_subscription_change", row) : null],
      ]} />}
      {tab === "audit" && <Records rows={data.audit} empty={empty} columns={[
        [zh ? "操作时间" : "Time", row => new Date(row.createdAt).toLocaleString()],
        [actions, row => row.action],
        [zh ? "详情" : "Details", row => row.detail],
      ]} />}
    </>}
    {operation && <Modal label={zh ? "确认操作" : "Confirm operation"} onClose={() => { if (!saving) setOperation(null); }}><form className="ac-confirm" onSubmit={submit}><h2>{zh ? "确认操作" : "Confirm operation"}</h2>
      {operation.action === "compensate" ? <label>{zh ? "生成记录 ID" : "Output ID"}<input required value={operation.id} onChange={e => setOperation(row => ({ ...row, id: e.target.value }))} /></label> : <p>{operation.id}</p>}
      {operation.action === "resolve_review" && <p>{zh ? "回收尚未使用的退款权益，已消耗部分记为平台承担。仍有预留时不能结案。" : "Reclaim remaining refunded credits and write off consumed credits. Pending reservations prevent resolution."}</p>}
      {operation.action === "refund" && <label>{zh ? "退款金额（美分）" : "Refund amount (USD cents)"}<input type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} /></label>}
      {["resolve_refund_request", "resolve_subscription_change"].includes(operation.action) && <>
      <label>{zh ? "支付平台核查记录" : "Provider investigation reference"}<input required minLength={3} maxLength={500} value={operation.reference || ""} onChange={e => setOperation(row => ({ ...row, reference: e.target.value }))} /></label>
      <label>{zh ? "已核实结果" : "Verified outcome"}<select required value={operation.outcome || ""} onChange={e => setOperation(row => ({ ...row, outcome: e.target.value }))}><option value="">{zh ? "选择结果" : "Select outcome"}</option><option value="failed">{zh ? "确认未执行" : "Confirmed not applied"}</option>{operation.action === "resolve_subscription_change" && <option value="done">{zh ? "确认已执行" : "Confirmed applied"}</option>}</select></label></>}<label>{zh ? "原因" : "Reason"}<input required minLength={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {failure && <p className="text-danger" role="alert">{failure}</p>}
      <div className="dialog-actions"><button type="button" className="button" disabled={saving} onClick={() => setOperation(null)}>{zh ? "取消" : "Cancel"}</button><button className="button primary" disabled={saving}>{zh ? "确认" : "Confirm"}</button></div></form></Modal>}
  </div>;
}
