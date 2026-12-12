// 动画模型通道能力检查：用于验证 animation 通道配置是否就绪。
export function animationChannelReady(channel) {
  return Boolean(
    channel?.kind === "openai" &&
    channel.apiKey &&
    channel.model &&
    channel.baseURL &&
    Number.isSafeInteger(channel.animationMinBalance) && channel.animationMinBalance >= 0 && channel.animationMinBalance <= 10000 &&
    channel.animationPricing &&
    ["inputTokensPer1M", "cachedInputTokensPer1M", "outputTokensPer1M"].every(key => {
      const price = channel.animationPricing[key];
      return Number.isSafeInteger(price) && price >= 0 && price <= 1000000;
    }) &&
    Number.isSafeInteger(channel.animationMaxOutputTokens) && channel.animationMaxOutputTokens <= 100000 &&
    channel.animationMaxOutputTokens >= 1000
  );
}

export function animationCharge(pricing, usage) {
  const weighted = usage.inputTokens * pricing.inputTokensPer1M + usage.cachedInputTokens * pricing.cachedInputTokensPer1M + usage.outputTokens * pricing.outputTokensPer1M;
  if (!Number.isSafeInteger(weighted) || weighted < 0) throw new Error("Invalid animation cost");
  return Math.ceil(weighted / 1000000);
}
