import { channelPresets, channelStyles, MAX_ANIMATION_STYLES } from "@/lib/video/animation-styles";
import { ANIMATION_API_FORMATS, ANIMATION_PRICING_DEFAULTS, ANIMATION_REASONING_EFFORTS, CREDITS_PER_CNY, animationCharge, animationCreditRates, validAnimationPricing } from "@/lib/studio/animation-channels";
import { cloneElement, useState } from "react";

function Field({ label, children }) {
  return <label className="block text-xs text-secondary-text space-y-1"><span>{label}</span>{cloneElement(children, { className: `w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-xs text-primary-text focus:outline-none focus:border-primary/50 ${children.props.className || ""}` })}</label>;
}

const EMPTY_PRICING = { inputTokensPer1M: "", cachedInputTokensPer1M: "", outputTokensPer1M: "", ...ANIMATION_PRICING_DEFAULTS };
const FORMAT_LABELS = { chat: "/v1/chat/completions（默认）", responses: "/v1/responses", messages: "/v1/messages" };
const whole = event => Math.max(0, Math.round(Number(event.target.value) || 0));
const sample = { inputTokens: 10000, cachedInputTokens: 10000, outputTokens: 1000 };
const format = value => value.toLocaleString("zh-CN", { maximumFractionDigits: 12 });

// 动画模型的计价与限额。value 是带 animation* 字段的对象，onChange 接收要合并进去的字段。
export function AnimationSettingsFields({ value, onChange }) {
  const styles = channelStyles(value.animationStyles);
  const [editing, setEditing] = useState("");
  const style = styles.find(item=>item.id===editing) || styles[0];
  const missing = channelPresets.filter(item=>!styles.some(s=>s.id===item.id));
  const room = MAX_ANIMATION_STYLES - styles.length;
  function addStyle(id) {
    onChange({animationStyles:[...styles,{...channelPresets[0],id,zh:"新风格",en:"New",title:"New",brief:"主体清晰，转场连贯。"}]});
    setEditing(id);
  }
  const pricing = { ...EMPTY_PRICING, ...value.animationPricing };
  const price = key => event => onChange({ animationPricing: { ...pricing, [key]: event.target.value === "" ? "" : Number(event.target.value) } });
  const rates = validAnimationPricing(pricing) ? animationCreditRates(pricing) : null;
  return <div className="space-y-3">
    <p className="col-span-full text-xs text-secondary-text">保存已启用的动画通道前会向供应商发起一次小额连接测试，确认工具调用和 token 用量上报。验证失败不会保存。</p>
    <fieldset className="rounded-[12px] border border-divider p-4 space-y-3">
      <legend className="px-1 text-xs text-secondary-text">模型单价（美元 / 百万 Token）</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="未缓存输入"><input required type="number" min="0" max="1000000" step="0.0001" value={pricing.inputTokensPer1M} onChange={price("inputTokensPer1M")} /></Field>
        <Field label="缓存输入"><input required type="number" min="0" max="1000000" step="0.0001" value={pricing.cachedInputTokensPer1M} onChange={price("cachedInputTokensPer1M")} /></Field>
        <Field label="输出"><input required type="number" min="0" max="1000000" step="0.0001" value={pricing.outputTokensPer1M} onChange={price("outputTokensPer1M")} /></Field>
        <Field label="结算汇率（元 / 美元）"><input required type="number" min="0.0001" max="100" step="0.0001" value={pricing.cnyPerUsd} onChange={price("cnyPerUsd")} /></Field>
        <Field label="扣费倍率（1 为原价，0.1 为一折）"><input required type="number" min="0" max="1000" step="0.0001" value={pricing.multiplier} onChange={price("multiplier")} /></Field>
        <div className="text-xs text-secondary-text space-y-1">
          <p>折算后（1 元 = {CREDITS_PER_CNY} 积分）</p>
          <p className="py-2 text-primary-text font-medium break-words">{rates ? `1 美元 = ${format(Number((pricing.cnyPerUsd * CREDITS_PER_CNY * pricing.multiplier).toFixed(8)))} 积分` : "—"}</p>
        </div>
      </div>
      {rates && <div className="rounded-[10px] bg-bg-page px-3 py-2 text-xs leading-relaxed text-secondary-text" aria-live="polite">
        <p>每百万 Token 折合积分　未缓存输入 {format(rates.inputTokensPer1M)} · 缓存输入 {format(rates.cachedInputTokensPer1M)} · 输出 {format(rates.outputTokensPer1M)}</p>
        <p>单次示例　未缓存输入 1 万、缓存输入 1 万、输出 1 千，<strong className="text-primary-text">扣 {format(animationCharge(pricing, sample))} 积分</strong></p>
      </div>}
      <p className="text-xs leading-relaxed text-secondary-text">每次调用的美元金额 × 结算汇率 × {CREDITS_PER_CNY} × 扣费倍率，最后向上取整。缓存命中只计一次。倍率为 0 时模型免费。配音和导出按各自配置计费。</p>
    </fieldset>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="单步输出预算 token 数（1000–100000）"><input required type="number" min="1000" max="100000" step="1000" value={value.animationMaxOutputTokens ?? 16000} onChange={event => onChange({ animationMaxOutputTokens: whole(event) })} /></Field>
      <Field label="关键帧自查（每版 0–12 张，0 关闭）"><input type="number" required min="0" max="12" disabled={value.animationSupportsVision === false} value={value.animationReviewFrames ?? 0} onChange={event => onChange({ animationReviewFrames: whole(event) })} /></Field>
      <label className="text-xs text-secondary-text"><input type="checkbox" checked={value.animationSupportsVision !== false} onChange={event => onChange({ animationSupportsVision: event.target.checked })} /> 支持图片输入（自查需隔离渲染服务，按实际 token 计费）</label>
      <Field label="余额阈值（积分）"><input required type="number" min="0" max="10000" step="1" value={value.animationMinBalance ?? ""} onChange={event => onChange({ animationMinBalance: event.target.value === "" ? "" : whole(event) })} /></Field>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="调用格式"><select value={value.animationApiFormat || "chat"} onChange={event => onChange({ animationApiFormat: event.target.value })}>
        {ANIMATION_API_FORMATS.map(format => <option key={format} value={format}>{FORMAT_LABELS[format]}</option>)}
      </select></Field>
      <Field label="思考强度"><select value={value.animationReasoningEffort || ""} onChange={event => onChange({ animationReasoningEffort: event.target.value })}>
        <option value="">模型默认（不指定）</option>
        {ANIMATION_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{effort}</option>)}
      </select></Field>
    </div>
    <label className="block text-xs text-secondary-text"><input type="checkbox" checked={Boolean(value.animationLimitOutput)} onChange={event => onChange({ animationLimitOutput: event.target.checked })} /> 把单步输出预算作为硬上限发给模型（默认不限制，由模型自行决定输出和思考的长度）</label>
    <p className="text-xs text-secondary-text">单步输出预算用于规划每步画几镜和费用预估。调用格式和思考强度都需要通道与模型支持，保存时的连接测试会按所选设置发起。思考越强越慢、越贵；不限制时单次调用的费用没有上限，开启硬上限后思考也计入其中。联网调研不使用思考强度。/v1/messages 必须带上限，不限制时按 128000 发送。</p>
    <label className="block text-xs text-secondary-text"><input type="checkbox" checked={Boolean(value.animationStreaming)} onChange={event => onChange({ animationStreaming: event.target.checked })} /> 流式接收模型输出（通道必须支持流式工具调用与 include_usage，整步结束再保存）</label>
    <p className="text-xs text-secondary-text">旁白由「视频旁白与音色」中指定的豆包语音通道合成。动画模型只负责导演与画面，不需要支持音频输出。</p>
    <details className="rounded-xl border border-divider p-3 text-xs text-secondary-text">
      <summary className="cursor-pointer">风格库与网络素材</summary>
      <div className="mt-3 space-y-3">
        <label className="block"><input type="checkbox" checked={Boolean(value.animationSupportsWebSearch)} onChange={event => onChange({ animationSupportsWebSearch: event.target.checked })} /> 允许用户启用联网调研（通道需兼容 web_search_options 和 URL 来源标注）</label>
        <label><input type="checkbox" checked={Boolean(value.animationPexels)} onChange={event => onChange({ animationPexels: event.target.checked })} /> 启用 Pexels 图片搜索</label>
        <Field label="Pexels API Key（留空保留原密钥）"><input type="password" autoComplete="new-password" value={value.pexelsKey || ""} onChange={event => onChange({ pexelsKey: event.target.value })} /></Field>
        {style && <Field label={`视频风格（${styles.length} / ${MAX_ANIMATION_STYLES}）`}>
          <select value={style.id} onChange={event=>setEditing(event.target.value)}>
            {styles.map(item=><option key={item.id} value={item.id}>{item.zh} · {item.en}</option>)}
          </select>
        </Field>}
        {style && <div className="grid gap-2 sm:grid-cols-3" key={style.id}>
          {Object.entries({ zh: "中文名", en: "英文名", title: "封面标题", paper: "背景", ink: "文字", accent: "强调色", brief: "风格描述" }).map(([key, label]) => <Field label={label} key={key}><input value={style[key]} maxLength={({zh:30,en:40,title:16,brief:500})[key]} type={["ink", "paper", "accent"].includes(key) ? "color" : "text"} onChange={event => onChange({ animationStyles: styles.map(item => item === style ? { ...item, [key]: event.target.value } : item) })} /></Field>)}
          <button type="button" onClick={() => onChange({ animationStyles: styles.filter(item=>item!==style) })}>删除当前风格</button>
        </div>}
        <div className="flex flex-wrap gap-4">
          <button type="button" className="text-primary" disabled={room<=0} onClick={()=>addStyle("style-"+crypto.randomUUID())}>添加风格</button>
          {missing.length>0 && room>=missing.length && <button type="button" className="text-primary"
            onClick={()=>onChange({animationStyles:[...styles,...missing]})}>补齐 {missing.length} 套预设，保留已有修改</button>}
          <button type="button" onClick={() => onChange({ animationStyles:channelPresets })}>恢复全部预设</button>
        </div>
      </div>
    </details>
    <p className="text-xs text-secondary-text">模型必须支持 OpenAI 兼容的工具调用（Function Calling）。用户可用积分低于阈值时不再发起模型调用；阈值应不小于单次调用可能产生的最高费用。</p>
  </div>;
}

export function AnimationChannelFields({ channel, setChannel }) {
  const set = patch => setChannel(value => ({ ...value, ...patch }));
  return <div className="space-y-3">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="显示名称"><input required value={channel.displayName} maxLength={100} onChange={event => set({ displayName: event.target.value })} placeholder="用户看到的名称" /></Field>
      <Field label="模型名"><input required value={channel.model} maxLength={128} onChange={event => set({ model: event.target.value })} placeholder="支持工具调用的模型 ID" /></Field>
      <Field label="API Key"><input required={!channel.reuseConnectionFrom} type="password" value={channel.apiKey} maxLength={4096} onChange={event => set({ apiKey: event.target.value })} placeholder={channel.reuseConnectionFrom ? "复用已有连接" : "sk-…"} /></Field>
      <Field label="Base URL（API 前缀）"><input required={!channel.reuseConnectionFrom} type="url" value={channel.baseURL} maxLength={500} onChange={event => set({ baseURL: event.target.value })} placeholder="OpenAI 兼容接口前缀，通常以 /v1 结尾" /></Field>
    </div>
    <AnimationSettingsFields value={channel} onChange={set} />
  </div>;
}
