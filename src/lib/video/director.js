import { z } from "zod";
import { videoRatios, videoDurationSchema, videoMediaSchema, directorProposalSchema, directorQuestionsSchema } from "./schema.js";
import { RESOLUTIONS, perSecondCredits } from "./pricing.js";
import { videoInputError } from "./model-protocols.js";
import { videoModelOffer } from "./model-choice.js";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);

// 客户端输入：最近若干轮对话、当前选择的视频参数、可选的图片。
export const directorInputSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000), proposal: directorProposalSchema.optional(), questions: directorQuestionsSchema.optional() }).strict()).max(8).refine(items => items.at(-1)?.role === "user" && Boolean(items.at(-1).text.trim())),
  assetId: id.optional(),
  video: z.object({
    provider: id.optional(),
    ratio: z.enum(videoRatios), duration: videoDurationSchema,
    resolution: z.enum(RESOLUTIONS).optional(),
    videoVariant: id.optional(),
    videoFields: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), z.string().max(1000)).refine(value => Object.keys(value).length <= 12).optional(),
    media: z.array(videoMediaSchema.pick({ id: true, type: true, duration: true, role: true })).max(50).default([]),
  }).strict(),
}).strict();

// 语言模型的 JSON 输出：三选一。
const text = z.string().trim().min(1).max(2000);
export const directorResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("reply"), text }).strict(),
  z.object({ kind: z.literal("ask"), text, questions: directorQuestionsSchema }).strict(),
  z.object({ kind: z.literal("proposal"), text, proposal: directorProposalSchema.extend({ prompt: z.string().trim().min(1).max(4000) }) }).strict(),
]);

// 当前发言始终占最后一个位置。保留上一版的实际方案，避免对话较长时丢失修改目标。
export function directorRequest(content, input) {
  const { video, messages } = content;
  const media = video.media.map(({ id, type, duration, role }) => ({ id, type, duration, role }));
  const recent = messages.slice(-7);
  const last = messages.findLast(m => m.proposal);
  if (last && !recent.includes(last)) recent[0] = last;
  const history = recent.map(({ role, text, proposal, questions }) => ({ role, text: text.slice(0, 4000), proposal, questions }));
  return {
    messages: [...history, { role: "user", text: input.trim() }],
    assetId: (media.find(item => item.role === "first_frame") || media.find(item => item.type === "image"))?.id,
    video: { provider: video.provider, ratio: video.ratio, duration: video.duration, resolution: video.resolution,
      videoVariant: video.videoVariant, videoFields: video.videoFields, media },
  };
}

export function directorHistory(messages) {
  return messages.slice(-8).map(({ role, text, proposal, questions }) => {
    if (proposal) return { role, text: `Previous proposal: ${JSON.stringify(proposal)}\n${text}` };
    if (questions) return { role, text: `Questions: ${JSON.stringify(questions)}\n${text}` };
    return { role, text };
  });
}

/**
 * 把能力接口里的 videoModels 转成语言模型能看懂的简化清单：模型 id、名称、时长、画幅、
 * 参考方式（文生视频/图生视频/both）、可选清晰度、价格说明（按秒计费或固定价）。
 * 只列出已启用的模型；variant 类模型不展开子项，视作"用户稍后选"。
 */
export function directorCatalog(caps, video) {
  if (!caps?.videoModels) return [];
  return caps.videoModels.filter(model => model.available !== false).map(model => {
    const offer = videoModelOffer(caps, model.id, video);
    const pricing = offer?.videoPricing
      ? `按秒计费，${RESOLUTIONS.map(r => offer.resolutions?.includes(r) ? `${r}: ${perSecondCredits(offer.videoPricing, r)} 积分/秒` : null).filter(Boolean).join("，")}`
      : `固定 ${model.cost} 积分`;
    return { id: model.id, name: model.label, durations: model.durations, ratios: model.ratios, inputMode: model.inputMode, resolutions: offer?.resolutions || [], pricing };
  });
}

// 只推荐真实可提交的组合。需要首帧时允许保留图生模型，交给卡片补图。
export function resolveProposal(caps, video, raw) {
  if (!raw.proposal) return raw;
  const p = raw.proposal, hasImage = video.media.some(item => item.type === "image");
  const provider = p.provider || video.provider;
  const suggested = { ...video, ratio: p.ratio, duration: p.duration, resolution: p.resolution };
  const target = provider === video.provider ? suggested : { ...suggested, provider, videoVariant: undefined, videoFields: undefined };
  for (const candidate of [target, suggested, video]) {
    const offer = videoModelOffer(caps, candidate.provider, candidate);
    if (!offer || !offer.durations || !offer.ratios) continue;
    const needsFrame = !hasImage && offer.inputMode === "image" && offer.reason === "VIDEO_REFERENCE_REQUIRED";
    if (!offer.available && !needsFrame) continue;
    const media = needsFrame ? [{ id: "first_frame", type: "image" }, ...video.media] : video.media;
    if (videoInputError(offer, { ...candidate, media })) continue;
    const resolution = offer.resolution || (offer.resolutions?.includes(candidate.resolution) ? candidate.resolution : offer.resolutions?.[0]);
    return { ...raw, proposal: { ...p, provider: candidate.provider, ratio: candidate.ratio, duration: candidate.duration, resolution,
      firstFrame: !hasImage && offer.inputMode !== "text" ? needsFrame || p.firstFrame : undefined } };
  }
  // 保留现有选择，让工作台显示具体待补充的规格或素材，不能替用户丢弃素材。
  return { ...raw, proposal: { ...p, provider: video.provider, ratio: video.ratio, duration: video.duration, resolution: video.resolution, firstFrame: undefined } };
}
