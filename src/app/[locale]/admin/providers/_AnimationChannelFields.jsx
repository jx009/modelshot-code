import { cloneElement } from "react";

function Field({ label, children }) {
  return <label className="block text-xs text-secondary-text space-y-1"><span>{label}</span>{cloneElement(children, { className: `w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-xs text-primary-text focus:outline-none focus:border-primary/50 ${children.props.className || ""}` })}</label>;
}

const EMPTY_PRICING = { inputTokensPer1M: 0, cachedInputTokensPer1M: 0, outputTokensPer1M: 0 };
const whole = event => Math.max(0, Math.round(Number(event.target.value) || 0));

// 动画模型的计价与限额。value 是带 animation* 字段的对象，onChange 接收要合并进去的字段。
export function AnimationSettingsFields({ value, onChange }) {
  const pricing = { ...EMPTY_PRICING, ...value.animationPricing };
  const price = key => event => onChange({ animationPricing: { ...pricing, [key]: whole(event) } });
  return <div className="space-y-3">
    <fieldset className="rounded-[12px] border border-divider p-4 space-y-3">
      <legend className="px-1 text-xs text-secondary-text">Token 计价（每百万 token 的积分）</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="输入 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.inputTokensPer1M} onChange={price("inputTokensPer1M")} /></Field>
        <Field label="缓存输入 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.cachedInputTokensPer1M} onChange={price("cachedInputTokensPer1M")} /></Field>
        <Field label="输出 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.outputTokensPer1M} onChange={price("outputTokensPer1M")} /></Field>
      </div>
      <p className="text-xs text-secondary-text">每次模型调用后按实际 token 用量扣费，单次不足 1 积分按 1 积分计。输入包含对话历史、工具定义与文件内容；缓存输入是上游命中 prompt cache 的部分。三个单价都为 0 时不扣费。</p>
    </fieldset>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="最大输出 token 数（1000–100000）"><input required type="number" min="1000" max="100000" step="1000" value={value.animationMaxOutputTokens ?? 16000} onChange={event => onChange({ animationMaxOutputTokens: whole(event) })} /></Field>
      <Field label="余额阈值（积分）"><input required type="number" min="0" max="10000" step="1" value={value.animationMinBalance ?? 10} onChange={event => onChange({ animationMinBalance: whole(event) })} /></Field>
    </div>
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
