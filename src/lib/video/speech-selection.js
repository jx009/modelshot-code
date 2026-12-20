import {readingTime} from "./film-pacing.js";

// Admin-approved free clips and no-script auditions share one spoken line.
export const DEFAULT_VOICE_SAMPLE = "欢迎使用来塔绘梦，让我们开始制作视频吧";
export const VOICE_SAMPLE_MAX_SECONDS = 20;

// Auto is a UI preference, not permission to bill an arbitrary channel. Resolve
// it to the exact offer shown on screen before signing off a production run.
export function chooseSpeech(voice,library=[],text="",zh=true) {
  if (voice?.mode!=="auto") return voice;
  const chinese=/\p{Script=Han}/u.test(text) || (!text && zh);
  const offer=library.find(item=>item.managed===true && !item.personalOnly);
  if (!offer) return voice;
  return {mode:"library",provider:offer.provider,id:(!chinese && offer.englishVoice) || offer.defaultVoice,...offerTerms(offer)};
}
export function speechReady(voice,model,library=[]) {
  if (voice.mode==="library") return !voice.backup && !!model?.audioInspection && library.some(p=>p.managed===true && p.provider===voice.provider && p.quote===voice.quote && p.cost===voice.cost && p.meter?.rate===voice.meter?.rate && p.meter?.unit===voice.meter?.unit && (!voice.speed || voice.speed===1 || p.speed) && p.voices.some(v=>v.id===voice.id));
  if (voice.mode==="native") return false;
  return voice.mode!=="auto";
}

// Reading time is only for estimates. Settle with the provider's original
// milliseconds, carrying fractional credits across takes in the same run.
const estimateMs=copy=>copy?.trim()?Math.max(1000,Math.round(readingTime(copy.trim())*1000)):0;
const minutePrice=(ms,rate)=>Math.ceil(ms*rate/60000);
export function minuteCharge(voice,billedMs,previous,runId) {
  const rate=voice.meter.rate;
  const prior=previous && previous.runId===runId && previous.rate===rate ? previous.ms : 0;
  const ms=prior+billedMs;
  return {credits:minutePrice(ms,rate)-minutePrice(prior,rate),meter:{ms,rate,runId}};
}
export function speechCredits(voice,copy,seconds,previous,runId) {
  if (!voice || !Number.isInteger(voice.cost)) return 0;
  const {unit,rate}=voice.meter || {};
  if (unit==="minutes") return minuteCharge(voice,Number.isFinite(seconds) && seconds>0 ?
    Math.round(seconds*1000) : estimateMs(copy),previous,runId).credits;
  if (unit==='characters') return Math.min(voice.cost,Math.ceil(Array.from((copy || '').trim()).length*rate/100));
  if (unit==='seconds' && Number.isFinite(seconds) && seconds>0) return Math.min(voice.cost,Math.ceil(Math.round(seconds*1000)*rate/10000));
  return voice.cost;
}
export function speechTotal(voice,scenes) {
  if (voice?.meter?.unit==="minutes") return minutePrice(scenes.reduce((sum,s)=>sum+estimateMs(s.narration),0),voice.meter.rate);
  return scenes.reduce((sum,s)=>sum+(s.narration?.trim()?speechCredits(voice,s.narration):0),0);
}
export function speechQuote(voice,amount,zh) {
  const estimate=voice?.meter?.unit==="minutes";
  return zh?`${estimate?"预计":"最多"} ${amount} 积分`:`${estimate?"about":"up to"} ${amount} credits`;
}
export function rateLabel(voice,zh) {
  const {unit,rate}=voice?.meter || {};
  if (!unit) return zh?`${voice.cost} 积分 / 段`:`${voice.cost} credits / clip`;
  if (unit==="minutes") return zh?`${rate} 积分 / 分钟`:`${rate} credits / min`;
  const basis=unit==='seconds'?(zh?'10 秒':'10s'):(zh?'100 字':'100 characters');
  return zh?`${rate} 积分 / ${basis}，每段向上取整，最多 ${voice.cost} 积分`:`${rate} credits / ${basis}, rounded up per clip, capped at ${voice.cost}`;
}
export const offerTerms=offer=>({cost:offer.cost,quote:offer.quote,...(offer.meter?{meter:offer.meter}:{})});
