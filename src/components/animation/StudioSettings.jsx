"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Palette, SlidersHorizontal } from "lucide-react";
import { useDecision } from "./DirectorControls";
import "./studio-settings.css";

export function SettingsPages({ zh, page, choose }) {
  return <div className="vs-settings-pages" role="group" aria-label={zh ? "高级选项" : "Advanced options"}>
    <button type="button" aria-pressed={page === "settings"} onClick={() => choose("settings")}>{zh ? "项目设置" : "Project"}</button>
    <button type="button" aria-pressed={page === "usage"} onClick={() => choose("usage")}>{zh ? "用量明细" : "Usage"}</button>
  </div>;
}

export function DesignEntry({ zh, design, open, disabled, children }) {
  const content = <>
    <Palette size={16}/><span>{zh ? "视觉约束" : "Design locks"}</span>
    {design?.color && <span className="vs-color-swatch" style={{backgroundColor:design.color}} title={design.color}/>}
    {design?.subject && <small>{zh ? "角色已锁定" : "Character set"}</small>}
    {open ? <ChevronRight size={16}/> : <ChevronDown className="vs-fold-icon" size={16}/>}
  </>;
  return open ? <button type="button" className="vs-setting-link" disabled={disabled} aria-haspopup="dialog" onClick={open}>{content}</button> :
    <details><summary className="vs-setting-link">{content}</summary>{children}</details>;
}

function RateFacts({ model, zh, capabilities }) {
  const { inputTokensPer1M, cachedInputTokensPer1M, outputTokensPer1M } = model.pricing;
  const services = [model.vision && (zh ? "识图" : "Vision"), model.frameVision && (zh ? "读取暂停帧" : "Paused frames"),
    model.webSearch && (zh ? "联网" : "Web")].filter(Boolean);
  return <div className="vs-rates">
    <small>{zh ? "每百万 token 所需积分" : "Credits per million tokens"}</small>
    <dl className="vs-rate-grid">
      <div><dt>{zh ? "未缓存输入" : "Uncached input"}</dt><dd>{inputTokensPer1M}</dd></div>
      <div><dt>{zh ? "缓存输入" : "Cached input"}</dt><dd>{cachedInputTokensPer1M}</dd></div>
      <div><dt>{zh ? "输出" : "Output"}</dt><dd>{outputTokensPer1M}</dd></div>
    </dl>
    <dl className="vs-facts">
      <div><dt>{zh ? "最低余额" : "Minimum balance"}</dt><dd>{model.minBalance} {zh ? "积分" : "credits"}</dd></div>
      {capabilities && <>
        <div><dt>{zh ? "单次自查" : "Visual review"}</dt><dd>{model.reviewFrames ? (zh ? `最多 ${model.reviewFrames} 帧` : `Up to ${model.reviewFrames} frames`) : (zh ? "关闭" : "Off")}</dd></div>
        {!!services.length && <div><dt>{zh ? "支持" : "Supports"}</dt><dd>{services.join(" · ")}</dd></div>}
      </>}
    </dl>
    <small>{zh ? "每次调用合计后向上取整。视频制作会自动修正，校验失败且未保存成果的尝试不扣积分。" : "Charges round up per call. Video production retries automatically. Failed checks with no saved work cost no credits."}</small>
  </div>;
}

export function DirectorRates({ model, zh, next, expanded }) {
  return <details open={expanded || undefined}>
    <summary className="vs-setting-link"><SlidersHorizontal size={16}/>
      <span>{next ? (zh ? "下次修改的能力与费率" : "Next edit: features & rates") : (zh ? "能力与费率" : "Features & rates")}</span>
      <ChevronDown className="vs-fold-icon" size={16}/>
    </summary>
    <RateFacts model={model} zh={zh} capabilities/>
  </details>;
}

// Billing disclosures stay visible, including for paid retries and model changes.
export function BillingReview({ zh, model, previous, price, notes = [], capabilities = false }) {
  const lines = notes.filter(Boolean).flatMap(note => note.split("\n")).map(line => line.trim()).filter(Boolean);
  return <div className="vs-billing-review">
    {price && <strong>{price}</strong>}
    {!!lines.length && <ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    {previous && <section><h3>{zh ? "当前" : "Current"} · {previous.label}</h3><RateFacts model={previous} zh={zh} capabilities/></section>}
    <section><h3>{previous && (zh ? "切换到 · " : "Switch to · ")}{model.label}</h3><RateFacts model={model} zh={zh} capabilities={capabilities}/></section>
  </div>;
}

// Keep the choice in the same dialog as the price. Closing, navigating away
// or choosing the foreground action never grants permission to keep billing.
export async function confirmProduction(ask, { zh, model, price, notes, title, accept, ready, background, capabilities }) {
  const t = (cn, en) => zh ? cn : en;
  const offer = Boolean(ready || background);
  const foreground = t("仅本页制作", "Run in this tab");
  const notice = offer
    ? t("后台制作会在切换标签或关页后继续计费，直到需要确认、暂停或完成。仅本页制作时，页面隐藏后不再发起新步骤。",
        "Background production and billing continue after leaving until review, pause or completion. In this tab, new steps start only while visible.")
    : t("请保持本页可见。页面隐藏后不再发起新步骤。", "Keep this tab visible to start each new step.");
  const choice = await ask(<BillingReview zh={zh} model={model} price={price} notes={[...notes, notice]} capabilities={capabilities}/>,
    title, offer ? t("授权后台制作并计费", "Allow background billing and start") : accept,
    undefined, offer && !background ? foreground : undefined);
  if (!choice) return null;
  return { background: offer && choice === true };
}

export async function confirmResume(ask, {zh,ready,model,capabilities=false,writingStage}) {
  const t=(a,b)=>zh?a:b;
  const title=t("从保存处继续","Resume from checkpoint");
  const price=writingStage==="review" ? t("从已保存的初稿继续审校，后续请求按实际用量计费。","Resume review of the saved draft. Further requests are billed by usage.")
    : writingStage ? t("从已保存的进度继续，后续请求按实际用量计费。","Resume from the last saved step. Further requests are billed by usage.")
      : t("保留已完成的画面和配音，后续请求按实际用量计费。","Saved artwork and narration are kept. Further requests are billed by usage.");
  if (model) return confirmProduction(ask,{zh,model,price,notes:[],title,accept:t("继续制作","Resume"),ready,capabilities});
  const choice=await ask(price,title,ready?t("关页后继续制作并计费","Continue and bill in background"):t("继续制作","Resume"),
    undefined,ready?t("仅本页制作","Run in this tab"):undefined);
  return choice?{background:!!ready && choice===true}:null;
}

export function BillingPermission({ zh, ready, checked, change, next, disabled }) {
  return <label className="vs-setting-check">
    <input type="checkbox" disabled={disabled || (!ready && !checked)} checked={checked} onChange={e => change(e.target.checked)}/>
    <span>{next ? (zh ? "下一版允许后台生成并计费" : "Allow background billing next version") : (zh ? "允许后台生成并计费" : "Allow background generation and billing")}
      <small>{ready ? (zh ? "关页后继续制作，直到需要确认、暂停或完成。" : "Continues after closing until review, pause or completion.") :
        (zh ? "后台制作暂不可用，请保持页面打开。" : "Background work is unavailable. Keep this page open.")}</small>
    </span>
  </label>;
}

export function PauseLimit({ zh, value, change, spent, disabled }) {
  const amount = Number(value);
  const invalid = !Number.isInteger(amount) || amount > 1000000 || amount < (spent == null ? 1 : 0) || (amount > 0 && amount <= spent);
  return <label className="vs-pause-limit">
    <span>{zh ? "本版积分暂停线" : "Pause this version at"}</span>
    <span className="vs-limit-input">
      <input type="number" step="1" min={spent == null ? 1 : 0} max={1000000} placeholder={zh ? "不限" : "No limit"} disabled={disabled}
        value={value} aria-invalid={!!value && invalid} onChange={e => change(e.target.value)}/>
      <span>{zh ? "积分" : "credits"}</span>
    </span>
    {value && invalid ? <span role="alert">{spent != null && amount > 0 && amount <= spent ?
      (zh ? `请输入大于已用 ${spent} 积分的整数，或清空。` : `Enter a whole number above ${spent}, or clear the field.`) :
      (zh ? "请输入 1 到 1,000,000 之间的整数，或清空。" : "Enter a whole number from 1 to 1,000,000 or clear the field.")}</span> :
      <small>{zh ? "每步结算后检查，最后一步可能超过暂停线。" : "Checked after each step. The final step may exceed the limit."}</small>}
  </label>;
}

export function ProductionLimits({run,zh,busy,ready,save}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,dialog]=useDecision(zh);
  const [pauseAt,limit]=useState(run.usage.pauseAt || "");
  const [background,allow]=useState(run.usage.background);
  const amount=Number(pauseAt);
  const changed=amount!==run.usage.pauseAt || background!==run.usage.background;
  const invalid=!Number.isInteger(amount) || amount<0 || amount>1000000 || amount>0 && amount<=run.usage.credits;
  async function confirm() {
    if (busy || !changed || invalid) return;
    const impact=background?t("确认后，本版恢复或审稿通过后，即使关页也可继续制作并计费。","After you resume or approve, production and billing can continue after leaving."):
      t("恢复或审稿通过后，仅在页面可见时发起后续步骤。","After approval or resume, only a visible tab can start the next step.");
    const price=amount?t(`本版累计达到 ${amount} 积分后暂停。最后一次请求可能超过该金额。`,`Pause after ${amount} credits this version. The last step may exceed this amount.`):t("不设积分暂停线。","No spending pause threshold.");
    if (!await ask(`${impact}\n${price}`,t("确认本轮制作设置","Confirm settings"),t("保存，不立即恢复","Save without resuming"))) return;
    save({background,pauseAt:amount,revision:run.revision});
  }
  return <section className="vs-setting-group">
    <h3>{t("本轮制作设置", "Production settings")}</h3>
    {dialog}
    <PauseLimit zh={zh} value={pauseAt} change={limit} spent={run.usage.credits} disabled={busy}/>
    <BillingPermission zh={zh} ready={ready} checked={background} change={allow} disabled={busy}/>
    <button type="button" className="vs-setting-action" disabled={busy || invalid || !changed} onClick={confirm}>{t("保存设置", "Save settings")}</button>
  </section>;
}
