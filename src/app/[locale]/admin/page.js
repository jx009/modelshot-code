"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";

const mediaTypes = { images: "图片", videos: "视频" };

function GenerationTrend({ stats }) {
  const [media, setMedia] = useState("images");
  const days = stats[media]?.trend;
  if (!days?.length) return null;
  const max = Math.max(...days.map(day => day.total), 1);
  const height = count => `${(count / max) * 100}%`;

  return (
    <section className="bg-bg-card border border-divider rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-black tracking-wider text-secondary-text">14 天生成趋势</h2>
        <div role="group" aria-label="生成类型" className="flex rounded-lg bg-bg-page p-1 text-xs font-bold">
          {Object.entries(mediaTypes).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={media === key} onClick={() => setMedia(key)}
              className={`rounded-md px-3 py-1.5 transition-colors ${media === key ? "bg-bg-card text-primary-text shadow-sm" : "text-secondary-text hover:text-primary-text"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-secondary-text">
        {media === "images" ? "按图片任务发起日统计，不含视频内配图。" : "按视频任务发起日统计，同一项目续跑、修改和导出不重复计数。"}
      </p>
      <div className="mt-4 flex items-end gap-1.5 h-24 border-b border-divider">
        {days.map(day => {
          const other = day.total - day.success - day.failed;
          const summary = `${day.date} ${mediaTypes[media]}共 ${day.total} 次，成功 ${day.success}，失败 ${day.failed}，其他 ${other}`;
          return (
            <div key={day.date} role="img" aria-label={summary} title={summary} className="h-full flex-1 flex flex-col justify-end">
              <div className="bg-secondary-text/40" style={{ height: height(other) }} />
              <div className="bg-danger/70" style={{ height: height(day.failed) }} />
              <div className="bg-primary" style={{ height: height(day.success) }} />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-secondary-text mt-1.5">
        <span>{days[0].date}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-primary" />成功</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-danger/70" />失败</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-secondary-text/40" />其他</span>
        </span>
        <span>{days.at(-1).date}</span>
      </div>
    </section>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api("/api/admin/stats", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setStats(data); })
      .catch(error => {
        if (!controller.signal.aborted) {
          if ([401, 403].includes(error.status)) setStats(null);
          setError(error.code === "REQUEST_TIMEOUT" ? "加载超时，请重试。" : "加载失败，请重试。");
        }
      });
    return () => controller.abort();
  }, [reload]);

  if (error) return <div role="alert" className="text-danger text-sm">{error}<button type="button" className="ml-3 underline" onClick={() => { setError(""); setReload(value => value + 1); }}>重试</button></div>;
  if (!stats) return <div className="text-secondary-text text-sm">Loading...</div>;

  const cards = [
    { label: "总用户", value: stats.totalUsers, sub: `今日 +${stats.todayNewUsers ?? 0}` },
    ...Object.entries(mediaTypes).map(([key, label]) => ({
      label: `今日${label}生成`, value: stats[key]?.today ?? "—", sub: `累计 ${stats[key]?.total ?? "—"} 次`,
    })),
    { label: "今日收入", value: `$${(stats.todayRevenue ?? 0).toFixed(2)}`, sub: "paid 订单" },
    { label: "今日成本", value: `$${stats.todayCostUsd ?? 0}`, sub: `累计 $${stats.totalCostUsd}` },
    { label: "待人工复查", value: stats.needsReview, sub: "QA 未通过" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-black tracking-tight">数据看板</h1>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {cards.map(c => (
          <div key={c.label} className="min-w-0 bg-bg-card border border-divider rounded-xl p-4 tabular-nums [overflow-wrap:anywhere]">
            <div className="text-xs uppercase font-bold text-secondary-text tracking-wider">{c.label}</div>
            <div className="text-2xl font-black mt-1.5">{c.value}</div>
            {c.sub && <div className="text-xs text-secondary-text mt-1">{c.sub}</div>}
          </div>
        ))}
      </div>

      <GenerationTrend stats={stats} />

      {/* 通道健康（近 24h） */}
      {stats.providerHealth && stats.providerHealth.length > 0 && (
        <div className="bg-bg-card border border-divider rounded-xl p-4">
          <h2 className="text-xs font-black uppercase tracking-wider text-secondary-text mb-3">通道健康（近 24h）</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {stats.providerHealth.map(p => {
              const failRate = p.count > 0 ? (p.failed / p.count * 100).toFixed(1) : "0";
              const bad = p.count > 0 && p.failed / p.count > 0.1;
              return (
                <div key={p.provider} className="border border-divider rounded-[10px] p-3">
                  <div className="text-sm font-bold">{p.provider}</div>
                  <div className="text-xs text-secondary-text mt-1 tabular-nums">{p.count} 次 · 平均 {(p.avgDurationMs / 1000).toFixed(1)}s</div>
                  <div className={`text-xs mt-0.5 tabular-nums ${bad ? "text-danger" : "text-success"}`}>失败率 {failRate}%</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-3">
        <div className="bg-bg-card border border-divider rounded-xl p-4">
          <h2 className="text-xs font-black uppercase tracking-wider text-secondary-text mb-3">模型使用分布</h2>
          {stats.providerDistribution.length === 0 ? (
            <p className="text-xs text-secondary-text">暂无数据</p>
          ) : (
            stats.providerDistribution.map(p => {
              const total = stats.providerDistribution.reduce((s, x) => s + x.count, 0);
              const pct = Math.round((p.count / total) * 100);
              return (
                <div key={p.provider} className="mb-2.5">
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span>{p.provider}</span>
                    <span className="text-secondary-text">{p.count} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 bg-bg-page rounded-full overflow-hidden">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="bg-bg-card border border-divider rounded-xl p-4">
          <h2 className="text-xs font-black uppercase tracking-wider text-secondary-text mb-3">生成状态分布</h2>
          {stats.statusDistribution.map(s => (
            <div key={s.status} className="flex justify-between text-xs font-bold py-1.5 border-b border-divider/50 last:border-0">
              <span>{s.status}</span>
              <span className="text-secondary-text">{s.count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
