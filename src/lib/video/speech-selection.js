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

// Variable rates have an explicit per-clip ceiling. For a new voice the actual
// seconds are unknowable until decoding; never charge above the accepted cap.
export function speechCredits(voice,copy,seconds) {
  if (!voice || !Number.isInteger(voice.cost)) return 0;
  const {unit,rate}=voice.meter || {};
  if (unit==='characters') return Math.min(voice.cost,Math.ceil(Array.from((copy || '').trim()).length*rate/100));
  if (unit==='seconds' && Number.isFinite(seconds) && seconds>0) return Math.min(voice.cost,Math.ceil(Math.round(seconds*1000)*rate/10000));
  return voice.cost;
}
export const speechTotal=(voice,scenes)=>scenes.reduce((sum,s)=>sum+(s.narration?.trim()?speechCredits(voice,s.narration):0),0);
export function rateLabel(voice,zh) {
  const {unit,rate}=voice?.meter || {};
  if (!unit) return zh?`${voice.cost} 积分 / 段`:`${voice.cost} credits / clip`;
  const basis=unit==='seconds'?(zh?'10 秒':'10s'):(zh?'100 字':'100 characters');
  return zh?`${rate} 积分 / ${basis}，每段向上取整，最多 ${voice.cost} 积分`:`${rate} credits / ${basis}, rounded up per clip, capped at ${voice.cost}`;
}
export const offerTerms=offer=>({cost:offer.cost,quote:offer.quote,...(offer.meter?{meter:offer.meter}:{})});
