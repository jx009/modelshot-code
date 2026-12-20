"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, LoaderCircle, ReceiptText, RotateCcw } from "lucide-react";
import { api } from "@/lib/client-api";
import { downloadBlob } from "@/lib/video/export";
import { animationMessage } from "./messages";
import { productionTotals } from "./production-time";

const PAGE_SIZE = 12;
const stages = {
  voice: ["配音", "Speech"], research: ["调研", "Research"], visual: ["画面", "Artwork"],
  review: ["自查", "Review"], script: ["脚本", "Script"],
};
const rateUnits = { characters: ["100 字", "100 chars"], seconds: ["10 秒", "10 s"], minutes:["分钟","min"], clip: ["段", "clip"] };
const number = value => typeof value === "number" ? value.toLocaleString("en-US", {maximumFractionDigits: 12}) : value;
const credits = (value, zh) => zh ? `${number(value)} 积分` : `${number(value)} ${value === 1 ? "credit" : "credits"}`;

// Keep the ledger off the preview's critical path. No per-step polling and no
// dependence on the export history's page size when calculating project spend.
export function useProductionCredits(url, run, exportRevision, visible) {
  const [result, setResult] = useState(null);
  const version = run?.version;
  // A held charge can settle while the run stays paused. Refresh that
  // snapshot without turning every background step into a ledger request.
  const settled = run && run.status !== "running" ? `${run.steps}:${run.usage.credits}` : "";
  const key = run && `${url}:${run.id}:${run.status}:${settled}:${exportRevision}`;
  useEffect(() => {
    if (!visible || !key || !version) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const summary = await api(`${url}&statement=${version}&summary=1`, { signal: controller.signal });
        if (!controller.signal.aborted && summary?.version === version && Array.isArray(summary.steps)) {
          setResult({ key, summary });
        }
      } catch {
        // Keep the known step charge visible if the independent summary fails.
        if (!controller.signal.aborted) setResult(null);
      }
    }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, url, version, visible]);
  return result?.key === key ? result?.summary : null;
}

export function ProductionSpend({ run, summary, zh, open, active }) {
  const totals = productionTotals(run, summary);
  const value = credits(totals?.versionCredits ?? run.usage.credits, zh);
  return <button type="button" className="vs-production-spend" onClick={open} aria-pressed={active}>
    <ReceiptText size={14} aria-hidden="true"/>
    <span>{totals ? (zh ? "本版消耗" : "This version") : (zh ? "制作步骤" : "Steps")} <b>{value}</b></span>
    {totals && run.version > 1 && <span>{zh ? "项目累计" : "Project total"} <b>{credits(totals.projectCredits, zh)}</b></span>}
    <span>{zh ? "明细" : "Details"}<ChevronRight size={13} aria-hidden="true"/></span>
  </button>;
}

function shotLabel(shots, zh) {
  return zh ? `第 ${shots.join("、")} 镜` : `${shots.length === 1 ? "Shot" : "Shots"} ${shots.join(", ")}`;
}

function ChargeRow({ charge, index, zh }) {
  const { voice, shots = [], stage, refundedAt, creditsCharged } = charge;
  const speech = voice && voice.billingUnit !== "tokens";
  const label = stages[stage]?.[zh ? 0 : 1] || (zh ? "制作" : "Production");
  const step = charge.step ?? index + 1;
  const tokens = [[zh ? "输入" : "Input", charge.inputTokens], [zh ? "缓存" : "Cached", charge.cachedInputTokens],
    [zh ? "输出" : "Output", charge.outputTokens]].filter(([, value]) => value != null);
  const unit = rateUnits[voice?.billingUnit]?.[zh ? 0 : 1];
  const facts = [];
  if (shots.length > 1) facts.push([zh ? "镜头" : "Shots", shots.join(zh ? "、" : ", ")]);
  if (speech && unit && voice.billingRate != null) {
    facts.push([zh ? "配音单价" : "Speech rate", `${credits(voice.billingRate, zh)} / ${unit}`]);
  }
  if (!speech) for (const [name, value] of tokens) facts.push([name, `${number(value)} tokens`]);
  const usage = speech ? [
    voice.units != null && `${number(voice.units)} ${zh ? "字" : "chars"}`,
    voice.audioMs != null && `${(voice.audioMs / 1000).toFixed(3)} ${zh ? "秒" : "s"}`,
  ].filter(Boolean).join(" · ") : tokens.length ? `${number(tokens.reduce((sum, [, value]) => sum + value, 0))} tokens` : "";
  const caption = shots.length === 1 ? shotLabel(shots, zh) : shots.length ? (zh ? `${shots.length} 个镜头` : `${shots.length} shots`) : "";
  const content = <>
    <span className="vs-step-index"><span className="sr-only">{zh ? "步骤 " : "Step "}</span>{String(step).padStart(2, "0")}</span>
    <span className="vs-step-info"><strong>{[caption, label].filter(Boolean).join(" · ")}</strong>{usage && <small>{usage}</small>}</span>
    <span className="vs-step-cost" data-refund={!!refundedAt}>
      {refundedAt && <small>{zh ? "已退款" : "Refunded"}</small>}{credits(creditsCharged, zh)}
    </span>
    {facts.length > 0 && <ChevronDown className="vs-fold-icon" size={14} aria-hidden="true"/>}
  </>;
  return <li>{facts.length ? <details>
    <summary className="vs-charge-row">{content}</summary>
    <dl className="vs-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </details> : <div className="vs-charge-row">{content}</div>}</li>;
}

function Receipt({ url, version, zh }) {
  const request = useRef(null);
  const [status, setStatus] = useState("idle");
  useEffect(() => () => request.current?.abort(), []);
  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("saving");
    try {
      const doc = await api(`${url}&evidence=${version}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `film-${doc.run}-v${version}.json`);
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally { request.current = null; }
  }
  return <div className="vs-receipt">
    <button type="button" className="vs-setting-action" disabled={status === "saving"} onClick={download}>
      {status === "saving" ? <LoaderCircle size={15} className="motion-safe:animate-spin"/> : <Download size={15}/>}
      {zh ? `下载 V${version} 核对单` : `Download V${version} receipt`}
    </button>
    <small>{zh ? "不含文稿或素材原件" : "Excludes scripts and original media"}</small>
    {status === "error" && <p role="alert">{zh ? "下载失败，请重试。" : "Download failed. Please retry."}</p>}
  </div>;
}

function StatementBody({ url, version, revision, zh }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const cursor = `${revision}:${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    // Skip intermediate versions on rapid clicks. A new billing step refreshes
    // the same version in place, without collapsing expanded rows or losing scroll.
    const timer = setTimeout(async () => {
      try {
        const statement = await api(`${url}&statement=${version}`, { signal: controller.signal });
        if (statement?.version !== version || !Array.isArray(statement.charges)) throw new Error();
        if (!controller.signal.aborted) setResult({ cursor, statement });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ cursor, error: error.code || "REQUEST_FAILED" });
      }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, version, cursor]);

  const current = result?.cursor === cursor;
  if (current && result.error) return <div className="vs-usage-state">
    <p role="alert">{result.error === "REQUEST_FAILED" ? (zh ? "暂时无法读取用量明细。" : "Usage is unavailable.") : animationMessage(result.error, zh)}</p>
    <button type="button" className="vs-setting-action" onClick={() => setAttempt(n => n + 1)}><RotateCcw size={15}/>{zh ? "重新加载" : "Retry"}</button>
  </div>;
  if (!result?.statement) return <div className="vs-usage-state" role="status"><LoaderCircle className="motion-safe:animate-spin" size={20}/>{zh ? "正在读取用量…" : "Loading usage…"}</div>;
  const { versionCredits, projectCredits, reusedShots = [], extras = [], charges } = result.statement;
  const reuse = [...new Set(reusedShots.filter(Boolean))];
  return <section className="vs-statement" aria-busy={!current}>
    <div className="vs-statement-total">
      <dl>{[[zh ? "本版用量" : "This version", versionCredits], [zh ? "项目累计" : "Project total", projectCredits]].map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{number(value)} <small>{zh ? "积分" : value === 1 ? "credit" : "credits"}</small></dd></div>)}</dl>
      <small>{!current ? (zh ? "正在更新…" : "Updating…") : (zh ? "含关联素材和 MP4 导出，已扣除退款。独立试听另计。" : "Includes linked media and MP4 exports, net of refunds. Standalone samples are billed separately.")}</small>
    </div>
    {(!!reuse.length || !!extras.length) && <section className="vs-related-costs">
      <h3>{zh ? "素材、试听与导出" : "Media, samples & exports"}</h3>
      {!!reuse.length && <div><span>{zh ? "复用已付试听" : "Reused paid samples"}<small>{shotLabel(reuse, zh)}</small></span><strong>{credits(0, zh)}</strong></div>}
      {extras.map(({tool, credits: value}) => <div key={tool}><span>{tool === "animation-mp4" ? (zh?"导出 MP4":"Export MP4") : tool === "tts" ? (zh ? "单独配音" : "Separate speech") : (zh ? "生成素材" : "Generated media")}</span><strong>{credits(value, zh)}</strong></div>)}
    </section>}
    <section className="vs-charge-list">
      <h3>{zh ? "制作步骤" : "Production steps"}<span>{charges.length}</span></h3>
      {!!charges.length && <p className="text-xs text-secondary-text">{zh ? "每次调用按当时的积分单价计算，未缓存输入、缓存输入和输出合计后向上取整。配音按所选音色单独计费。" : "Each call uses the agreed credit rates. Uncached input, cached input and output are added before rounding up. Speech follows the selected voice rate."}</p>}
      {charges.length ? <ol>{charges.slice(0, limit).map((charge, index) => <ChargeRow key={`${index}:${charge.step}`} {...{ charge, index, zh }}/>)}</ol> :
        <div className="vs-usage-state"><ReceiptText size={20}/>{zh ? "本版暂无制作步骤扣费" : "No step charges for this version"}</div>}
      {charges.length > limit && <button type="button" className="vs-setting-action" onClick={() => setLimit(n => n + PAGE_SIZE)}>
        {zh ? `显示更多（剩余 ${charges.length - limit} 条）` : `Show more (${charges.length - limit} left)`}<ChevronDown size={14}/>
      </button>}
    </section>
    <Receipt {...{url, version, zh}}/>
  </section>;
}

export default function AnimationStatement({ url, run, zh, exportRevision="" }) {
  const [version, setVersion] = useState(run.version);
  const revision = `${run.steps}:${run.usage.pendingCost}:${run.usage.credits}:${run.status}:${exportRevision}`;
  return <div className="vs-settings">
    <div className="vs-version-switch">
      <button type="button" disabled={version <= 1} onClick={() => setVersion(version - 1)}><ChevronLeft size={16}/>{zh ? "上一版" : "Prev"}</button>
      <span aria-live="polite"><strong>V{version}</strong> / {run.version}</span>
      <button type="button" disabled={version >= run.version} onClick={() => setVersion(version + 1)}>{zh ? "下一版" : "Next"}<ChevronRight size={16}/></button>
    </div>
    <StatementBody key={version} {...{ url, version, revision, zh }}/>
  </div>;
}
