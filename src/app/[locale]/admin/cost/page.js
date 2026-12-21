"use client";

import { useState } from "react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { Metric, PageHead } from "@/components/admin/AdminUI";
import { LoaderCircle, TriangleAlert } from "lucide-react";

/**
 * 成本利润（方案 4.7）— 转售生图赚差价的定价决策依据
 * 月指标 / 30 天双线+毛利率 / 通道对比 / 成本环比预警
 */
export default function AdminCost() {
  const [day, setDay] = useState(null);
  const { data, error, loading, refreshing, reload } = useRemoteResource("/api/admin/cost");
  if (loading) return <div role="status" className="ac-empty"><LoaderCircle className="animate-spin" size={15} />正在加载成本</div>;
  if (error || !data) return <div role="alert" className="ac-empty">加载失败，请重试。<button className="ac-btn" onClick={reload}>重试</button></div>;

  const m = data.month;
  const maxVal = Math.max(...data.trend.map(t => Math.max(t.revenue, t.cost)), 0.01);

  return (
    <div className="ac-page">
      <PageHead title="成本利润" description="收入按已支付的美元订单扣除退款后统计，成本按通道报价估算。" busy={refreshing} refresh={() => { setDay(null); reload(); }} />

      {/* 异常预警 */}
      {data.costSurge && (
        <div className="flex items-start gap-2.5 rounded-[12px] border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning">
          <TriangleAlert size={14} className="mt-0.5 flex-shrink-0" />
          <span>{data.costSurge.message}</span>
        </div>
      )}

      {/* 月指标 */}
      <div className="ac-stats">
        <Metric label="本月收入" value={`$${m.revenue.toFixed(2)}`} sub={`${m.paidOrders} 笔订单`} tone="primary" />
        <Metric label="本月成本" value={`$${m.cost.toFixed(2)}`} sub={`${m.generatedImages} 张生成`} />
        <Metric
          label="毛利率"
          value={m.margin === null ? "—" : `${m.margin}%`}
          sub={m.margin === null ? "本月无收入" : m.margin >= 50 ? "健康" : m.margin >= 0 ? "偏低" : "亏损"}
          tone={m.margin !== null && m.margin < 0 ? "danger" : undefined}
        />
        <Metric label="单张均值" value={`成本 $${m.perImageCost}`} sub={`收入 $${m.perImageRevenue}/张`} />
      </div>

      {/* 30 天趋势 */}
      <div className="ac-panel">
        <div className="ac-row mb-4">
          <h2 className="text-sm font-medium text-primary-text">30 天收入 / 成本</h2>
          <div className="flex gap-4 text-xs text-secondary-text">
            <Legend color="bg-primary" label="收入" />
            <Legend color="bg-danger/70" label="成本" />
          </div>
        </div>
        {/* 双向柱：收入向上（主色），成本向下（红） */}
        <div className="relative h-40" onMouseLeave={() => setDay(null)}>
          <div className="absolute inset-x-0 top-1/2 h-px bg-divider" />
          <div className="flex items-center h-full">
            {data.trend.map((t, i) => (
              <div key={i} className="flex-1 relative h-full hover:bg-primary-muted focus:bg-primary-muted" role="img" tabIndex={0} onMouseEnter={() => setDay(t)} onFocus={() => setDay(t)} onClick={() => setDay(t)} aria-label={`${t.date} 收入$${t.revenue} 成本$${t.cost}${t.margin !== null ? ` 毛利率${t.margin}%` : ""}`}>
                <div className="absolute bottom-1/2 h-1/2 w-full flex items-end">
                  <div className="mx-auto w-2/3 rounded-t bg-primary" style={{ height: `${(t.revenue / maxVal) * 96}%`, minHeight: t.revenue > 0 ? 2 : 0 }} />
                </div>
                <div className="absolute top-1/2 h-1/2 w-full">
                  <div className="mx-auto w-2/3 rounded-b bg-danger/70" style={{ height: `${(t.cost / maxVal) * 96}%`, minHeight: t.cost > 0 ? 2 : 0 }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-between text-xs text-secondary-text mt-2">
          <span>{data.trend[0]?.date}</span>
          {day && <span className="text-center">{day.date} · 收入 ${day.revenue} · 成本 ${day.cost}{day.margin !== null && ` · 毛利率 ${day.margin}%`}</span>}
          <span>{data.trend[data.trend.length - 1]?.date}</span>
        </div>
      </div>

      {/* 通道对比 */}
      <div className="ac-panel">
        <h2 className="text-sm font-medium text-primary-text mb-4">通道对比（30 天）</h2>
        {data.providers.length === 0 ? (
          <p className="text-xs text-secondary-text">暂无调用数据</p>
        ) : (
          <div className="ac-table ac-stack">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-secondary-text border-b border-divider">
                  <th className="text-left py-2 font-medium">通道</th>
                  <th className="text-right py-2 font-medium">调用量</th>
                  <th className="text-right py-2 font-medium">失败率</th>
                  <th className="text-right py-2 font-medium">成本</th>
                  <th className="text-right py-2 font-medium">成本占比</th>
                </tr>
              </thead>
              <tbody>
                {data.providers.map(p => (
                  <tr key={p.provider} className="border-b border-divider/50 last:border-0">
                    <td className="ac-full font-medium">{p.provider}</td>
                    <td data-label="调用量" className="text-right">{p.count}</td>
                    <td data-label="失败率" className={`text-right ${p.failRate > 10 ? "text-danger" : "text-success"}`}>{p.failRate}%</td>
                    <td data-label="成本" className="text-right">${p.cost.toFixed(2)}</td>
                    <td data-label="成本占比" className="text-right">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-16 h-1.5 rounded-full bg-bg-page overflow-hidden">
                          <span className="block h-full bg-primary rounded-full" style={{ width: `${p.costShare}%` }} />
                        </span>
                        <span className="text-secondary-text tabular-nums w-10 text-right">{p.costShare}%</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Legend({ color, label }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-2.5 h-2.5 rounded-sm ${color} inline-block`} />
      {label}
    </span>
  );
}
