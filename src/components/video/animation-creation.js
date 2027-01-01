import {MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT,prepareManuscript,sourceText,sameRanges,lockedRanges,usesEditorialPlan,usesNarrationWorkflow} from "@/lib/video/manuscript";
import { api, requestKey } from "@/lib/client-api";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import { directBrief, generatedSpeech, narrationCapacity, plannedShots, soundDefaults } from "@/lib/video/animation-director";
import {autoGroup,styleRules} from "@/lib/video/style-catalog";
import {styleRecipe,templateDirection} from "@/lib/video/film-templates";
import { animationEstimate, animationStyles, styleBrief } from "@/lib/video/animation-styles";
import { filmSeconds, MAX_FILM_SECONDS, MAX_SVG_SECONDS } from "@/lib/video/shot-plan";
import { chooseSpeech, speechReady, speechTotal } from "@/lib/video/speech-selection";

import {readingTime} from "@/lib/video/film-pacing";
import {trayReady,trayRequest} from "@/lib/video/screens";
export {pasteBrief as pasteLongManuscript} from "@/lib/video/writing-brief";

// 只交了截图、一个字没写：按截图顺序做一部操作教程。这句话会如实显示在项目的第一条消息里。
export function screensDraft(draft, zh) {
  if (draft.manuscript?.mode || draft.prompt?.trim() || !(draft.screens || []).some(item => item.status !== "missing")) return draft;
  const recorded = draft.screens.some(item => item.clip);
  return {...draft, prompt: zh ? (recorded ? "根据这段操作录屏里的画面，按顺序做一部操作教程视频，讲清楚每一步点哪里、会出现什么。" : "根据这些操作截图，按顺序做一部操作教程视频，讲清楚每一步点哪里、会出现什么。")
    : recorded ? "Make a step-by-step tutorial from the pictures of this screen recording, in order. Explain where to click in each step and what happens."
    : "Make a step-by-step tutorial from these screenshots, in order. Explain where to click in each step and what happens."};
}

// Both entry points must quote and submit the same model, voice and timing.
export function animationBrief(kind, draft, model, library, zh, storyChoice) {
  const { duration, manualDuration, material, autoSound = true, audio, style: preset = "", direction: custom = "" } = draft;
  const html = kind === "html";
  const saved=html && draft.manuscript?.mode ? draft.manuscript : null;
  // Old local drafts stored a keyword guess even while the selector said Auto.
  // Preserve explicit choices and existing locks.
  const manuscript=saved && draft.writing==="auto" && !saved.locks?.length && saved.level!=="auto"
    ? {...saved,mode:"guided",level:"auto"} : saved;
  const goal=manuscript ? draft.scriptNotes?.trim() || (manuscript.mode==="exact"
    ? (zh?"严格按原稿制作视频":"Use my script verbatim")
    : manuscript.level==="auto" ? (zh?"根据原稿的内容和体裁编排成完整的口播视频，保留重要细节。":"Adapt this material into a complete spoken video, retaining important details.")
    : manuscript.level==="summary" ? (zh?"根据原文提炼重点，改编成连贯的口播视频":"Summarize the source as a connected spoken script")
      : (zh?"沿原稿主线优化并制作视频":"Adapt my manuscript in order")) : draft.prompt;
  const pace=html && ({calm:zh?"舒缓讲述，给重点和画面留白":"Calm pacing with space around key ideas",
    brisk:zh?"紧凑明快，减少铺垫，保持自然语速":"Brisk pacing, concise setup, natural speech rate"})[draft.pace];
  const writing=html && (!manuscript || usesNarrationWorkflow(manuscript,trayReady(draft.screens || []).length));
  const prompt=!writing && pace && manuscript?.mode!=="exact" && goal.trim()?goal.trim()+"\n"+pace:goal;
  // The estimate is a quote only. The source can describe time and sound
  // without asking for any changes to the production settings.
  const intent = directBrief(writing?"":prompt);
  const automatic = html && !manualDuration;
  let seconds = automatic ? intent.seconds : html ? filmSeconds(duration) : Math.min(MAX_SVG_SECONDS, Math.round(filmSeconds(duration)));
  if (writing && automatic && !manuscript) seconds=filmSeconds(Math.max(60,readingTime(prompt)));
  const storyPass = writing && (manuscript ? true : storyChoice!==false);
  const preferredSound = { ...soundDefaults(writing?"":prompt, autoSound), ...audio };
  let voice=chooseSpeech(preferredSound.voice, library, manuscript?.text || prompt, zh);
  const canPaceVoice=voice.mode==="library" && !!library?.find(item=>item.provider===voice.provider)?.speed;
  if (manuscript?.mode==="exact" && canPaceVoice && voice.speed==null && pace) {
    voice={...voice,speed:draft.pace==="calm" ? 0.9 : 1.1};
  }
  const sound = { ...preferredSound, voice };
  const prepared=manuscript && prepareManuscript(manuscript,{
    duration:manualDuration || intent.requested!=null ? seconds : undefined,
    capacity:generatedSpeech(sound) ? narrationCapacity(sound) : undefined,
    limit:library?.find(item=>item.provider===sound.voice.provider)?.textLimit,
  });
  if (prepared?.seconds) seconds=prepared.seconds;
  if (prepared?.source && manuscript.locks.length && draft.lockedRanges &&
      !sameRanges(prepared.source,draft.lockedRanges)) prepared.error="locks";
  const styles = model?.styles ?? animationStyles;
  const fallback = animationStyles.find(item => item.id === preset);
  const group=html && autoGroup(preset);
  const film=html && styleRecipe(preset);
  const linked=film && styles.some(s=>s.id===film.style) || group && styleRules.some(r=>r.group===group.id && styles.some(s=>s.id===r.id));
  const selected=styles.find(item=>item.id===preset || (html && custom && styleBrief(item)===custom));
  const style = linked?preset:selected?.id || "";
  // SVG projects accept direction only. Preserve their palette even when a
  // channel has supplied a long brief. HTML resolves the ID on the server.
  const direction = !html && selected ? vectorDirection(selected)
    : style ? "" : custom || (film?templateDirection(film):fallback?styleBrief(fallback).slice(0,360):"");
  return {
    kind, draft, model, intent, automatic, seconds, storyPass, writing, prompt, manuscript, prepared, preferredSound, sound, styles, style, direction,canPaceVoice,
    tooLong: automatic && intent.requested > MAX_FILM_SECONDS,
    voiceUnavailable: html && !!model && !speechReady(sound.voice, model, library),
  };
}

function vectorDirection(item) {
  const palette = `${item.en}. Palette ${item.paper} background, ${item.ink} text, ${item.accent} accent. `;
  return (palette + item.brief).slice(0,360);
}

export function animationQuote({ kind, draft, seconds, model, sound, storyPass, prepared, writing }) {
  const html = kind === "html";
  const source=prepared?.source;
  const planned = usesEditorialPlan(source) ? plannedShots("",seconds) : source ? Math.max(source.parts.length, source.mode==="guided" && source.level==="expand" ? plannedShots("",seconds) : 0)
    : html ? plannedShots(writing?"":draft.prompt, seconds) : 1;
  const count=html && generatedSpeech(sound)?Math.min(planned,narrationCapacity(sound)):planned;
  const clips = html && generatedSpeech(sound) ? count : 0;
  const libraryVoice = sound.voice.mode === "library";
  const recheck = html && model.reviewFrames >= 6;
  const speechPrice=libraryVoice && source?.mode==="exact"
    ? speechTotal(sound.voice,source.parts.map(part=>({narration:sourceText(source,part)})))
    : libraryVoice ? clips * sound.voice.cost : 0;
  const costs = animationEstimate({
    animationPricing: model.pricing, animationMaxOutputTokens: model.maxOutputTokens,
  }, count, libraryVoice ? 0 : clips, recheck ? 2 : !!model.reviewFrames, writing ? 3 : storyPass)
    .map(value => value + speechPrice);
  return { count, clips, libraryVoice, recheck, costs };
}

export function animationDraftError({ tooLong, draft, model, prepared, manuscript, prompt, writing }, zh) {
  if (manuscript && draft.needsWritingChoice) return zh?"这段内容要怎么用？请选择「按要求写稿」或「逐字照稿」。":"Choose Write from brief or Verbatim for this text.";
  if (writing && !manuscript && prompt?.length>MIXED_INPUT_LIMIT) return zh?`要求和原稿合计最多 ${MIXED_INPUT_LIMIT} 字符，请分篇提交。`:`Split your input into parts of up to ${MIXED_INPUT_LIMIT} characters.`;
  if ((manuscript || !writing) && prompt?.length>4000) return zh?"创作要求最多 4000 字符，请精简要求或把正文放入视频原稿。":"Keep production notes within 4000 characters. Move the article into Manuscript.";
  if (prepared?.error) {
    const estimate=Math.ceil(prepared.estimated);
    if (prepared.error==="duration") return zh ? `原稿预计需要 ${estimate} 秒。请切换为自动时长或延长视频，原稿会完整保留。` : `Allow about ${estimate}s to keep the full script. Choose automatic or a longer duration.`;
    if (prepared.error==="capacity") return zh ? `完整朗读预计需要 ${estimate} 秒，超过单片 ${MAX_FILM_SECONDS/60} 分钟（${MAX_FILM_SECONDS} 秒）上限。请分篇制作，原稿未截断。` : `Reading the full script takes about ${estimate}s, over the ${MAX_FILM_SECONDS/60}-minute limit (${MAX_FILM_SECONDS}s). Split the manuscript into films. Nothing was truncated.`;
    if (prepared.error==="tracks") return zh ? "分段超过当前混音容量，请分篇制作或使用整轨录音。" : "Too many voice clips. Split the film or use one full recording.";
    if (prepared.error==="locks") return zh ? "分段有变化，请重新选择保留的原文。" : "Segmentation changed. Select locked parts again.";
    if (manuscript.text.length>MANUSCRIPT_LIMIT) return zh ? `原稿共 ${manuscript.text.length} 字符，单片最多 ${MANUSCRIPT_LIMIT} 字符，请分篇制作。原文未截断。` : `Your manuscript has ${manuscript.text.length} characters. Split it into parts of up to ${MANUSCRIPT_LIMIT} characters. Nothing was truncated.`;
    if (!manuscript.text.trim()) return zh ? "请粘贴或导入稿件。" : "Paste or import a manuscript.";
    return zh ? "稿件过长或含异常空白，请检查原文。未截断内容。" : "Check the manuscript length and whitespace. Nothing was truncated.";
  }
  if (tooLong) return zh ? `需求中的时长超过当前渲染容量（${MAX_FILM_SECONDS} 秒）。请分段制作或手动选择时长。`
    : `Requested duration exceeds the current ${MAX_FILM_SECONDS}s rendering capacity. Split the film or choose a duration.`;
  if (draft.material && !draft.material.text.trim()) return zh ? "资料内容为空，请补充或移除。" : "Add content to your notes or remove the empty file.";
  if (draft.reference && model && !model.vision) return zh ? "当前导演模型不支持参考图，请更换模型或移除参考图。" : "Choose a visual director or remove the reference.";
  if (draft.screens?.length && model && !model.vision) return zh ? "当前导演模型看不了图片，请更换模型，或移除操作演示的截图和录屏画面。" : "Choose a visual director, or remove the screenshots and recording pictures.";
  if (trayReady(draft.screens || []).length && !writing) return zh ? "请选择按要求写稿或逐字照稿。" : "Choose Write from brief or Verbatim.";
  return "";
}

export async function readAnimationSvg(file) {
  if (!file) return undefined;
  if (file.size > 100000 || !/\.svg$/i.test(file.name)) throw new Error("ANIMATION_INVALID_SVG");
  return file.text();
}

// A worker heartbeat can briefly lapse during a deployment. Keep the user's
// durable queue choice and let the studio display the current worker status.
export function serverProduction(catalog, preferred=true) {
  return preferred && (catalog?.backgroundEnabled ?? catalog?.backgroundReady)===true;
}

// The create endpoint records the first user message and starts the run atomically.
// Retrying an unchanged request after a lost response must reopen that same session.
export async function startAnimation(brief, request, account, options = {}) {
  const { kind, draft, model, intent, automatic, seconds, storyPass, preferredSound, sound, style, direction } = brief;
  const { prompt, manuscript } = brief;
  const { ratio, design, autoSound = true, material, reference, referenceRole = "style" } = draft;
  const { svg, shareSources, research, autoApprove, background, pauseAt } = options;
  const html = kind === "html";
  const screens = html ? trayRequest(draft.screens || []) : [];
  if ((brief.writing || material || manuscript || reference || svg || screens.length) && !shareSources) throw new Error("INVALID_INPUT");
  if (manuscript && (draft.needsWritingChoice || !brief.prepared?.source || brief.prepared.error)) throw new Error("ANIMATION_MANUSCRIPT_INVALID");
  const body = {
    kind, ratio, design, storyPass, svg,
    writing: brief.writing ? {
      consent:true,manual:["voice","music","effects","captions"].filter(key=>Object.hasOwn(draft.audio || {},key)),
      ...(manuscript?.mode!=="exact" && (draft.pace==="calm" || draft.pace==="brisk")?{pace:draft.pace}:{})
    } : undefined,
    manuscript: manuscript ? {...manuscript,ranges:lockedRanges(brief.prepared.source),consent:true} : undefined,
    material: material ? { ...material, consent: true } : undefined,
    reference: reference ? { id: reference.id, role: referenceRole, consent: true } : undefined,
    screens: screens.length ? { consent: true, items: screens } : undefined,
    recommended: html && preferredSound.voice.mode === "auto" && sound.voice.mode === "library",
    flexible: automatic, direction: draft.illustration && html ? undefined : direction.trim() || undefined,
    style: html && !draft.illustration ? style : undefined,
    ...(html && draft.illustration?{illustration:draft.illustration}:{}),
    sound: html ? sound : undefined, autoSound: autoSound && !intent.silent,
    duration: seconds, prompt: brief.writing?prompt:prompt.trim(), model: model.id, terms: model.terms,
    research: Boolean(html && !manuscript && model.webSearch && research), autoApprove: Boolean(html && !draft.illustration && !manuscript && autoApprove),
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
