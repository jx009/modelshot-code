import {MAX_FILM_SECONDS,MIN_SHOT_SECONDS,millis,planSeconds} from "./shot-plan.js";

// Normalize counts only next to units. Keep the original source copy intact.
export function briefNumbers(text) {
  return text.normalize("NFKC").replace(/[零〇一二两三四五六七八九十百]+(?=\s*(?:[分秒]|个?\s*分?镜))/g,word=>{
    const digits="零一二三四五六七八九";
    const n=word.replaceAll("两","二").replaceAll("〇","零").replace(/[零一二三四五六七八九]/g,d=>digits.indexOf(d));
    const parts=n.match(/^(?:(\d?)百)?0*(?:(\d?)十)?(\d*)$/);
    if (!parts) return word;
    const unit=d=>d===undefined?0:Number(d || 1);
    return String(unit(parts[1])*100+unit(parts[2])*10+Number(parts[3]));
  });
}

// Ignore shot-local cues and durations explicitly rejected by the brief.
export function requestedSeconds(text) {
  const input=briefNumbers(text);
  const times=/(\d+(?:\.\d+)?)\s*(?:分(?:钟)?|min(?:utes?)?)\s*(?:(\d+(?:\.\d+)?)\s*(?:秒|seconds?\b|s\b)|半)|半分钟|(\d+(?:\.\d+)?)\s*(分钟|秒钟?|seconds?\b|s\b|min(?:utes?)?\b)/gi;
  for (const m of input.matchAll(times)) {
    const before=input.slice(0,m.index),after=input.slice(m.index+m[0].length);
    if (/(?:第|前|每隔|每|等待|停顿|停留|倒计时|(?:不限|不限制|无需限制|不要限制|不固定|不要固定)(?:在|为|于)?|\b(?:at|after|every|wait|pause)(?: for)?)\s*$/i.test(before) ||
        /^\s*(?:后|时切|处|later\b|into\b)/i.test(after)) continue;
    if (m[1]) return Number(m[1])*60+Number(m[2] ?? 30);
    if (m[3]) return Number(m[3]) * (/分钟|min/i.test(m[4]) ? 60 : 1);
    return 30;
  }
  return null;
}

// Estimated reading time is used only before a recording exists. Numbers in a
// date, spoken English and pauses have different costs from a Chinese glyph.
export function readingTime(copy="") {
  const chars=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const words=copy.replace(chars," ").match(/\p{L}+(?:['’]\p{L}+)*/gu) || [];
  return (copy.match(chars)?.length || 0)/3.75 + words.length/2.38 +
    (copy.match(/\d/g)?.length || 0)*.24 + (copy.match(/[，、,：:]/g)?.length || 0)*.13 +
    (copy.match(/[。！？；!?;]|\.(?=\s|$)/g)?.length || 0)*.23;
}

export function narrationWeight(text) {
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const words = text.replace(cjk," ");
  return (text.match(cjk)?.length || 0) + (words.match(/[\p{L}\p{N}]+/gu)?.length || 0)*1.7;
}

// Allocate an exact template length by cumulative boundaries. Reserve a
// minimum visual beat even when a voice line is deleted or very short.
export function chapterTimes(shots,total) {
  const floor=Math.max(MIN_SHOT_SECONDS,Math.min(1.4,total/shots.length*.52));
  const weights=shots.map(s=>Math.max(.8,readingTime(s.narration || s.title)));
  const minimums=shots.map(s=>{
    const weight=narrationWeight(s.narration || "");
    return Math.max(floor,weight<=5?0:Math.ceil(weight/4.2*1000)/1000);
  });
  const minimum=minimums.reduce((a,b)=>a+b,0);
  const enough=minimum<=total;
  const unit=(total-(enough?minimum:shots.length*floor))/weights.reduce((a,b)=>a+b,0);
  let start=0,elapsed=0;
  return weights.map((weight,i)=>{
    elapsed+=(enough?minimums[i]:floor)+weight*unit;
    const end=i===shots.length-1?total:millis(elapsed);
    const result={start,duration:millis(end-start)};
    start=end;
    return result;
  });
}

// Only run before illustration, while all shots can move. Keep intentionally
// silent beats. If the take does not fit, let the existing conflict UI handle it.
export function naturalTake(scene,seconds,total,closing,limit=MAX_FILM_SECONDS,speechGapMs) {
  if (!(seconds>0 && Number.isFinite(seconds))) return null;
  const max=millis(Math.min(limit,MAX_FILM_SECONDS)-total+scene.duration);
  const minimum=Math.max(MIN_SHOT_SECONDS,millis(1-total+scene.duration));
  const spoken=Math.ceil(seconds*1000-1e-7)/1000;
  if (spoken>max) return null;
  const tail=Number.isFinite(speechGapMs) ? (closing?0:speechGapMs/1000) : closing ? .56 : /[。！？!?.”’]$/u.test(scene.narration) ? .16 : .08;
  const duration=Math.min(max,Math.max(minimum,millis(spoken+tail)));
  return {tempo:1,extend:millis(duration-scene.duration)};
}

// Never borrow time from a neighbouring drawing or move a locked cut.
export function canExtendVoice(plan,scene) {
  return !!plan.autoDuration && !plan.speechAsset && !plan.manualScore && !plan.locks?.length &&
    !plan.scenes.some(s=>s.locked || s.captionsLocked) && !scene.manualMotion && !scene.panels?.length &&
    !scene.layers?.length && !scene.fx?.length && (!scene.subtitles?.length || scene.autoCuts);
}

// Only remove slack if the old shot ended on its generated narration.
// Remember that decision while the original take is absent in a new version.
export function followsVoice(plan,scene,total=planSeconds(plan.scenes)) {
  if (!scene.voiceId) return scene.followVoice===true;
  if (!scene.speaker || !scene.voiceDuration || scene.voiceOffset || scene.voiceSourceOffset ||
      scene.takes?.length || scene.voiceFade || scene.voiceReview?.reason==="manual") return false;
  const closing=scene===plan.scenes.at(-1);
  const prior=naturalTake(scene,scene.voiceDuration,total,closing,MAX_FILM_SECONDS,plan.speechGapMs);
  return !!prior && Math.abs(prior.extend)<=.001;
}

export function revoiceFit(plan,scene,seconds,total) {
  if (!canExtendVoice(plan,scene)) return null;
  if (seconds<=scene.duration && !followsVoice(plan,scene,total)) return null;
  const fit=naturalTake(scene,seconds,total,scene===plan.scenes.at(-1),MAX_FILM_SECONDS,plan.speechGapMs);
  if (!fit || !fit.extend || (seconds<=scene.duration && fit.extend>0)) return null;
  if (fit.extend<0 && (plan.music || plan.musicAsset) && plan.bed) {
    const {start=0,end,fadeIn=0,fadeOut=0}=plan.bed;
    const duration=millis(total+fit.extend);
    if (end>duration || start>=(end ?? duration) || start+fadeIn+fadeOut>(end ?? duration)+.001) return null;
  }
  return {...fit,delta:fit.extend};
}

// At the ceiling a future estimate should not force a finished recording to
// speed up. Move only unrecorded dialogue. Keep fixed pauses and paid takes.
export function placeRecording(plan,scene,seconds,total,limit=MAX_FILM_SECONDS) {
  const closing=scene===plan.scenes.at(-1);
  const fit=naturalTake(scene,seconds,total,closing,limit,plan.speechGapMs);
  if (fit) return {...fit,delta:fit.extend};
  const future=plan.scenes.filter(s=>s!==scene && !s.voiceId && s.narration?.trim());
  const reserve=future.map(s=>Math.max(0,Math.floor((s.duration-MIN_SHOT_SECONDS)*1000)));
  const available=reserve.reduce((n,x)=>n+x,0);
  const next=naturalTake(scene,seconds,total-available/1000,closing,limit,plan.speechGapMs);
  if (!next || !available) return null;
  const needed=Math.round((total+next.extend-limit)*1000);
  let used=0,weight=0;
  future.forEach((s,i)=>{
    weight+=reserve[i];
    const boundary=Math.round(needed*weight/available);
    s.duration=millis(s.duration-(boundary-used)/1000);
    used=boundary;
  });
  return {...next,delta:millis(next.extend-needed/1000)};
}

export function paceReusedTakes(plan,selected=plan.scenes) {
  let total=planSeconds(plan.scenes);
  for (const scene of selected) {
    if (!scene.voiceId || !scene.voiceDuration) continue;
    const fit=naturalTake(scene,scene.voiceDuration,total,scene===plan.scenes.at(-1),MAX_FILM_SECONDS,plan.speechGapMs);
    if (!fit) continue;
    scene.duration=millis(scene.duration+fit.extend);
    total=millis(total+fit.extend);
  }
  return total;
}
