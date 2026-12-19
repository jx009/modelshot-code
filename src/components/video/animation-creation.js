import { api, requestKey } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import { directBrief, generatedSpeech, plannedShots, soundDefaults } from "@/lib/video/animation-director";
import { animationEstimate, animationStyles, styleBrief } from "@/lib/video/animation-styles";
import { filmSeconds, MAX_FILM_SECONDS, MAX_SVG_SECONDS } from "@/lib/video/shot-plan";
import { chooseSpeech, speechReady } from "@/lib/video/speech-selection";

// Both entry points must quote and submit the same model, voice and timing.
export function animationBrief(kind, draft, model, library, zh, storyChoice) {
  const { prompt, duration, manualDuration, material, autoSound = true, audio, style: preset = "", direction: custom = "" } = draft;
  const html = kind === "html";
  const intent = directBrief(prompt);
  const automatic = html && !manualDuration;
  const seconds = automatic ? intent.seconds : html ? filmSeconds(duration) : Math.min(MAX_SVG_SECONDS, Math.round(filmSeconds(duration)));
  const storyPass = html && (storyChoice ?? (intent.lesson || intent.spoken || !!material || seconds >= 30));
  const preferredSound = { ...soundDefaults(prompt, autoSound), ...audio };
  const sound = { ...preferredSound, voice: chooseSpeech(preferredSound.voice, library, prompt, zh) };
  const styles = model?.styles ?? animationStyles;
  const fallback = animationStyles.find(item => item.id === preset);
  const style = styles.find(item => item.id === preset || styleBrief(item) === custom)?.id || "";
  const direction = style ? "" : custom || (fallback ? styleBrief(fallback).slice(0, 360) : "");
  return {
    kind, draft, model, intent, automatic, seconds, storyPass, preferredSound, sound, styles, style, direction,
    tooLong: automatic && intent.requested > MAX_FILM_SECONDS,
    voiceUnavailable: html && !!model && !speechReady(sound.voice, model, library),
  };
}

export function animationQuote({ kind, draft, seconds, model, sound, storyPass }) {
  const html = kind === "html";
  const count = html ? plannedShots(draft.prompt, seconds) : 1;
  const clips = html && generatedSpeech(sound) ? count : 0;
  const libraryVoice = sound.voice.mode === "library";
  const recheck = html && model.reviewFrames >= 6;
  const costs = animationEstimate({
    animationPricing: model.pricing, animationMaxOutputTokens: model.maxOutputTokens,
  }, count, libraryVoice ? 0 : clips, recheck ? 2 : !!model.reviewFrames, storyPass)
    .map(value => value + (libraryVoice ? clips * sound.voice.cost : 0));
  return { count, clips, libraryVoice, recheck, costs };
}

export function animationDraftError({ tooLong, draft, model }, zh) {
  if (tooLong) return zh ? `需求中的时长超过当前渲染容量（${MAX_FILM_SECONDS} 秒）。请分段制作或手动选择时长。`
    : `Requested duration exceeds the current ${MAX_FILM_SECONDS}s rendering capacity. Split the film or choose a duration.`;
  if (draft.material && !draft.material.text.trim()) return zh ? "资料内容为空，请补充或移除。" : "Add content to your notes or remove the empty file.";
  if (draft.reference && model && !model.vision) return zh ? "当前导演模型不支持参考图，请更换模型或移除参考图。" : "Choose a visual director or remove the reference.";
  return "";
}

export async function readAnimationSvg(file) {
  if (!file) return undefined;
  if (file.size > 100000 || !/\.svg$/i.test(file.name)) throw new Error("ANIMATION_INVALID_SVG");
  return file.text();
}

// The create endpoint records the first user message and starts the run atomically.
// Retrying an unchanged request after a lost response must reopen that same session.
export async function startAnimation(brief, request, account, options = {}) {
  const { kind, draft, model, intent, automatic, seconds, storyPass, preferredSound, sound, style, direction } = brief;
  const { prompt, ratio, design, autoSound = true, material, reference, referenceRole = "style" } = draft;
  const { svg, shareSources, research, autoApprove, background, pauseAt } = options;
  if ((material || reference || svg) && !shareSources) throw new Error("INVALID_INPUT");
  const html = kind === "html";
  const body = {
    kind, ratio, design, storyPass, svg,
    material: material ? { ...material, consent: true } : undefined,
    reference: reference ? { id: reference.id, role: referenceRole, consent: true } : undefined,
    recommended: html && preferredSound.voice.mode === "auto" && sound.voice.mode === "library",
    flexible: automatic, direction: direction.trim() || undefined, style: html ? style : undefined,
    sound: html ? sound : undefined, autoSound: autoSound && !intent.silent,
    duration: seconds, prompt: prompt.trim(), model: model.id, terms: model.terms,
    research: Boolean(html && model.webSearch && research), autoApprove: Boolean(html && autoApprove),
    background: Boolean(background), pauseAt: pauseAt ? Number(pauseAt) : undefined,
  };
  const digest = JSON.stringify([account, body]);
  if (request.current?.digest !== digest) request.current = { digest, key: requestKey() };
  const { sessionId } = await api("/api/animation/agent?action=create", {
    method: "POST", key: request.current.key, body, timeoutMs: 30000,
  });
  if (!sessionId) throw new Error("REQUEST_FAILED");
  request.current = null;
  invalidateProjectLists(account);
  return sessionId;
}
