import {MIN_SHOT_SECONDS} from "./shot-plan.js";
import {sentenceChunks,wordAligned} from "./speech-timing.js";
import {defaultBed,recordingWindow} from "./audio-plan.js";
// Shared defaults for the launcher, the studio and the server-side director.
export function directBrief(text = "") {
  const history = /朝代|朝政|王朝|历史|秦汉|dynast|history|historical/i.test(text);
  const lesson = history || /讲解|解说|科普|教学|知识|原理|演变|为什么|如何|解释|教程|explain|tutorial|how (to|does)|documentary/i.test(text);
  const spoken = lesson || /人声|旁白|配音|朗读|voice[ -]?over|narrat/i.test(text);
  const silent = /静音|无声|不要声音|纯画面|silent\b|no audio/i.test(text.replace(/(?:静音|无声)(?:播放)?(?:时)?也能|不要静音|(?:不要|不能)无声/g, ""));
  const noVoice = silent || /(?:不要|不需要|不加|不含|无需|无)(?:任何)?(?:配音|旁白|解说|人声)|(?:只要|只有|仅|纯)(?:背景)?(?:音乐|配乐)|仅(?:保留)?背景音乐|no (?:voice|narration)|music only/i.test(text);
  const noText = /(?:不要|不需要|不加|无需|无)(?:任何)?(?:文字|文本)|no text/i.test(text);
  const noCaptions = noText || /(?:不要|不需要|不加|无需|无)字幕|no (?:subtitles|captions)/i.test(text);
  const match = text.match(/(\d+(?:\.\d+)?)\s*(分钟|秒|seconds?\b|s\b|min(?:utes?)?\b)/i);
  const seconds = match ? Math.round(Number(match[1]) * (/分钟|min/i.test(match[2]) ? 60 : 1)) : /两分钟|二分钟/.test(text) ? 120 : /一分钟/.test(text) ? 60 : lesson ? 60 : 12;
  return { lesson, history, spoken, noVoice, silent, noCaptions, noText, seconds: Math.max(1, Math.min(120, seconds)) };
}

export function captionMode(plan) {
  return plan?.captions ?? (plan?.scenes?.some(scene => scene.narration) ? "outline" : "off");
}

// An estimate for the quote and the brief, never a production cutoff.
export function plannedShots(text,seconds) {
  const count=String(text).match(/(\d+)\s*(?:个\s*)?(?:分镜|镜头|镜(?!头)|shots?\b|scenes?\b)/i);
  const target=Number(count?.[1]) || Math.round(seconds/7);
  return Math.max(1,Math.min(Math.floor(seconds/MIN_SHOT_SECONDS),target));
}

export const deliveries = [
  ["auto", "随内容表达", "Auto"], ["documentary", "纪录片解说", "Documentary"],
  ["calm", "沉稳叙事", "Measured narration"], ["curious", "轻松科普", "Curious explainer"],
  ["teacher", "专业教学", "Instructional"], ["energy", "激情澎湃", "Energetic"],
  ["warm", "温柔治愈", "Warm and gentle"], ["playful", "幽默风趣", "Playful"], ["custom", "自定义表达", "Custom"],
];
export function deliveryBrief(sound, intent, suggestion) {
  if (sound?.tone === "custom" && sound.custom?.trim()) return sound.custom.trim().slice(0, 140);
  const preset = deliveries.find(([id]) => id === sound?.tone);
  if (preset && preset[0] !== "auto" && preset[0] !== "custom") return preset[2];
  return suggestion || (intent?.history ? "Measured documentary narration with clear dates and short pauses" : intent?.lesson ? "Conversational teacher, clear emphasis on key concepts" : "Natural, expressive storytelling");
}
export function soundDefaults(prompt, enabled = true) {
  const intent = directBrief(prompt);
  const silent = !enabled || intent.silent;
  return { voice: { mode: silent || intent.noVoice ? "off" : "auto" }, tone: "auto",
    music: silent || /(?:不加|不要|无需|无)(?:背景)?(?:配乐|音乐)|no music|仅人声|只要人声/i.test(prompt) ? "off" : "original",
    effects: !silent && !/(?:无|不要|不加)音效|no (?:sfx|effects)|只要人声|仅人声|(?:只要|只有|仅|纯)(?:背景)?(?:音乐|配乐)|music only/i.test(prompt),
    captions: intent.noCaptions ? "off" : "outline" };
}
export const generatedSpeech = sound => ["auto", "native", "library"].includes(sound?.voice?.mode);
export const generatedScore = sound => sound?.music === "original" || Boolean(sound?.effects);
// Independent audio inputs are a renderer constraint, not a limit on visuals.
// Reserve music and effects before any per-shot recording is purchased.
export const MAX_MIX_TRACKS=64;
export function speechTracksFit(sound,clips) {
  return !generatedSpeech(sound) || clips+Number(!!sound.music && sound.music!=="off")+Number(!!sound.effects)<=MAX_MIX_TRACKS;
}
export function soundFlags(sound) {
  return { sound, autoSound: generatedScore(sound), nativeVoice: generatedSpeech(sound) };
}
export function applySound(plan, sound, voices = []) {
  const bed=["library","upload"].includes(sound.music) && sound.region?{...defaultBed,region:sound.region,offset:sound.region.from}:
    plan.bed?.region?{...defaultBed}:plan.bed || {...defaultBed};
  const result = { ...plan,bed,captions: sound.captions, music: sound.music === "library" ? sound.trackId : null,
    musicAsset: sound.music === "upload" ? sound.trackId : null,
    speechAsset: sound.voice.mode === "upload" ? sound.voice.id : null,
    originalMusic: sound.music === "original", effects: sound.effects };
  if (result.musicAsset && sound.trackSeconds) result.musicDuration=sound.trackSeconds;
  else delete result.musicDuration;
  delete result.speechStart;delete result.speechTempo;delete result.speechSourceOffset;delete result.speechDuration;
  delete result.speechReview;
  if (result.speechAsset && sound.voice.seconds) {
    result.speechReview=true;
    const duration=Math.round(plan.scenes.reduce((total,s)=>total+s.duration,0));
    const fit=recordingWindow(sound.voice.seconds,duration,sound.voice.fit);
    if (fit && !fit.extend) Object.assign(result,{speechSourceOffset:fit.offset,speechTempo:fit.tempo,speechDuration:fit.duration});
  }
  // An agent may suggest only a whitelisted native voice. Never a TTS provider or a user's asset.
  const chosen = sound.voice.mode === "native" ? sound.voice.id : sound.voice.mode === "auto" ? plan.suggestedVoice : null;
  result.voice = voices.some(item => item.id === chosen) ? chosen : null;
  return result;
}

// A conservative reading budget, shared by planning, script edits and approval.
export function narrationFits(text, seconds) {
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const words = text.replace(cjk," ");
  const glyphs = text.match(cjk)?.length || 0;
  const weight = glyphs + (words.match(/[\p{L}\p{N}]+/gu)?.length || 0) * 1.7;
  return weight <= Math.max(5, seconds * 4.2);
}

// Use exactly the same cue boundaries for seeking, playback, MP4 and SRT.
export function captionChunks(narration, width) {
  const words = Array.from((narration || "").replace(/\s+/g, " ").trim());
  const chunks = [], limit = Math.max(10, Math.floor(width * .8 / 34));
  for (let i = 0; i < words.length;) {
    let end = Math.min(i + limit, words.length);
    if (end < words.length) {
      for (let j = end; j > i + limit * .48; j--) {
        if (/[。，、？！；：,.!?;: ]/.test(words[j-1])) { end = j; break; }
      }
    }
    chunks.push({ until:end / words.length, text:words.slice(i, end).join("").trim() });
    i = end;
  }
  return chunks;
}

// A manual track is shot-relative. A reorder moves it without modifying cues;
// a corrected subtitle never changes the text sent to the voice provider.
export function shotCaptions(scene,width) {
  if (Array.isArray(scene.subtitles)) return scene.subtitles;
  const offset=scene.voiceId ? scene.voiceOffset || 0 : 0;
  let start=offset;
  const duration=Math.min(scene.duration-offset,scene.voiceDuration || scene.duration);
  const size=scene.captionStyle?.size || 32;
  const chunks=sentenceChunks(scene,width*32/size,captionChunks) || captionChunks(scene.narration,width*32/size);
  return wordAligned(chunks,scene.voiceReview).map(({until,text})=>{
    const end=Math.round((offset+duration*until)*1000)/1000;
    const cue={start,end,text}; start=end; return cue;
  });
}
export function validCaptions(cues,duration) {
  return cues==null || (cues.length<=48 && cues.every(({start,end,text},i)=>
    Number.isFinite(start) && Number.isFinite(end) && start>=0 && end>start && end<=duration+.001 &&
    (!i || start>=cues[i-1].end) && text.trim() && text.length<=400) && cues.reduce((n,c)=>n+c.text.length,0)<=800);
}
export function subtitleFile(scenes, width) {
  const stamp = seconds => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace(".", ",");
  let offset = 0;
  const cues = [];
  for (const scene of scenes) {
    for (const { start, end, text } of shotCaptions(scene,width)) {
      cues.push(`${cues.length + 1}\n${stamp(offset+start)} --> ${stamp(offset+end)}\n${text}`);
    }
    offset += scene.duration;
  }
  return cues.join("\n\n") + "\n";
}
