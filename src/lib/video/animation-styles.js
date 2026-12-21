import { animationCharge, animationCreditRates } from "../studio/animation-channels.js";

import {catalogStyles} from "./style-catalog.js";

// Preserve the original briefs: existing projects also use them as display keys.
const legacyStyles = [
  { id: "orbit", zh: "深空图解", en: "Deep space", paper: "#071326", ink: "#edf6ff", accent: "#7ae6ff", title: "Orbit", brief: "Cinematic science editorial. Layer finely detailed silhouettes, sparse depth particles and grazing rim light. Track one luminous signal across scales with restrained labels and a match cut into the mechanism." },
  { id: "ink", zh: "手绘笔记", en: "Field notes", paper: "#f5eed9", ink: "#182f3b", accent: "#d45839", title: "Sketch", brief: "Field notebook demonstration, organic dark ink contours on uncoated paper. Build a custom cutaway diagram with hatched shadows. Trace contours in reading order, draw leader lines to handwritten labels, circle the insight in vermilion." },
  { id: "studio", zh: "产品特写", en: "Studio macro", paper: "#151419", ink: "#fffbf0", accent: "#ffa669", title: "Studio", brief: "Premium launch film. Sculpt a tangible product silhouette with material gradients, bevels, edge highlights and contact shadows. Move from macro detail through an exploded mechanism to a clean hero profile. One short benefit at a time." },
  { id: "editorial", zh: "编辑部", en: "Editorial", paper: "#f6f1e8", ink: "#1f3028", accent: "#dd6239", title: "Forma", brief: "Oversized serif type, asymmetric print grid, fine rules, subtle vertical reveals." },
  { id: "signal", zh: "荧光脉冲", en: "Signal", paper: "#171b25", ink: "#f2f5ff", accent: "#c0ff59", title: "PULSE", brief: "Heavy condensed lettering, technical labels, rhythmic geometric wipes and numeric counters." },
  { id: "ocean", zh: "蓝图", en: "Blueprint", paper: "#123dc9", ink: "#ffffff", accent: "#76e0ff", title: "01 / 04", brief: "Swiss typography, blueprint grid, geometric diagrams, measured line drawing and precise offsets." },
  { id: "peach", zh: "柔光", en: "Soft pop", paper: "#ffdfd2", ink: "#5c2148", accent: "#fb7993", title: "Bloom", brief: "Soft rounded shapes, generous spacing, friendly rounded type and playful spring entrances." },
  { id: "mono", zh: "黑白电影", en: "Cinema", paper: "#111111", ink: "#f1f1ec", accent: "#a3a3a3", title: "NOIR", brief: "Monochrome widescreen composition, spaced capitals, dramatic lighting, slow tracking and dissolves." },
  { id:"scroll", zh:"水墨长卷", en:"Ink scroll", paper:"#ecdfc6", ink:"#273c38", accent:"#be4735", title:"山河", brief:"Unroll a panoramic ink landscape in layered washes. Reveal mountain ridges, dry brush strokes and vermilion seals by tracing paths. Hold composition like a classical handscroll." },
  { id:"atlas", zh:"青绿舆图", en:"Mineral atlas", paper:"#123732", ink:"#efe2c1", accent:"#72caa4", title:"舆图", brief:"Mineral green relief, nested contour lines, moving rivers, gold date inscriptions. Grow routes from named places. Use schematic maps only, without inventing borders." },
  { id:"archive", zh:"历史纪录片", en:"Archive", paper:"#211b18", ink:"#f3e5cd", accent:"#d49a5c", title:"纪年", brief:"Sepia archival cinema, carved relief silhouettes, raking amber light. Move through a dated timeline using macro artifact details as match cuts." },
  { id:"paper", zh:"剪纸剧场", en:"Paper theatre", paper:"#fee1b6", ink:"#71282a", accent:"#e26341", title:"Fold", brief:"Hand-cut paper silhouettes in three layers. Offset paper shadows and irregular edges. Reveal depth with a slow parallax track and folding scene changes." },
  { id:"comic", zh:"漫画分镜", en:"Comics", paper:"#ffdb54", ink:"#221b24", accent:"#eb4547", title:"POW!", brief:"Graphic novel ink, diagonal gutters, speed lines and sparse halftone. Expand a detail from one panel to fill the next frame. Time bold lettering to impact." },
  { id:"chalk", zh:"黑板推演", en:"Chalkboard", paper:"#183d33", ink:"#fffaed", accent:"#ffcf69", title:"A+B", brief:"Chalk dust, broken contours, pale diagrams. Draw a problem, transform its parts one by one and circle the takeaway. Preserve space for handwriting." },
  { id:"news", zh:"数据新闻", en:"Data desk", paper:"#e9edf3", ink:"#192947", accent:"#f04f32", title:"DATA", brief:"Editorial data journalism. Use proportional bars only with verified values, progressive labels and thin axes. Transform a comparison into an explained takeaway." },
  { id:"block", zh:"等距工坊", en:"Isometric", paper:"#dedcf4", ink:"#2e2459", accent:"#7454ee", title:"Build", brief:"Isometric diorama with 30-degree edges, beveled blocks and contact shadows. Assemble one mechanism piece by piece, then show how it runs." },
  { id:"print", zh:"复古丝网", en:"Screen print", paper:"#eee3cc", ink:"#12384c", accent:"#ea5532", title:"Print", brief:"Two-ink screen print. Use bold cut shapes, small registration offsets and visible paper. Let the two color plates glide together to reveal the subject." },
  { id:"kinetic", zh:"动感字排", en:"Kinetic type", paper:"#150f20", ink:"#fef1ed", accent:"#fd6da6", title:"MOVE", brief:"Kinetic typography using a tightly spaced variable scale. Choreograph words around a single illustrated symbol. Use a letterform as a mask into the next shot." },
];

export const animationStyles = catalogStyles(legacyStyles);

// Channels store editable fields only. Program versions and motion rules are
// supplied by the server, never by the admin form or public creation request.
export const MAX_ANIMATION_STYLES = 80;
export const channelPresets = animationStyles.map(({id,zh,en,title,paper,ink,accent,brief}) =>
  ({id,zh,en,title:title.slice(0,16),paper,ink,accent,brief}));

// An unchanged copy of the previous defaults gets the expanded library.
// Do not re-enable deleted entries or overwrite a customized channel.
export function channelStyles(saved) {
  if (!saved) return channelPresets;
  if (saved.length===legacyStyles.length && legacyStyles.every(original=>
    saved.some(item=>Object.keys(original).every(key=>item[key]===original[key])))) return channelPresets;
  return saved;
}

export function styleBrief(style) {
  return `${style.en}. ${style.brief} Palette ${style.paper} background, ${style.ink} text, ${style.accent} accent.`;
}

// Quote illustrative calls with the exact same conversion and rounding as
// settlement. Clients can change the shot count without receiving private rates.
function estimatePerCall(channel) {
  const prices = { cachedInputTokensPer1M: 0, ...channel.animationPricing };
  const cost = (inputTokens, output) => animationCharge(prices, {
    inputTokens, cachedInputTokens: 0, outputTokens: Math.min(output, channel.animationMaxOutputTokens),
  });
  return [cost(2500, 1000), cost(14000, 6000)];
}

export function publicAnimationPricing(channel) {
  return { ...animationCreditRates(channel.animationPricing), estimatePerCall: estimatePerCall(channel) };
}

// Future calls only. Include completion, optional frame review and retry headroom.
export function animationEstimate(channel, count, voices = 0, review = false, storyPass = false) {
  const calls = count + 1 + Number(review) + voices + Number(storyPass);
  const [low, high] = channel.animationPricing.estimatePerCall ?? estimatePerCall(channel);
  return [calls * low, (calls + Math.ceil(count / 2) + 1) * high];
}
