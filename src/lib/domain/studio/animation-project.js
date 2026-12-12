import { narrationFits } from "../../video/animation-director.js";
import { cleanScore } from "../../video/animation-score.js";
import { checkLegacyHtml, checkScene, checkSvg } from "./animation-checks.js";
import { ANIMATION_MAIN_FILE } from "./animation-templates.js";
import { animationTools, searchIcons } from "./animation-tools.js";

const SVG_SCORE = "score.json";
export const MANIFEST = "timeline.json";
export const scenePath = index => `scenes/${index}.json`;
const requireValue = (ok, message) => { if (!ok) throw new Error(message); };
const line = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
export function readPlan(files) {
  return files.has(MANIFEST) ? JSON.parse(files.get(MANIFEST)) : null;
}
export function projectMode(session, files) {
  if (session.kind === "svg") return "svg";
  if (files.has("index.html")) return "legacy";
  return readPlan(files)?.scenes.length ? "scenes" : "plan";
}
export function timeline(files) {
  let start = 0;
  return (readPlan(files)?.scenes || []).map((scene, i) => {
    const item = { ...scene, index: i + 1, start, ready: Boolean(files.get(scenePath(i + 1))) };
    start += scene.duration;
    return item;
  });
}
// Only validated, locally authored cues enter the mix; raw SVG stays portable.
export function projectScore(files, duration) {
  if (files.has(SVG_SCORE)) return JSON.parse(files.get(SVG_SCORE));
  const plan = readPlan(files);
  return timeline(files).flatMap(scene => {
    if (!scene.ready || scene.start >= duration) return [];
    const cues = JSON.parse(files.get(scenePath(scene.index))).score || [];
    return cues.filter(cue => ["air", "sweep", "tick"].includes(cue.sound) ? plan.effects !== false : plan.originalMusic !== false)
      .map(cue => ({ ...cue, start: scene.start + cue.start, gain: cue.gain * (scene.voiceId || plan.speechAsset ? .38 : 1) }));
  });
}
// References are one-based scene positions within the same saved version.
export function reuseSceneImage(files, target, source) {
  const plan = readPlan(files);
  const origin = plan?.scenes[source - 1], destination = plan?.scenes[target - 1];
  requireValue(origin?.imageId && destination && files.get(scenePath(source)) && files.get(scenePath(target)), "Invalid scene image reference");
  destination.imageId = origin.imageId;
  files.set(MANIFEST, JSON.stringify(plan));
}
export function validatedPlan(args, duration, direction = {}) {
  requireValue(Array.isArray(args.scenes) && args.scenes.length > 0 && args.scenes.length <= (direction.limit || 12), `Provide 1–${direction.limit || 12} scenes within the production budget`);
  const scenes = args.scenes.map(item => {
    const title = line(item?.title, 80), description = line(item?.description, 500);
    requireValue(title && description && Number.isFinite(item.duration) && item.duration >= 0.5, "Each scene needs a title, description and at least 0.5s");
    const narration = line(item.narration, 400);
    if ((direction.lesson && !direction.noCaptions) || (direction.spoken && direction.voiced)) {
      requireValue(narration, `Write actual spoken explanation for ${title}, not just visual directions`);
    }
    if (direction.voiced && narration) {
      requireValue(narrationFits(narration, item.duration), `Shorten narration in ${title} to fit ${item.duration}s without rushing`);
    }
    return { title, description, duration: item.duration, ...(narration ? { narration } : {}),
      ...(["fade", "cut", "slide"].includes(item.transition) ? { transition: item.transition } : {}) };
  });
  requireValue(Math.abs(scenes.reduce((sum, item) => sum + item.duration, 0) - duration) < 0.001, `Scene durations must add up to ${duration}s`);
  return { style: line(args.style, 500),
    ...(line(args.premise,160) ? { premise:line(args.premise,160) } : {}),
    ...(line(args.audience,60) ? { audience:line(args.audience,60) } : {}), ...(line(args.delivery,140) ? { delivery:line(args.delivery,140) } : {}),
    ...(direction.voices?.some(item => item.id === args.voice) ? { suggestedVoice: args.voice } : {}), ...(line(args.title, 60) ? { title: line(args.title, 60) } : {}), scenes };
}
export function checkProject(session, files) {
  if (session.kind === "svg") return checkSvg(files.get("animation.svg"));
  if (files.has("index.html")) return checkLegacyHtml(files.get("index.html"));
  const scenes = timeline(files);
  requireValue(scenes.length, "Obtain script approval first");
  validatedPlan(readPlan(files), session.promptDuration);
  for (const scene of scenes) {
    requireValue(scene.ready, `Write scene ${scene.index} before finishing`);
    checkScene(JSON.parse(files.get(scenePath(scene.index))), scene.duration);
  }
}
export function parseArgs(raw) {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

// 纯函数。每次仅持久化改动的路径，工具结果和待确认脚本同一步提交。
export function applyToolCalls(session, message, files, truncated, alreadyWritten = false, onlyScene = null, photos = null) {
  const calls = message.tool_calls || [];
  const mode = projectMode(session, files), path = ANIMATION_MAIN_FILE[session.kind];
  const allowed = new Set(animationTools(session.kind, mode, session.autoSound).map(tool => tool.function.name));
  const out = { changes: new Map(), status: calls.length ? "running" : "waiting_input", errorCode: null, note: "", results: [], names: [] };
  // Never apply partial provider output, even when the first call was valid JSON.
  if (truncated) {
    out.status = "running";
    out.problem = "Output truncated. Retry with one shorter tool call.";
    out.results = calls.map(call => ({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: out.problem }) }));
    return out;
  }
  const current = new Map(files);
  const write = (key, value) => { current.set(key, value); out.changes.set(key, value); };
  let error = false;
  for (const call of calls) {
    const name = call.function?.name, args = parseArgs(call.function?.arguments);
    const reply = result => out.results.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    out.names.push(name || "unknown");
    try {
      if (name === "search_photos" && photos?.callId === call.id) {
        reply(photos.items ? { ok: true, items: photos.items } : { ok: false, error: "Photo search unavailable. Continue without photos." });
        continue;
      }
      requireValue(allowed.has(name), `Unavailable tool: ${name}`);
      requireValue(args, "Invalid JSON arguments");
      if (name === "search_icon") {
        reply({ ok: true, items: searchIcons(args.query) }); continue;
      }
      if (name === "write_score" && mode === "svg") {
        requireValue(args.index === 1 && current.has(SVG_SCORE), "Write the SVG with its initial score first");
        write(SVG_SCORE, JSON.stringify(cleanScore(args.score, out.duration || session.promptDuration)));
      } else if (["write_score", "write_scene", "read_scene"].includes(name)) {
        const scene = timeline(current).find(s => s.index === args.index);
        requireValue(scene, "Use a 1-based index in the approved script");
        const key = scenePath(scene.index);
        if (name === "read_scene") { reply({ ok: true, content: current.get(key) || "" }); continue; }
        requireValue(!onlyScene || args.index === onlyScene, `Only scene ${onlyScene} can be changed`);
        const existing = current.get(key) && JSON.parse(current.get(key));
        if (name === "write_score") requireValue(existing, "Write the scene first");
        const value = name === "write_score" ? existing : { html: args.html, css: args.css, tracks: args.tracks };
        checkScene(value, scene.duration, name === "write_scene" && session.direction?.lesson && !session.direction.noText);
        if (session.autoSound) {
          value.score = cleanScore(args.score === undefined ? existing?.score : args.score, scene.duration);
        }
        requireValue(JSON.stringify(value).length <= 64000, "Keep the scene below 64000 characters");
        write(key, JSON.stringify(value));
      } else if (name === "read_file" || name === "read_svg") {
        reply({ ok: true, content: current.get(path) || "", ...(current.has(SVG_SCORE) ? { score: JSON.parse(current.get(SVG_SCORE)) } : {}) }); continue;
      } else if (["write_svg", "write_file", "edit_file"].includes(name)) {
        let content = args.content;
        if (name === "write_file") requireValue(args.path === path, "Write index.html only");
        if (name === "edit_file") {
          const old = current.get(path) || "";
          requireValue(typeof args.before === "string" && args.before && typeof args.after === "string" && old.includes(args.before) && old.indexOf(args.before) === old.lastIndexOf(args.before), "Match exactly one existing text fragment");
          content = old.replace(args.before, () => args.after);
        }
        requireValue(typeof content === "string" && content.trim() && content.length <= 300000, "Expected 1–300000 characters");
        if (mode === "svg") checkSvg(content); else checkLegacyHtml(content);
        if (mode === "svg" && session.autoSound && name === "edit_file") requireValue(current.has(SVG_SCORE), "Use write_svg with the initial score first");
        if (mode === "svg" && session.autoSound && name === "write_svg") {
          const cues = args.score === undefined && current.has(SVG_SCORE) ? JSON.parse(current.get(SVG_SCORE)) : args.score;
          write(SVG_SCORE, JSON.stringify(cleanScore(cues, out.duration || session.promptDuration)));
        }
        write(path, content);
      } else if (name === "set_duration") {
        requireValue(Number.isInteger(args.duration) && args.duration >= 1 && args.duration <= (mode === "svg" ? 60 : 120), "Invalid duration");
        if (mode === "svg" && current.has(SVG_SCORE)) {
          const cues = JSON.parse(current.get(SVG_SCORE)).filter(cue => cue.start < args.duration);
          write(SVG_SCORE, JSON.stringify(cues.map(cue => ({ ...cue, duration: Math.min(cue.duration, args.duration - cue.start) }))));
        }
        out.duration = args.duration;
      } else if (name === "confirm_script" || name === "ask_user_question") {
        if (name === "confirm_script") {
          requireValue(!onlyScene, `This revision is limited to scene ${onlyScene}`);
          const plan = validatedPlan(args, session.promptDuration, session.direction);
          const voiceSteps = session.nativeVoice ? plan.scenes.filter(scene => scene.narration).length : 0;
          if (session.nativeVoice && (session.sound || session.direction?.spoken)) requireValue(voiceSteps > 0, "Add the requested spoken narration");
          if (session.direction?.noCaptions) plan.captions = "off";
          else if (plan.scenes.some(scene => scene.narration)) plan.captions = "outline";
          out.question = { kind: "script", plan, text: plan.style, options: [], ...(voiceSteps ? { voiceSteps } : {}) };
        } else {
          const text = line(args.question, 500);
          requireValue(text, "A question is required");
          out.question = { kind: "question", text, options: Array.isArray(args.options) ? [...new Set(args.options.map(item => line(item, 80)).filter(Boolean))].slice(0, 6) : [] };
        }
        out.status = "waiting_input"; break;
      } else if (name === "report_error") {
        out.status = "failed"; out.errorCode = "ANIMATION_AGENT_REPORTED"; out.note = line(args.error, 500);
      } else if (name === "complete" || name === "contract_check") {
        checkProject(session, current);
        if (name === "complete") {
          if (session.sound?.music === "original" && mode === "scenes") {
            requireValue(projectScore(current,session.promptDuration).some(cue => !["air","sweep","tick"].includes(cue.sound)), "Add the requested background music using write_score before completing the film");
          }
          requireValue(!error && (alreadyWritten || out.changes.size > 0), "Resolve errors and write the requested changes before completion");
          out.status = "completed"; out.note = line(args.message, 500);
        }
      }
      reply({ ok: true });
      if (out.status !== "running") break;
    } catch (failure) {
      error = true;
      const problem = line(failure.message, 300);
      out.problem = problem;
      reply({ ok: false, error: problem });
    }
  }
  return out;
}

// A paid response can arrive after a pause, or be released later after a top-up.
// Only a step that would issue another request needs to be converted to paused.
export function settledAnimationStep(receipt, latestStatus) {
  const usage = { ...receipt.usage, credits: receipt.usage.credits + receipt.cost };
  const reached = usage.pauseAt > 0 && usage.credits >= usage.pauseAt;
  const status = receipt.status === "running" && (latestStatus === "paused" || reached) ? "paused" : receipt.status;
  const message = { ...receipt.message };
  if (reached) {
    if (["paused", "waiting_input"].includes(status)) message.threshold = usage.pauseAt;
    usage.pauseAt = 0;
  }
  return { usage, status, message };
}

// This is a public projection, not a copy of the internal run metadata.
export function publicUsage(usage = {}) {
  const { inputTokens = 0, cachedInputTokens = 0, outputTokens = 0, credits = 0, pauseAt = 0,
    voiceLead = false, voicePending = false, favorite = false, rating, background = false, stockEnabled = false, photos = [], reviewPending = false, sources = [], researchPending = false } = usage || {};
  return { speech:Boolean(usage?.nativeVoice), reviewed:usage?.reviewed || 0, inputTokens, cachedInputTokens, outputTokens, credits, pauseAt, voiceLead, voicePending, favorite, rating, background, stockEnabled, photos, reviewPending, sources, researchPending, pendingCost: usage?.pendingSettlement?.cost || 0 };
}

export function nextUsage(current, source, duration) {
  const { favorite = false, pauseAt = 0, channel = null, terms = null, stockEnabled = false } = current || {};
  return { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, credits: 0, duration, written: false,
    favorite, pauseAt, channel, terms, stockEnabled, autoSound: Boolean(source?.autoSound), photos: source?.photos || [], sources: source?.sources || [], background: false };
}

export function reviewSamples(session, files, limit, onlyScene) {
  if (limit <= 0 || !["scenes", "svg"].includes(projectMode(session, files))) return [];
  if (session.kind === "svg") return [0.35, 0.8].slice(0, limit).map(f => ({ time: session.promptDuration * f }));
  const scenes = timeline(files).filter(scene => !onlyScene || scene.index === onlyScene);
  const count = Math.min(limit, scenes.length);
  return Array.from({ length: count }, (_, i) => {
    const scene = scenes[Math.floor(i * scenes.length / count)];
    return { index: scene.index, time: scene.start + scene.duration * 0.65 };
  });
}

// Only render the citations actually returned by the provider. Never fetch a model-provided URL.
export function researchSources(annotations) {
  const result = new Map();
  for (const note of Array.isArray(annotations) ? annotations.slice(0, 32) : []) {
    if (note?.type !== "url_citation") continue;
    try {
      const url = new URL(note.url_citation.url);
      if (url.protocol !== "https:" || url.username || url.password || url.href.length > 1500) continue;
      url.hash = "";
      result.set(url.href, { url: url.href, title: line(note.url_citation.title, 120) || url.hostname });
      if (result.size === 6) break;
    } catch { /* Ignore malformed citations. */ }
  }
  return [...result.values()];
}
