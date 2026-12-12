import { animationStyles } from "@/lib/video/animation-styles";
import { cloneElement } from "react";

function Field({ label, children }) {
  return <label className="block text-xs text-secondary-text space-y-1"><span>{label}</span>{cloneElement(children, { className: `w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-xs text-primary-text focus:outline-none focus:border-primary/50 ${children.props.className || ""}` })}</label>;
}

const EMPTY_PRICING = { inputTokensPer1M: "", cachedInputTokensPer1M: "", outputTokensPer1M: "" };
const whole = event => Math.max(0, Math.round(Number(event.target.value) || 0));

// 动画模型的计价与限额。value 是带 animation* 字段的对象，onChange 接收要合并进去的字段。
export function AnimationSettingsFields({ value, onChange }) {
  const voices = value.animationVoices || [];
  const styles = value.animationStyles || animationStyles;
  const pricing = { ...EMPTY_PRICING, ...value.animationPricing };
  const price = key => event => onChange({ animationPricing: { ...pricing, [key]: event.target.value === "" ? "" : whole(event) } });
  return <div className="space-y-3">
    <p className="col-span-full text-xs text-secondary-text">保存已启用的动画通道前会向供应商发起一次小额连接测试，确认工具调用和 token 用量上报。验证失败不会保存。</p>
    <fieldset className="rounded-[12px] border border-divider p-4 space-y-3">
      <legend className="px-1 text-xs text-secondary-text">Token 计价（每百万 token 的积分）</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="输入 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.inputTokensPer1M} onChange={price("inputTokensPer1M")} /></Field>
        <Field label="缓存输入 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.cachedInputTokensPer1M} onChange={price("cachedInputTokensPer1M")} /></Field>
        <Field label="输出 token 单价"><input required type="number" min="0" max="1000000" step="1" value={pricing.outputTokensPer1M} onChange={price("outputTokensPer1M")} /></Field>
      </div>
      <p className="text-xs text-secondary-text">每次模型调用后按实际 token 用量扣费，单次不足 1 积分按 1 积分计。输入包含对话历史、工具定义与文件内容；缓存输入是上游命中 prompt cache 的部分。请逐项填写，三个单价均明确设为 0 时不扣费。</p>
    </fieldset>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="最大输出 token 数（1000–100000）"><input required type="number" min="1000" max="100000" step="1000" value={value.animationMaxOutputTokens ?? 16000} onChange={event => onChange({ animationMaxOutputTokens: whole(event) })} /></Field>
      <Field label="每版最多模型调用次数"><input type="number" required min="4" max="64" value={value.animationMaxSteps ?? 24} onChange={event => onChange({ animationMaxSteps: whole(event) })} /></Field>
      <Field label="关键帧自查（每版 0–12 张，0 关闭）"><input type="number" required min="0" max="12" disabled={value.animationSupportsVision === false} value={value.animationReviewFrames ?? 0} onChange={event => onChange({ animationReviewFrames: whole(event) })} /></Field>
      <label className="text-xs text-secondary-text"><input type="checkbox" checked={value.animationSupportsVision !== false} onChange={event => onChange({ animationSupportsVision: event.target.checked })} /> 支持图片输入（自查需隔离渲染服务，按实际 token 计费）</label>
      <Field label="余额阈值（积分）"><input required type="number" min="0" max="10000" step="1" value={value.animationMinBalance ?? ""} onChange={event => onChange({ animationMinBalance: event.target.value === "" ? "" : whole(event) })} /></Field>
    </div>
    <label className="block text-xs text-secondary-text"><input type="checkbox" checked={Boolean(value.animationStreaming)} onChange={event => onChange({ animationStreaming: event.target.checked })} /> 流式接收模型输出（通道必须支持流式工具调用与 include_usage，整步结束再保存）</label>
    <Field label="同模型原生旁白 · 音色 ID（可选）"><input maxLength={64} value={value.animationAudioVoice || ""} onChange={event => onChange({ animationAudioVoice: event.target.value })} placeholder="留空交给模型决定（接口需支持）" /></Field>
    <p className="text-xs text-secondary-text">讲解视频默认向当前模型请求人声，需要兼容 Chat Completions 音频输出。留空不传 voice 参数；若通道要求指定音色，请填写一个支持的 ID；填写音色 ID 后，保存启用的通道或测试连接时将额外付费试读一句，验证非流式 MP3、媒体检测服务与 token 用量。每段旁白调用一次，按本通道输入和输出 token 价格计费，不调用独立配音模型。</p>
    <details className="rounded-xl border border-divider p-3 text-xs text-secondary-text">
      <summary>原生音色库 · {voices.length} 个（可选）</summary>
      <p className="my-2">只填当前动画模型实际支持的音色。AI 可以按内容选择，用户也能指定。名称可包含适用语气。</p>
      {voices.map((voice,i) => <div key={i} className="my-2 flex gap-2">
        {["id","label"].map(key => <Field key={key} label={key === "id" ? "音色 ID" : "显示名称"}><input required maxLength={key === "id" ? 64 : 40} value={voice[key]} onChange={e => onChange({ animationVoices: voices.map((v,j) => i === j ? { ...v, [key]:e.target.value } : v) })}/></Field>)}
        <button type="button" onClick={() => onChange({ animationVoices: voices.filter((_,j) => i !== j) })}>移除</button>
      </div>)}
      <button type="button" className="text-primary" disabled={voices.length >= 24} onClick={() => onChange({ animationVoices:[...voices,{ id:"", label:"" }] })}>＋ 添加音色</button>
    </details>
    <details className="rounded-xl border border-divider p-3 text-xs text-secondary-text">
      <summary className="cursor-pointer">风格库与网络素材</summary>
      <div className="mt-3 space-y-3">
        <label className="block"><input type="checkbox" checked={Boolean(value.animationSupportsWebSearch)} onChange={event => onChange({ animationSupportsWebSearch: event.target.checked })} /> 允许用户启用联网调研（通道需兼容 web_search_options 和 URL 来源标注）</label>
        <label><input type="checkbox" checked={Boolean(value.animationPexels)} onChange={event => onChange({ animationPexels: event.target.checked })} /> 启用 Pexels 图片搜索</label>
        <Field label="Pexels API Key（留空保留原密钥）"><input type="password" autoComplete="new-password" value={value.pexelsKey || ""} onChange={event => onChange({ pexelsKey: event.target.value })} /></Field>
        {styles.map((style, index) => <div className="grid gap-2 sm:grid-cols-3" key={style.id}>
          {Object.entries({ zh: "中文名", en: "英文名", title: "封面标题", paper: "背景", ink: "文字", accent: "强调色", brief: "风格描述" }).map(([key, label]) => <Field label={label} key={key}><input value={style[key]} type={["ink", "paper", "accent"].includes(key) ? "color" : "text"} onChange={event => onChange({ animationStyles: styles.map(item => item === style ? { ...item, [key]: event.target.value } : item) })} /></Field>)}
          <button type="button" onClick={() => onChange({ animationStyles: styles.filter((_, i) => i !== index) })}>删除风格</button>
        </div>)}
        <button type="button" className="mr-4 text-primary" disabled={styles.length >= 20} onClick={() => onChange({ animationStyles: [...styles, { ...animationStyles[0], id: `style-${Date.now()}`, zh: "新风格", en: "New" }] })}>添加风格</button>
        <button type="button" onClick={() => onChange({ animationStyles })}>恢复预设</button>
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
