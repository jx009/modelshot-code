import {speechTotal} from './speech-selection.js';
import {revoiceFit} from './film-pacing.js';
import {millis,planSeconds} from './shot-plan.js';

// A paid audition has already passed decode and speech inspection. Use only
// a complete take. A speed change must appear in the confirmation, never cut.
export function reuseTempo(audioMs,slot) {
  if (!Number.isSafeInteger(audioMs) || audioMs<=0 || !Number.isFinite(slot) || slot<=0) return null;
  const tempo=Math.max(1,Math.ceil(audioMs/slot-1e-8)/1000);
  return tempo<=1.25?tempo:null;
}
export function auditionPlan(voice,targets,matches,selected,plan) {
  const choices=[],remaining=[],reused=[];
  // Price selected clips in the same order as the writer. An unchecked
  // option must never create space for, or crowd out, a later clip.
  let total=plan?.autoDuration?planSeconds(plan.scenes):0;
  for (const [i,scene] of targets.entries()) {
    const match=matches.find(m=>m.shotId===scene.shotId);
    const fit=match && total>0 && revoiceFit(plan,scene,match.audioMs/1000,total);
    if (fit && selected.includes(scene.shotId)) total=millis(total+fit.delta);
    const tempo=fit?1:match && reuseTempo(match.audioMs,scene.duration);
    if (match) choices.push({...match,tempo,index:scene.index ?? i+1,...(fit?{extend:fit.extend}:{})});
    if (tempo && selected.includes(scene.shotId)) reused.push({...match,tempo});
    else remaining.push(scene);
  }
  return {choices,reused,remaining,amount:speechTotal(voice,remaining)};
}
