// UI never supplies CSS, markup or a selector. A motion address is a piece
// and track ordinal in the version being previewed, relative to its source.
export function motionRows(part,duration) {
  return (part.pieces || [{...part,original:duration,length:duration,from:0,rate:1}]).flatMap((piece,segment)=>
    (piece.tracks || []).flatMap((track,slot)=>{
      if (track.start>=piece.from+piece.length*piece.rate || (!track.stagger && track.start+track.duration<=piece.from)) return [];
      return [{segment,slot,target:track.target,start:track.start,duration:track.duration,ease:track.ease || 'out',
        original:piece.original,from:piece.from,to:piece.from+piece.length*piece.rate,stagger:track.stagger || 0}];
    }));
}
export function reviseMotion(part,edits,duration) {
  const seen=new Set();
  const pieces=part.pieces || [part];
  const tracks=pieces.map(p=>p.tracks.slice());
  for (const {segment,slot,start,duration:length,ease} of edits) {
    const key=`${segment}:${slot}`,entry=tracks[segment]?.[slot];
    if (seen.has(key) || !entry || ![start,length].every(Number.isFinite) || start<0 || length<=0 ||
      start+length>(pieces[segment].original || duration)+.001 || !['in','out','linear','inOut'].includes(ease)) return null;
    seen.add(key);tracks[segment][slot]={...entry,start,duration:length,ease};
  }
  return part.pieces?{...part,pieces:pieces.map((p,i)=>({...p,tracks:tracks[i]}))}:{...part,tracks:tracks[0]};
}

// Map source keyframes to their *visible* clock. A trimmed or merged shot
// can start halfway into an old animation, and can have a non-unit rate.
export function actionPoints(part,scene) {
  const points=[];
  const add=(time,kind,name)=>{
    if (!Number.isFinite(time)) return;
    const at=Number(time.toFixed(3));
    if (Number.isFinite(at) && at>=0 && at<scene.duration-.024) points.push({at,kind,name});
  };
  let origin=0;
  for (const [segment,piece] of (part?.pieces || [{...part,from:0,length:scene.duration,rate:1}]).entries()) {
    if (segment) add(origin,'cut',String(segment+1));
    for (const [slot,track] of (piece.tracks || []).entries()) {
      const edit=scene.motions?.find(m=>m.segment===segment && m.slot===slot);
      const start=edit?.start ?? track.start,end=start+(edit?.duration ?? track.duration);
      for (const [kind,time] of [['start',start],['end',end]]) {
        const local=(time-piece.from)/piece.rate;
        if (local>=0 && local<piece.length) add(origin+local,kind,track.target);
      }
    }
    origin+=piece.length;
  }
  for (const [i,layer] of (scene.layers || []).entries()) if (!layer.hidden) add(layer.start,'layer',String(i+1));
  for (const [i,cue] of (scene.subtitles || []).entries()) add(cue.start,'cue',String(i+1));
  const seen=new Set();
  return points.sort((a,b)=>a.at-b.at).filter(p=>{
    const key=`${p.at}:${p.kind}:${p.name}`;
    if (seen.has(key)) return false;
    seen.add(key);return true;
  }).slice(0,160);
}

export function alignEffect(source,time,slot) {
  const round=n=>Math.round(n*1000)/1000;
  if (![time,slot,source.duration].every(Number.isFinite) || time<0 || time>=slot) return null;
  const sync=source.sync ?? 0;
  if (!Number.isFinite(sync) || sync<0 || sync>=source.duration) return null;
  const start=round(Math.max(0,time-sync)),offset=round(Math.max(0,sync-time));
  const duration=round(Math.min(slot-start,source.duration-offset));
  if (duration<.025 || sync-offset>=duration) return null;
  return {start,offset,duration};
}
