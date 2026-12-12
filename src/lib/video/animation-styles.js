// Static presets contain design data only. The same data drives the live swatch and agent brief.
export const animationStyles = [
  { id: "orbit", zh: "深空图解", en: "Deep space", paper: "#071326", ink: "#edf6ff", accent: "#7ae6ff", title: "Orbit", brief: "Cinematic science editorial. Layer finely detailed silhouettes, sparse depth particles and grazing rim light. Track one luminous signal across scales with restrained labels and a match cut into the mechanism." },
  { id: "ink", zh: "手绘笔记", en: "Field notes", paper: "#f5eed9", ink: "#182f3b", accent: "#d45839", title: "Sketch", brief: "Field notebook demonstration, organic dark ink contours on uncoated paper. Build a custom cutaway diagram with hatched shadows. Trace contours in reading order, draw leader lines to handwritten labels, circle the insight in vermilion." },
  { id: "studio", zh: "产品特写", en: "Studio macro", paper: "#151419", ink: "#fffbf0", accent: "#ffa669", title: "Studio", brief: "Premium launch film. Sculpt a tangible product silhouette with material gradients, bevels, edge highlights and contact shadows. Move from macro detail through an exploded mechanism to a clean hero profile. One short benefit at a time." },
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
