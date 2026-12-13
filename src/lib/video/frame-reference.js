// Keep the float from the player. Round only for human-readable timecodes.
export function frameClock(seconds) {
  const cs=Math.round(seconds*100);
  const pad=n=>String(n).padStart(2,"0");
  return `${pad(Math.floor(cs/6000))}:${pad(Math.floor(cs/100)%60)}.${pad(cs%100)}`;
}

// Cuts are right-continuous, including inside a merged shot. Only the last
// shot owns the inclusive end of the film. A transition belongs to the arrival.
export function frameScene(scenes,time,duration) {
  if (!Number.isFinite(time) || time<0 || time>duration) return null;
  const shot=scenes.findLast(s=>s.start<=time);
  return shot && time<=shot.start+shot.duration+.001 ? shot : null;
}

// A still needs at most one predecessor. Keep absolute start times and the
// complete set of source pieces (including an internal transition) intact.
export function frameWindow(scenes,index,transition) {
  return scenes.slice(Math.max(0,index-(transition?2:1)),index);
}

export function sourcePosition(scene,part,time) {
  let start=scene.start, pieceIndex=null, source=part;
  if (part.pieces) {
    let offset=0;
    for (const [i,piece] of part.pieces.entries()) {
      if (scene.start+offset>time) break;
      source=piece; pieceIndex=i; start=scene.start+offset;
      offset+=piece.length;
    }
  }
  const transition=pieceIndex ? source.transition : scene.transition;
  const duration=source.length ?? scene.duration;
  const elapsed=Math.min(duration,time-start);
  const blending=start>0 && ["fade","slide"].includes(transition) && elapsed<Math.min(.4,duration/3);
  return {time,index:scene.index,localTime:time-scene.start,pieceIndex,
    sourceTime:(source.from || 0)+elapsed*(source.rate || 1),sourceDuration:source.original ?? duration,
    ...(blending?{transition}:{})};
}
