import {validCaptions} from './animation-director.js';
import {wordAligned} from './speech-timing.js';

// Only this explicit operation turns caption text into a paid script. Nothing
// in the ordinary subtitle editor or the draft saver invokes a voice service.
export function spokenCaptions(cues) {
  let text='';
  for (const cue of cues || []) {
    const line=cue.text.replace(/\s+/gu,' ').trim();
    if (!line) continue;
    const space=/[a-zA-Z0-9.,!?;:…]$/.test(text) && /^[a-zA-Z0-9]/.test(line);
    text+=(space?' ':'')+line;
  }
  return text;
}
export function canCorrect(base,current,index) {
  if (!base.scenes[index] || !current.scenes[index]) return false;
  // Do not silently discard unrelated edits when starting a new candidate.
  const normalized=state=>JSON.stringify(state,(name,value)=>{
    if (value===state.scenes[index]) {
      const row={...value};
      for (const key of ['subtitles','captionStyle','narration','voiceId','voiceOffset']) delete row[key];
      return row;
    }
    return value;
  });
  const shot=current.scenes[index],original=base.scenes[index];
  const sameTake=shot.voiceId===original.voiceId && shot.voiceOffset===original.voiceOffset;
  const changedScript=shot.narration!==original.narration && !shot.voiceId && !shot.voiceOffset;
  return (sameTake || changedScript) && normalized(base)===normalized(current);
}
export function correctedScript(scene,correction) {
  if (!scene || scene.locked || scene.captionsLocked || scene.shotId!==correction.shotId) return null;
  const cues=correction.cues;
  if (cues && (!validCaptions(cues,scene.duration) || spokenCaptions(cues)!==correction.text)) return null;
  if (!correction.text.trim() || correction.text.length>400) return null;
  return {...scene,narration:correction.text.trim(),captionStyle:correction.style,
    subtitles:cues,alignPending:!!cues,autoCuts:false};
}

// Work on the new run only. Preserve every edited line and its styling. A
// provider sentence boundary wins over estimated character interpolation;
// exact word matches refine the remaining boundaries if available.
export function alignCorrection(scene) {
  if (!scene.alignPending) return;
  delete scene.alignPending;
  const cues=scene.subtitles;
  if (!cues?.length || !scene.voiceDuration) return;
  const total=Array.from(scene.narration).length;
  const marks=scene.voiceTiming?.marks || [[total,1]];
  const fractions=cues.map((cue,i)=>{
    const count=Array.from(spokenCaptions(cues.slice(0,i+1))).length;
    let low=0,base=0;
    for (const [at,ratio] of marks) {
      if (at>=count) return {...cue,until:base+(ratio-base)*(count-low)/(at-low)};
      low=at;base=ratio;
    }
    return {...cue,until:count/total};
  });
  let start=0;
  const timed=wordAligned(fractions,scene.voiceReview).map(({until,...cue},index)=>{
    const end=index===cues.length-1?scene.voiceDuration:Math.round(until*scene.voiceDuration*1000)/1000;
    const result={...cue,start,end};start=end;return result;
  });
  // Tiny sub-millisecond cues must not invalidate an already generated take.
  if (validCaptions(timed,scene.duration)) scene.subtitles=timed;
}
