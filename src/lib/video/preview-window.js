// On a phone the initial track view should leave room for a fitted picture
// and at least a ruler + a clip. The resize handle can deliberately trade
// more of the stage for additional lanes.
export function timelineLimit(available, fittedHeight, compact, custom) {
  const maximum = Math.max(0, Math.floor(available * .58));
  if (!compact || custom) return maximum;
  const reserve = Math.max(available * .55, fittedHeight + 10);
  return Math.min(maximum, Math.max(96, Math.floor(available - reserve)));
}

// Contiguous saved intervals only. A missing shot is not a black video clip;
// its audio must not play as though the missing visual were delivered.
export function playableWindow(scenes,time) {
  if (!scenes?.length || scenes.every(s=>s.ready!==false)) return null;
  let at=scenes.findIndex(s=>s.start<=time && time<s.start+s.duration);
  if (at<0 || !scenes[at].ready) {
    at=scenes.findIndex(s=>s.ready && s.start>=time);
    if (at<0) at=scenes.findIndex(s=>s.ready);
  }
  if (at<0) return {start:0,end:0};
  let first=at,last=at;
  while (first>0 && scenes[first-1].ready) first--;
  while (last<scenes.length-1 && scenes[last+1].ready) last++;
  return {start:scenes[first].start,end:scenes[last].start+scenes[last].duration};
}
export function retainPlayhead(scenes,position,duration) {
  const value=Number.isFinite(position)?Math.min(duration,Math.max(0,position)):0;
  const window=playableWindow(scenes,value);
  return window && (value<window.start || value>=window.end)?window.start:value;
}

// Disjoint intervals remain individually reachable when a batch finishes
// out of order. Never advertise an outdated retake as new artwork.
export function savedIntervals(scenes,pending=[]) {
  const list=[];
  for (const s of scenes) {
    if (!s.ready || pending.includes(s.index)) continue;
    const prior=list.at(-1);
    if (prior && prior.last===s.index-1 && Math.abs(prior.end-s.start)<.001) {
      prior.end=s.start+s.duration;prior.last=s.index;
    } else list.push({first:s.index,last:s.index,start:s.start,end:s.start+s.duration});
  }
  return list;
}
