// Stored prices are USD per million tokens. The gateway's procurement
// exchange rate is independent of these customer-facing billing terms.
export const ANIMATION_PRICING_DEFAULTS = { cnyPerUsd: 7, multiplier: 1 };
export const CREDITS_PER_CNY = 10;
// The wire format a channel speaks and how hard its model reasons. Without an
// effort nothing is sent, so the model's own default applies.
export const ANIMATION_API_FORMATS = ["chat", "responses", "messages"];
export const ANIMATION_REASONING_EFFORTS = ["medium", "high", "xhigh", "max"];
const rateKeys = ["inputTokensPer1M", "cachedInputTokensPer1M", "outputTokensPer1M"];
const decimalPlaces = 4;
const scale = 10 ** decimalPlaces;
const decimal = (value, max) => Number.isFinite(value) && value >= 0 && value <= max &&
  Math.round(value * scale) / scale === value;

export function validAnimationPricing(pricing) {
  const { cnyPerUsd, multiplier } = { ...ANIMATION_PRICING_DEFAULTS, ...pricing };
  if (!decimal(cnyPerUsd, 100) || cnyPerUsd <= 0 || !decimal(multiplier, 1000) ||
      !rateKeys.every(key => decimal(pricing?.[key], 1000000))) return false;
  // callModel accepts at most 10M input tokens (including cache) and 10M
  // output tokens. Each possible charge must fit the ledger's signed Int.
  const peak = Math.max(pricing.inputTokensPer1M, pricing.cachedInputTokensPer1M) + pricing.outputTokensPer1M;
  return peak * cnyPerUsd * multiplier * CREDITS_PER_CNY * 10 <= 2147483647;
}

// Four decimal places each for USD, FX and multiplier. Keep their product
// exact until the final per-call ceiling, including at whole-credit boundaries.
const units = value => BigInt(Math.round(value * scale));
const rateScale = BigInt(scale) ** 3n;
const denominator = rateScale * 1000000n;
function scaledRates(pricing) {
  if (!validAnimationPricing(pricing)) throw new Error("Invalid animation pricing");
  const { cnyPerUsd, multiplier } = { ...ANIMATION_PRICING_DEFAULTS, ...pricing };
  const factor = units(cnyPerUsd) * BigInt(CREDITS_PER_CNY) * units(multiplier);
  return rateKeys.map(key => units(pricing[key]) * factor);
}

// Public prices are already in credits. Only the admin form receives the
// underlying dollar prices, the settlement rate and the multiplier.
export function animationCreditRates(pricing) {
  const rates = scaledRates(pricing);
  return Object.fromEntries(rateKeys.map((key, i) => [key, Number(`${rates[i]}e-${3 * decimalPlaces}`)]));
}

export function animationChannelReady(channel) {
  return Boolean(
    channel?.kind === "openai" &&
    channel.apiKey &&
    channel.model &&
    channel.baseURL &&
    Number.isSafeInteger(channel.animationMinBalance) && channel.animationMinBalance >= 0 && channel.animationMinBalance <= 10000 &&
    validAnimationPricing(channel.animationPricing) &&
    Number.isSafeInteger(channel.animationMaxOutputTokens) && channel.animationMaxOutputTokens <= 100000 &&
    channel.animationMaxOutputTokens >= 1000
  );
}

export function animationCharge(pricing, usage) {
  const tokens = [usage.inputTokens, usage.cachedInputTokens, usage.outputTokens];
  if (!tokens.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 10000000) ||
      usage.inputTokens + usage.cachedInputTokens > 10000000) throw new Error("Invalid animation usage");
  const total = scaledRates(pricing).reduce((sum, rate, i) => sum + BigInt(tokens[i]) * rate, 0n);
  const credits = (total + denominator - 1n) / denominator;
  if (credits > 2147483647n) throw new Error("Invalid animation cost");
  return Number(credits);
}
