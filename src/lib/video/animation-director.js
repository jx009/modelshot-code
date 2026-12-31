import {MIN_SHOT_SECONDS, filmSeconds,planSeconds} from "./shot-plan.js";
import {briefNumbers,requestedSeconds,readingTime,narrationWeight} from "./film-pacing.js";
import {readTimedScript} from "./timed-script.js";
import {sentenceChunks,wordAligned} from "./speech-timing.js";
import {defaultBed,recordingWindow} from "./audio-plan.js";
import {scoreStyles} from "./score-styles.js";
// Shared defaults for the launcher, the studio and the server-side director.
export function directBrief(text = "") {
  const history = /朝代|朝政|王朝|历史|秦汉|dynast|history|historical/i.test(text);
  const lesson = history || /讲解|解说|科普|教学|知识|原理|演变|为什么|如何|解释|教程|explain|tutorial|how (to|does)|documentary/i.test(text);
  const spoken = lesson || /人声|旁白|配音|朗读|voice[ -]?over|narrat/i.test(text);
  const silent = /静音|无声|不要声音|纯画面|silent\b|no audio/i.test(text.replace(/(?:静音|无声)(?:播放)?(?:时)?也能|不要静音|(?:不要|不能)无声/g, ""));
  const noVoice = silent || /(?:不要|不需要|不加|不含|无需|无)(?:任何)?(?:配音|旁白|解说|人声)|(?:只要|只有|仅|纯)(?:背景)?(?:音乐|配乐)|仅(?:保留)?背景音乐|no (?:voice|narration)|music only/i.test(text);
  const noText = /(?:不要|不需要|不加|无需|无)(?:任何)?(?:文字|文本)|no text/i.test(text);
  const noCaptions = noText || /(?:不要|不需要|不加|无需|无)字幕|no (?:subtitles|captions)/i.test(text);
  // The seconds in a storyboard are a rough plan. Speech sets the real length.
  const requested=readTimedScript(text)?null:requestedSeconds(text);
  const requestedShots=explicitShots(text);
  return { lesson, history, spoken, noVoice, silent, noCaptions, noText, requested,...(requestedShots?{requestedShots}:{}), seconds: filmSeconds(requested ?? (lesson ? 60 : 12)) };
}

export function captionMode(plan) {
  return plan?.captions ?? (plan?.scenes?.some(scene => scene.narration) ? "outline" : "off");
}

function explicitShots(text) {
  if (/一镜到底|single[- ]take|one[- ]shot film/i.test(text)) return 1;
  const input=briefNumbers(String(text));
  for (const match of input.matchAll(/(\d+)\s*(?:个\s*)?(?:分镜|镜头|镜(?!头)|shots?\b|scenes?\b)/gi)) {
    if (/(?:第|每|每隔|不要|不限|不限制|不要限制|不要固定|不固定|(?:shot|scene)\s*#?)(?:在|为|于)?\s*$/i.test(input.slice(0,match.index))) continue;
    // "每段对应一个镜头" pairs shots with paragraphs. It is no total.
    const pairs=/(?:[每各逐]|[\d一]\s*[段句点条项步])[^，,。；;！？!?\n]*$/u.test(input.slice(0,match.index)) || /^\s*(?:per|for (?:each|every))\b/iu.test(input.slice(match.index+match[0].length));
    if (Number(match[1])===1 && pairs) continue;
    if (Number(match[1])) return Number(match[1]);
  }
}

// Pricing estimate only. The scriptwriter never gets this fallback count.
export function plannedShots(text,seconds) {
  const target=explicitShots(text) || Math.round(seconds/7);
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
export function narrationCapacity(sound) {
  return MAX_MIX_TRACKS-Number(!!sound?.music && sound.music!=="off")-Number(!!sound?.effects);
}
export function speechTracksFit(sound,clips) {
  return !generatedSpeech(sound) || clips<=narrationCapacity(sound);
}
export function soundFlags(sound) {
  return { sound, autoSound: generatedScore(sound), nativeVoice: generatedSpeech(sound) };
}
export function applySound(plan, sound, voices = []) {
  const bed=["library","upload"].includes(sound.music) && sound.region?{...defaultBed,region:sound.region,offset:sound.region.from}:
    plan.bed?.region?{...defaultBed}:plan.bed || {...defaultBed};
  const result = { ...plan,bed,voiceover:sound.voice.mode!=="off",voiceName:["library","native"].includes(sound.voice.mode)?sound.voice.id:"",captions: sound.captions, music: sound.music === "library" ? sound.trackId : null,
    musicAsset: sound.music === "upload" ? sound.trackId : null,
    speechAsset: sound.voice.mode === "upload" ? sound.voice.id : null,
    originalMusic: sound.music === "original", effects: sound.effects };
  if (result.originalMusic && plan.arrangement?.version===2 && sound.scoreStyle!==plan.arrangement.style &&
      Object.hasOwn(scoreStyles,sound.scoreStyle)) {
    const {mood,bpm}=scoreStyles[sound.scoreStyle];
    result.arrangement={...plan.arrangement,style:sound.scoreStyle,mood,bpm};
  }
  if (result.musicAsset && sound.trackSeconds) result.musicDuration=sound.trackSeconds;
  else delete result.musicDuration;
  delete result.speechStart;delete result.speechTempo;delete result.speechSourceOffset;delete result.speechDuration;
  delete result.speechReview;
  if (result.speechAsset && sound.voice.seconds) {
    result.speechReview=true;
    const duration=planSeconds(plan.scenes);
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
  return narrationWeight(text) <= Math.max(5, seconds * 4.2);
}

let chineseWords;
// Preview seeks can ask for the same segmentation on every frame. Bound the
// cache to recent browser phrases, never hold server-side scripts in it.
const captionWords=typeof window==="undefined"?null:new Map();
const closing=c=>/[。，、？！；：,.!?;:…”’」』）)\]】》]/u.test(c);
function captionBoundaries(words,limit) {
  if (words.length<=limit || typeof globalThis.Intl?.Segmenter!=="function") return null;
  const text=words.join("");
  if (!/\p{Script=Han}/u.test(text)) return null;
  if (captionWords?.has(text)) return captionWords.get(text);
  chineseWords ||= new Intl.Segmenter("zh",{granularity:"word"});
  const boundaries=new Set();
  let end=0;
  for (const {segment} of chineseWords.segment(text)) {
    end+=Array.from(segment).length;
    boundaries.add(end);
  }
  if (captionWords) {
    if (captionWords.size>=96) captionWords.delete(captionWords.keys().next().value);
    captionWords.set(text,boundaries);
  }
  return boundaries;
}

// Use exactly the same cue boundaries for seeking, playback, MP4 and SRT.
export function captionChunks(narration, width, keepWords=false) {
  const words = Array.from((narration || "").replace(/\s+/g, " ").trim());
  const chunks = [], limit = Math.max(10, Math.floor(width * .8 / 34));
  const breaks=captionBoundaries(words,limit);
  for (let i = 0; i < words.length;) {
    if (words[i]===" ") {i++;continue;}
    let end = Math.min(i + limit, words.length);
    // The width is a soft target. Never put just a question mark or a closing
    // quote on screen for a fraction of a second.
    while (end<words.length && closing(words[end]) && !(/\d/.test(words[end-1]) && /\d/.test(words[end+1]))) end++;
    if (end < words.length) {
      if (breaks && words.length-end<5) end=i+Math.ceil((words.length-i)/2);
      for (let j = end; j > i + limit * .48; j--) {
        if (keepWords && /[.,:]/.test(words[j-1]) && /\d/.test(words[j-2]) && /\d/.test(words[j])) continue;
        if (/[。，、？！；：,.!?;: ]/.test(words[j-1]) && !closing(words[j])) { end = j; break; }
      }
      if (keepWords || breaks) {
        const token=c=>/[a-zA-Z0-9]/.test(c || "");
        const inside=j=>(breaks && !breaks.has(j)) || closing(words[j]) || token(words[j-1]) && token(words[j]) ||
          /\d[.,:]\d/.test(words.slice(j-2,j+1).join("")) || /\d[.,:]\d/.test(words.slice(j-1,j+2).join(""));
        let boundary=end;
        while (boundary>i && inside(boundary)) boundary--;
        if (boundary===i) {
          // Allow a small overhang, but wrap an unbroken identifier or URL.
          let next=end;
          while (next<words.length && next<end+3 && inside(next)) next++;
          if (next===words.length || !inside(next)) boundary=next;
        }
        if (boundary>i) end=boundary;
      }
    }
    chunks.push({ until:end / words.length, text:words.slice(i, end).join("").trim() });
    i = end;
  }
  return chunks;
}

// Prefer complete spoken phrases within a measured sentence. Preserve
// punctuation and never split a decimal or a year at an internal separator.
export function phraseChunks(copy,width) {
  const text=Array.from((copy || "").replace(/\s+/g," ").trim());
  const lines=[];
  let from=0;
  for (let i=0;i<text.length;i++) {
    const last=i===text.length-1;
    const stop=/[，。？！；：!?;:]/.test(text[i]) || /[.,]/.test(text[i]) && text[i+1]===" ";
    if (!last && (!stop || i-from<3 || text.length-i<4)) continue;
    while (i+1<text.length && closing(text[i+1])) i++;
    const phrase=text.slice(from,i+1).join("");
    const cap=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(phrase)?680:1224;
    lines.push(...captionChunks(phrase,Math.min(width,cap),true));
    from=i+1;
  }
  if (lines.length>48) return captionChunks(copy,width,true);
  const weights=lines.map(line=>Math.max(.25,readingTime(line.text)));
  const sum=weights.reduce((a,b)=>a+b,0);
  let elapsed=0;
  return lines.map(({text},i)=>({text,until:(elapsed+=weights[i])/sum}));
}

// Without timestamps use the recorded length, excluding separators from the
// character budget. Round each phrase to milliseconds and settle any rounding
// difference on the final phrase. Preserve manual and measured timing first.
function characterCues(copy,width,offset,duration) {
  if (!/\p{Script=Han}/u.test(copy || "")) return null;
  // A caption can later become the input to an explicit re-record. Keep
  // phrase endings (including closing quotes) attached to the spoken words.
  const phrases=copy.match(/[^，。；、！？]*[，。；、！？]+[”’」』）】》"]*|[^，。；、！？]+$/gu) || [];
  const lines=phrases.flatMap(s=>captionChunks(s,width,true)).map(c=>c.text).filter(Boolean);
  if (lines.some(s=>!/[^\p{P}\s]/u.test(s))) return null;
  const weights=lines.map(s=>Array.from(s.replace(/[，。；、！？]/gu,"")).length);
  const count=weights.reduce((a,b)=>a+b,0);
  const total=Math.round(duration*1000);
  if (!count || lines.length>48 || total<count) return null;
  let at=Math.round(offset*1000);
  const last=at+total;
  return lines.map((text,i)=>{
    const start=at;
    at=i===lines.length-1?last:Math.min(last-(lines.length-1-i),at+Math.round(total*weights[i]/count));
    return {text,start:start/1000,end:at/1000};
  });
}

// A manual track is shot-relative. A reorder moves it without modifying cues;
// a corrected subtitle never changes the text sent to the voice provider.
export function shotCaptions(scene,width) {
  if (Array.isArray(scene.subtitles)) return scene.subtitles;
  const offset=scene.voiceId ? scene.voiceOffset || 0 : 0;
  let start=offset;
  const duration=Math.min(scene.duration-offset,scene.voiceDuration || scene.duration);
  const size=scene.captionStyle?.size || 32;
  const split=scene.phraseCaptions?phraseChunks:captionChunks;
  const measured=sentenceChunks(scene,width*32/size,split);
  if (!measured && scene.phraseTiming==="characters" && !(scene.voiceReview?.status==="matched" && scene.voiceReview.boundaries?.length)) {
    const cues=characterCues(scene.narration,width*32/size,offset,duration);
    if (cues) return cues;
  }
  const chunks=measured || split(scene.narration,width*32/size);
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
