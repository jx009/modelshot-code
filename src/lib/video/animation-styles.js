// Static presets contain design data only. The same data drives the live swatch and agent brief.
export const animationStyles = [
  { id: "editorial", zh: "编辑部", en: "Editorial", paper: "#f6f1e8", ink: "#1f3028", accent: "#dd6239", title: "Forma", brief: "Oversized serif type, asymmetric print grid, fine rules, subtle vertical reveals." },
  { id: "signal", zh: "荧光脉冲", en: "Signal", paper: "#171b25", ink: "#f2f5ff", accent: "#c0ff59", title: "PULSE", brief: "Heavy condensed lettering, technical labels, rhythmic geometric wipes and numeric counters." },
  { id: "ocean", zh: "蓝图", en: "Blueprint", paper: "#123dc9", ink: "#ffffff", accent: "#76e0ff", title: "01 / 04", brief: "Swiss typography, blueprint grid, geometric diagrams, measured line drawing and precise offsets." },
  { id: "peach", zh: "柔光", en: "Soft pop", paper: "#ffdfd2", ink: "#5c2148", accent: "#fb7993", title: "Bloom", brief: "Soft rounded shapes, generous spacing, friendly rounded type and playful spring entrances." },
  { id: "mono", zh: "黑白电影", en: "Cinema", paper: "#111111", ink: "#f1f1ec", accent: "#a3a3a3", title: "NOIR", brief: "Monochrome widescreen composition, spaced capitals, dramatic lighting, slow tracking and dissolves." },
];

export function styleBrief(style) {
  return `${style.en}. ${style.brief} Palette ${style.paper} background, ${style.ink} text, ${style.accent} accent.`;
}

export function animationEstimate(channel, count) {
  const prices = channel.animationPricing;
  const calls = Math.min(count + 1, channel.animationMaxSteps ?? 24);
  const cost = (input, output) => calls * Math.ceil((input * prices.inputTokensPer1M + Math.min(output, channel.animationMaxOutputTokens) * prices.outputTokensPer1M) / 1000000);
  return [cost(2000, 800), cost(10000, 5000)];
}
