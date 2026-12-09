function Field({ label, children }) {
  return <label className="block text-xs text-secondary-text space-y-1"><span>{label}</span>{cloneElement(children, { className: `w-full bg-bg-page border border-divider rounded-[10px] px-3 py-2 text-xs text-primary-text focus:outline-none focus:border-primary/50 ${children.props.className || ""}` })}</label>;
}

export function AnimationChannelFields({ channel, setChannel }) {
  return <div className="space-y-3">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <Field label="显示名称"><input required value={channel.displayName} maxLength={100} onChange={event => setChannel(value => ({ ...value, displayName: event.target.value }))} placeholder="例如：Deepseek R1 动画" /></Field>
      <Field label="模型名"><input required value={channel.model} maxLength={128} onChange={event => setChannel(value => ({ ...value, model: event.target.value }))} placeholder="支持工具调用的模型 ID" /></Field>
      <Field label="API Key"><input required type="password" value={channel.apiKey} maxLength={4096} onChange={event => setChannel(value => ({ ...value, apiKey: event.target.value }))} placeholder="sk-…" /></Field>
      <Field label="Base URL（API 前缀）"><input required type="url" value={channel.baseURL} maxLength={500} onChange={event => setChannel(value => ({ ...value, baseURL: event.target.value }))} placeholder="例如 https://api.deepseek.com" /></Field>
    </div>

    <fieldset className="rounded-[12px] border border-divider p-4 space-y-3">
      <legend className="px-1 text-xs text-secondary-text">Token 计价（每百万 token 的积分）</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="输入 token 单价">
          <input required type="number" min="0" max="1000000" step="1" value={channel.animationPricing?.inputTokensPer1M || 0} onChange={event => setChannel(value => ({ ...value, animationPricing: { ...value.animationPricing, inputTokensPer1M: Number(event.target.value) } }))} />
        </Field>
        <Field label="缓存输入 token 单价">
          <input required type="number" min="0" max="1000000" step="1" value={channel.animationPricing?.cachedInputTokensPer1M || 0} onChange={event => setChannel(value => ({ ...value, animationPricing: { ...value.animationPricing, cachedInputTokensPer1M: Number(event.target.value) } }))} />
        </Field>
        <Field label="输出 token 单价">
          <input required type="number" min="0" max="1000000" step="1" value={channel.animationPricing?.outputTokensPer1M || 0} onChange={event => setChannel(value => ({ ...value, animationPricing: { ...value.animationPricing, outputTokensPer1M: Number(event.target.value) } }))} />
        </Field>
      </div>
      <p className="text-xs text-secondary-text">每次 Agent 调用后按实际 token 用量扣费。输入 token 包含对话历史、工具定义与文件内容；缓存输入为复用的 prompt cache 部分；输出 token 为模型生成的内容。</p>
    </fieldset>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="最大输出 token 数">
        <input required type="number" min="1000" max="100000" step="1000" value={channel.animationMaxOutputTokens || 16000} onChange={event => setChannel(value => ({ ...value, animationMaxOutputTokens: Number(event.target.value) }))} />
      </Field>
      <Field label="余额阈值（积分）">
        <input required type="number" min="0" max="10000" step="1" value={channel.animationMinBalance || 10} onChange={event => setChannel(value => ({ ...value, animationMinBalance: Number(event.target.value) }))} />
      </Field>
    </div>

    <fieldset className="space-y-2 text-xs text-secondary-text">
      <legend className="font-medium text-primary-text mb-2">模型能力</legend>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={channel.animationSupportsVision !== false} onChange={event => setChannel(value => ({ ...value, animationSupportsVision: event.target.checked }))} />
        支持视觉输入（图片理解）
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={channel.animationSupportsPromptCache || false} onChange={event => setChannel(value => ({ ...value, animationSupportsPromptCache: event.target.checked }))} />
        支持 Prompt Caching（缓存复用）
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={channel.animationSupportsWebSearch || false} onChange={event => setChannel(value => ({ ...value, animationSupportsWebSearch: event.target.checked }))} />
        支持联网搜索
      </label>
    </fieldset>

    <p className="text-xs text-secondary-text">动画模型必须支持 OpenAI 兼容的工具调用（Function Calling）。Agent 会调用 HTML 视频的 27 个工具或 SVG 动画的 6 个工具来生成代码。余额低于阈值时拒绝新建工程。</p>
  </div>;
}
