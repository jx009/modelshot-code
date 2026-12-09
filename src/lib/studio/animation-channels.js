// 动画模型通道能力检查：用于验证 animation 通道配置是否就绪。
export function animationChannelReady(channel) {
  return Boolean(
    channel?.kind === "openai" &&
    channel.apiKey &&
    channel.model &&
    channel.baseURL &&
    channel.animationPricing &&
    typeof channel.animationPricing.inputTokensPer1M === "number" &&
    typeof channel.animationPricing.cachedInputTokensPer1M === "number" &&
    typeof channel.animationPricing.outputTokensPer1M === "number" &&
    typeof channel.animationMaxOutputTokens === "number" &&
    channel.animationMaxOutputTokens >= 1000
  );
}
