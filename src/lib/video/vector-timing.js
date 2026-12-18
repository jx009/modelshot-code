import {cleanScore} from './animation-score.js';
import {sampledSound} from './score-sampler.js';

// Cue time is always relative to the saved version, not to the last slider
// tick. Otherwise repeated retiming would round and truncate the source.
export function vectorScore(score,from,to,enabled=true) {
  if (!enabled || !score?.length) return [];
  if (to===from) return score;
  const factor=to/from;
  const mapped=score.map(c=>({...c,start:c.start*factor,duration:c.duration*factor}));
  // These are already validated, stored notes. Scaling preserves their work
  // ratio, even for templates longer than a 64-event manual tool call.
  return score.some(c=>sampledSound(c.sound))?mapped:cleanScore(mapped,to);
}
export function vectorTimingIssue(entry,duration) {
  if (entry.begin==null || entry.dur==null) return 'linked';
  if (entry.begin>=duration || (!entry.loop && entry.begin+entry.dur<=0)) return 'outside';
  if (!entry.loop) return entry.begin+entry.dur>duration+.001?'trim':null;
  const cycles=duration/entry.dur;
  return entry.begin>0 || Math.abs(cycles-Math.round(cycles))>.001?'seam':null;
}
export function fitVectorLoop(entry,duration) {
  if (!entry?.dur || entry.begin==null) return null;
  const count=Math.max(1,Math.min(120,Math.round(duration/entry.dur)));
  const dur=duration/count;
  const phase=entry.begin<0?entry.begin%entry.dur/entry.dur:0;
  return {begin:Number((dur*phase).toFixed(6)),dur:Number(dur.toFixed(6)),loop:true};
}
export function staggerVector(entries,changes,indices,duration) {
  const ordered=indices.filter(i=>entries[i]?.dur>0 && entries[i].begin!=null);
  const step=duration/(ordered.length+1);
  if (!ordered.length) return changes;
  const result={...changes};
  ordered.forEach((i,n)=>{result[i]={...changes[i],begin:n*step,dur:2*step,loop:false};});
  return result;
}
