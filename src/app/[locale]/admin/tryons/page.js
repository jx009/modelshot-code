"use client";

import { useState } from "react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { PageHead, SearchForm, Pagination } from "@/components/admin/AdminUI";
import clsx from "clsx";
import GenerationAuditDetail, { AUDIT_STATUS } from "@/components/admin/GenerationAuditDetail";
import { useAdminReason } from "@/hooks/useAdminReason";

const STATUS_META = {
  needs_review: { label: "需复查", cls: "bg-warning/15 text-warning border-warning/30" },
  completed: { label: "完成", cls: "bg-success/15 text-success border-success/30" },
  succeeded: { label: "完成", cls: "bg-success/15 text-success border-success/30" },
  failed: { label: "失败", cls: "bg-danger/15 text-danger border-danger/30" },
  processing: { label: "生成中", cls: "bg-primary/15 text-primary border-primary/30" },
};

export default function AdminTryons() {
  const { ask, dialog } = useAdminReason();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);

  const params = new URLSearchParams({ page: String(page), limit: "20", status, q: query });
  const { data: response, loading, refreshing, error, reload: load } = useRemoteResource(`/api/admin/tryons?${params}`);
  const data = response || { tryons: [], total: 0, page: 1, limit: 20, statusCounts: [], summary: null };

  const countOf = s => data.statusCounts.find(x => x.status === s)?.count || 0;

  // The backend supplies global status counts, while the summary follows the search.
  const statusLabel = (label, value) => query || !response ? label : `${label} (${countOf(value)})`;

  const retry = async (id) => {
    const confirmation = await ask();
    if (!confirmation) return;
    try {
      const res = await fetch("/api/admin/tryons", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": confirmation.key },
        body: JSON.stringify({ id, reason: confirmation.reason }),
      });
      if (res.ok) {
        load();
      } else {
        alert(await res.text());
      }
    } catch { alert("恢复任务失败，请重试。"); }
  };

  return (
    <div className="ac-page">
      {dialog}
      <PageHead title="生成记录审计" refresh={load} busy={refreshing} />
      {error && <p role="alert" className="text-sm text-danger">加载失败，请重新搜索。</p>}
      <div className="ac-tabs" role="group" aria-label="任务状态">
        {[
          { id: "", label: "全部" },
          { id: "needs_review", label: statusLabel("需复查", "needs_review") },
          { id: "failed", label: statusLabel("失败", "failed") },
          { id: "completed", label: statusLabel("完成", "completed") },
          { id: "processing", label: statusLabel("生成中", "processing") },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => { setStatus(f.id); setPage(1); }}
            aria-pressed={status === f.id}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="ac-toolbar">
        <SearchForm value={q} onChange={setQ} placeholder="搜索邮箱、昵称、提示词或任务 ID"
          onSubmit={e => { e.preventDefault(); setPage(1); setQuery(q.trim()); load(); }} />
        {query && <button className="ac-btn" onClick={() => { setQuery(""); setQ(""); setPage(1); }}>清除搜索</button>}
      </div>

      {/* 聚合条：当前筛选口径 */}
      {data.summary && (
        <div className="ac-inline">
          <span>共 <b className="text-primary-text tabular-nums">{data.total}</b> 条</span>
          <span>成功率 <b className="text-primary-text tabular-nums">{data.summary.successRate}%</b></span>
          <span>成本 <b className="text-primary-text tabular-nums">${Number(data.summary.totalCostUsd).toFixed(2)}</b></span>
          {data.summary.avgDurationMs > 0 && (
            <span>平均耗时 <b className="text-primary-text tabular-nums">{(data.summary.avgDurationMs / 1000).toFixed(1)}s</b></span>
          )}
        </div>
      )}

      {loading ? (
        <div className="ac-empty" role="status">正在加载记录</div>
      ) : data.tryons.length === 0 ? (
        <div className="ac-empty">暂无记录</div>
      ) : (
        <div className="ac-table ac-stack ac-audit">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-divider text-secondary-text">
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">输入 / 结果</th>
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">操作 / 提示词</th>
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">用户</th>
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">状态 / QA</th>
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">通道/成本</th>
                <th className="text-left px-4 py-2.5 font-bold uppercase text-xs tracking-wider">时间 / 详情</th>
              </tr>
            </thead>
            <tbody>
              {data.tryons.map(t => {
                const sm = STATUS_META[t.status] || { label: AUDIT_STATUS[t.status] || t.status, cls: "bg-bg-page text-secondary-text border-divider" };
                return (
                  <tr key={t.id} className="border-b border-divider/50 last:border-0 hover:bg-bg-page/40 transition-colors">
                    <td data-label="输入与结果" className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {[{ url: t.clothesImage, label: "输入" }, { url: t.resultImage, label: "结果" }].map(item => <button key={item.label} onClick={() => setSelectedId(t.id)} className="cursor-pointer" title={`查看${item.label}与任务详情`}>
                          {item.url ? <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.url} alt={item.label} loading="lazy" className="w-12 h-14 object-cover rounded border border-divider" />
                          </> : <span className="w-12 h-14 rounded border border-dashed border-divider flex items-center justify-center text-xs text-secondary-text">无{item.label}</span>}
                        </button>)}
                      </div>
                    </td>
                    <td data-label="操作与提示词" className="ac-wide px-4 py-3 min-w-[180px] max-w-[260px]">
                      <div className="font-bold">{t.toolLabel}</div>
                      <p className="line-clamp-2 mt-1 text-secondary-text break-words">{t.userPrompt || t.prompt || "无文字输入"}</p>
                      <div className="text-xs text-secondary-text mt-1">输入 {t.inputs?.length || 0} · 结果 {t.outputs?.length || 0}</div>
                    </td>
                    <td data-label="用户" className="ac-wide px-4 py-3">
                      <div className="font-bold max-w-[160px] truncate">{t.userName || "—"}</div>
                      <div className="ac-note">{t.userEmail}</div>
                    </td>
                    <td data-label="状态" className="px-4 py-3">
                      <span className={clsx("ac-tag", sm.cls)}>{sm.label}</span>
                      {t.errorCode && <div className="text-xs text-danger mt-1 max-w-[180px] break-words">{t.errorCode}</div>}
                      {t.qaScore !== null && t.qaScore !== undefined && (
                        <div className="text-xs text-secondary-text mt-1">QA {t.qaScore}</div>
                      )}
                    </td>
                    <td data-label="通道与成本" className="px-4 py-3">
                      <div className="font-bold max-w-[180px] break-words">{t.provider || "—"}</div>
                      <div className="text-xs text-secondary-text max-w-[180px] break-words">{t.model || "—"}</div>
                      <div className="text-xs text-secondary-text">{t.costUsd ? `$${t.costUsd}` : "—"}{t.platformSpec ? ` · ${t.platformSpec}` : ""}</div>
                    </td>
                    <td data-label="时间与详情" className="ac-wide px-4 py-3 text-secondary-text">
                      <div className="whitespace-nowrap">{new Date(t.createTime).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>
                      <button onClick={() => setSelectedId(t.id)} className="mt-2 text-primary underline underline-offset-4 cursor-pointer">查看详情</button>
                      {["queued", "running", "provider_pending", "reconciling"].includes(t.status) && <button onClick={() => retry(t.id)} className="ml-3 text-secondary-text cursor-pointer">恢复任务</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data.total > data.limit && <Pagination page={page} total={data.total} size={data.limit} setPage={setPage} />}

      {selectedId && <GenerationAuditDetail key={selectedId} id={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
