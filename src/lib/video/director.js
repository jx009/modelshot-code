import { z } from "zod";
import { videoRatios, videoDurationSchema, directorProposalSchema, directorQuestionsSchema } from "./schema.js";
import { RESOLUTIONS, perSecondCredits } from "./pricing.js";
import { videoInputError } from "./model-protocols.js";
import { videoModelOffer } from "./model-choice.js";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);

// 客户端输入：最近若干轮对话、当前选择的视频参数、可选的图片。
export const directorInputSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) }).strict()).max(8).default([]),
  assetId: id.optional(),
  video: z.object({
    provider: id.optional(),
    ratio: z.enum(videoRatios), duration: videoDurationSchema,
    resolution: z.enum(RESOLUTIONS).optional(),
    videoVariant: id.optional(),
    videoFields: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), z.string().max(1000)).refine(value => Object.keys(value).length <= 12).optional(),
    media: z.array(z.object({ id, type: z.enum(["image", "video", "audio"]) }).strict()).max(50).default([]),
  }).strict(),
}).strict();

// 语言模型的 JSON 输出：三选一。
export const directorResultSchema = z.object({
  kind: z.enum(["ask", "proposal", "reply"]),
  text: z.string().min(1).max(2000),
  questions: directorQuestionsSchema.optional(),
  proposal: directorProposalSchema.optional(),
}).strict();

/**
 * 把对话历史序列化成语言模型能读的文本：只保留最近 8 条消息，每条消息的文本截断到 2000 字符；
 * 方案类消息渲染成文字说明，包括提示词、模型、画幅、时长，方便模型在此基础上改进。
 */
export function directorHistory(messages) {
  return messages.slice(-8).map(msg => {
    if (!msg.proposal) return { role: msg.role, text: msg.text.slice(0, 2000) };
    const p = msg.proposal;
    const params = [p.provider ? `模型: ${p.provider}` : null, `画幅: ${p.ratio}`, `时长: ${p.duration}s`, p.resolution ? `清晰度: ${p.resolution}` : null].filter(Boolean).join("，");
    return { role: msg.role, text: `${msg.text.slice(0, 2000)}\n\n方案：${p.prompt.slice(0, 1500)}\n参数：${params}` };
  });
}

/**
 * 把能力接口里的 videoModels 转成语言模型能看懂的简化清单：模型 id、名称、时长、画幅、
 * 参考方式（文生视频/图生视频/both）、可选清晰度、价格说明（按秒计费或固定价）。
 * 只列出已启用的模型；variant 类模型不展开子项，视作"用户稍后选"。
 */
export function directorCatalog(caps, video) {
  if (!caps?.videoModels) return [];
  return caps.videoModels.filter(model => model.available).map(model => {
    const offer = videoModelOffer(caps, model.id, video);
    const pricing = offer?.videoPricing
      ? `按秒计费，${RESOLUTIONS.map(r => offer.resolutions?.includes(r) ? `${r}: ${perSecondCredits(offer.videoPricing, r)} 积分/秒` : null).filter(Boolean).join("，")}`
      : `固定 ${model.cost} 积分`;
    return { id: model.id, name: model.label, durations: model.durations, ratios: model.ratios, inputMode: model.inputMode, resolutions: offer?.resolutions || [], pricing };
  });
}

/**
 * 解析并校验语言模型给出的方案：用 videoModelOffer 再次计算费用与合法性，不合法时回退到当前选择。
 * 1. 如果模型换了，清空 videoVariant 和 videoFields；
 * 2. 画幅、时长、清晰度只在新模型支持时保留；
 * 3. firstFrame 只在模型接受图片且当前没有图时建议；
 * 4. 完整方案不合法时，只用当前 provider + 建议的画幅时长，仍不合法则全用当前。
 */
export function resolveProposal(caps, video, raw) {
  const p = raw.proposal;
  if (!p) return { ...raw, proposal: null };

  // 模型切换：清空依赖原模型的参数。
  const providerChanged = p.provider && p.provider !== video.provider;
  const base = {
    provider: p.provider || video.provider,
    ratio: p.ratio,
    duration: p.duration,
    resolution: p.resolution,
    videoVariant: providerChanged ? undefined : video.videoVariant,
    videoFields: providerChanged ? undefined : video.videoFields,
    media: video.media,
  };

  const offer = videoModelOffer(caps, base.provider, base);
  const hasImage = video.media.some(item => item.type === "image");
  const error = videoInputError(offer, { ...base, hasImage });

  // 完整方案合法：直接用。
  if (!error && offer?.available) {
    return { ...raw, proposal: { ...p, provider: base.provider, resolution: offer.resolution || base.resolution, firstFrame: !hasImage && offer?.inputMode !== "text" ? p.firstFrame : undefined } };
  }

  // 完整方案不合法：试试只用当前模型 + 新的画幅时长。
  const fallback1 = { ...video, ratio: p.ratio, duration: p.duration, resolution: p.resolution };
  const offer1 = videoModelOffer(caps, fallback1.provider, fallback1);
  const error1 = videoInputError(offer1, { ...fallback1, hasImage });
  if (!error1 && offer1?.available) {
    return { ...raw, proposal: { ...p, provider: fallback1.provider, resolution: offer1.resolution || fallback1.resolution, firstFrame: !hasImage && offer1?.inputMode !== "text" ? p.firstFrame : undefined } };
  }

  // 仍不合法：全用当前。
  const offer2 = videoModelOffer(caps, video.provider, video);
  return { ...raw, proposal: { ...p, provider: video.provider, ratio: video.ratio, duration: video.duration, resolution: offer2?.resolution || video.resolution, firstFrame: !hasImage && offer2?.inputMode !== "text" ? p.firstFrame : undefined } };
}
