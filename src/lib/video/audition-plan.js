import {speechTotal} from './speech-selection.js';

// A paid audition has already passed decode and speech inspection. Use only
// a complete take. A speed change must appear in the confirmation, never cut.
export function reuseTempo(audioMs,slot) {
  if (!Number.isSafeInteger(audioMs) || audioMs<=0 || !Number.isFinite(slot) || slot<=0) return null;
  const tempo=Math.max(1,Math.ceil(audioMs/slot-1e-8)/1000);
  return tempo<=1.25?tempo:null;
}
export function auditionPlan(voice,targets,matches,selected) {
  const choices=[],remaining=[],reused=[];
  for (const [i,scene] of targets.entries()) {
    const match=matches.find(m=>m.shotId===scene.shotId);
    const tempo=match && reuseTempo(match.audioMs,scene.duration);
    if (match) choices.push({...match,tempo,index:scene.index ?? i+1});
    if (tempo && selected.includes(scene.shotId)) reused.push({...match,tempo});
    else remaining.push(scene);
  }
  return {choices,reused,remaining,amount:speechTotal(voice,remaining)};
}
