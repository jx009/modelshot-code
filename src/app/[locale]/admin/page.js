"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import { CircleDollarSign, ClipboardCheck, Coins, Images, LoaderCircle, UsersRound, Video } from "lucide-react";
import { PageHead, Metric } from "@/components/admin/AdminUI";

const mediaTypes = { images: "图片", videos: "视频" };

const states = {
  completed: "已完成", succeeded: "成功", needs_review: "待复查", failed: "失败", processing: "处理中",
  queued: "排队中", running: "生成中", provider_pending: "等待通道", reconciling: "核对中", cancelled: "已取消",
};
const byCount = (a, b) => b.count - a.count;
const count = value => value == null ? "—" : value.toLocaleString("zh-CN");

function GenerationTrend({ stats }) {
  const [media, setMedia] = useState("images");
  const [index, setIndex] = useState(null);
  const days = stats[media]?.trend;
  if (!days?.length) return null;
  const max = Math.max(...days.map(day => day.total), 1);
  const step = Math.max(1, 10 ** Math.floor(Math.log10(max / 4)));
  const interval = Math.ceil(max / 4 / step) * step;
  const height = value => (value / (interval * 4)) * 100 + "%";
  const active = days[index] || days.at(-1);
  const other = day => day.total - day.success - day.failed;

  return (
    <section className="ac-panel ac-trend">
      <div className="ac-row">
        <h2>14 天生成趋势</h2>
        <div role="group" aria-label="生成类型" className="ac-toggle">
          {Object.entries(mediaTypes).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={media === key} onClick={() => { setMedia(key); setIndex(null); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="ac-inline ac-legend">
        <span>{active.date} · 共 <b>{count(active.total)}</b> 次</span>
        <span><i className="ac-done" />成功 <b>{count(active.success)}</b></span>
        <span><i className="ac-failed" />失败 <b>{count(active.failed)}</b></span>
        <span><i className="ac-other" />其他 <b>{count(other(active))}</b></span>
      </div>
      <div className="ac-plot" onMouseLeave={() => setIndex(null)}>
        {[4, 3, 2, 1, 0].map(n => (
          <div key={n} className="ac-gridline" style={{ bottom: n * 25 + "%" }}><span>{count(n * interval)}</span></div>
        ))}
        {days.map((day, i) => {
          const summary = `${day.date} ${mediaTypes[media]}共 ${day.total} 次，成功 ${day.success}，失败 ${day.failed}，其他 ${other(day)}`;
          return (
            <div className="ac-day" key={day.date} data-active={day === active}
              onMouseEnter={() => setIndex(i)} onClick={() => setIndex(i)} onFocus={() => setIndex(i)}>
              <div role="img" tabIndex={0} aria-label={summary} className="ac-bars">
                <div className="ac-other" style={{ height: height(other(day)) }} />
                <div className="ac-failed" style={{ height: height(day.failed) }} />
                <div className="ac-done" style={{ height: height(day.success) }} />
              </div>
              <span>{day.date}</span>
            </div>
          );
        })}
      </div>
      <p className="ac-note">
        {media === "images" ? "按图片任务发起日统计，不含视频内配图。" : "按视频任务发起日统计，同一项目续跑、修改和导出不重复计数。"}
      </p>
    </section>
  );
}

function Distribution({ title, rows, label }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <section className="ac-panel ac-distribution">
      <h2>{title}</h2>
      {!rows.length && <p className="ac-note">暂无数据</p>}
      {[...rows].sort(byCount).map(row => {
        const percent = total ? row.count / total * 100 : 0;
        const share = percent > 0 && percent < .1 ? "<0.1" : Math.round(percent * 10) / 10;
        return <div key={row.provider ?? row.status}>
          <div className="ac-row"><span>{label(row)}</span><span>{count(row.count)} <small>{share}%</small></span></div>
          <div className="ac-meter"><div style={{ width: percent + "%" }} /></div>
        </div>;
      })}
    </section>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [reload]);

  if (error) return <div role="alert" className="text-danger text-sm">{error}<button type="button" className="ml-3 underline" onClick={() => { setError(""); setReload(value => value + 1); }}>重试</button></div>;
  if (!stats) return <div className="ac-empty" role="status"><LoaderCircle size={16} className="animate-spin" />正在加载数据看板</div>;

  const health = stats.providerHealth || [];
  return (
    <div className="ac-page">
      <PageHead title="数据看板" refresh={() => { setBusy(true); setReload(n => n + 1); }} busy={busy} />
      <section className="ac-stats ac-overview" aria-label="今日概览">
        <Metric label="总用户" value={count(stats.totalUsers)} sub={`今日新增 ${count(stats.todayNewUsers ?? 0)}`} icon={UsersRound} />
        {Object.entries(mediaTypes).map(([key, label]) => (
          <Metric key={key} label={`今日${label}生成`} value={count(stats[key]?.today)} sub={`累计 ${count(stats[key]?.total)} 次`}
            icon={key === "images" ? Images : Video} />
        ))}
        <Metric label="今日收入" value={`$${(stats.todayRevenue ?? 0).toFixed(2)}`} sub="美元订单扣除退款" icon={CircleDollarSign} />
        <Metric label="今日成本" value={`$${stats.todayCostUsd ?? 0}`} sub={`累计 $${stats.totalCostUsd ?? 0}`} icon={Coins} />
        <Metric label="待人工复查" value={count(stats.needsReview)} sub="未通过质检" tone={stats.needsReview ? "warning" : undefined} icon={ClipboardCheck} />
      </section>
      <div className={health.length ? "ac-insights" : undefined}>
        <GenerationTrend stats={stats} />
        {health.length > 0 && <section className="ac-panel ac-health">
          <div className="ac-row"><h2>通道健康</h2><span className="ac-note">近 24 小时</span></div>
          <div className="ac-channels">
            {[...health].sort(byCount).map(p => {
              const rate = p.count > 0 ? p.failed / p.count * 100 : 0;
              return <div key={p.provider} className="ac-channel">
                <div><bdi>{p.provider}</bdi><p className="ac-note">{count(p.count)} 次 · 平均 {(p.avgDurationMs / 1000).toFixed(1)} 秒</p></div>
                <span className={rate > 10 ? "text-danger" : "text-success"}>失败率 {rate.toFixed(1)}%</span>
              </div>;
            })}
          </div>
        </section>}
      </div>
      <div className="ac-pair">
        <Distribution title="模型使用分布" rows={stats.providerDistribution} label={row => row.provider} />
        <Distribution title="生成状态分布" rows={stats.statusDistribution} label={row => states[row.status] || row.status} />
      </div>
    </div>
  );
}
