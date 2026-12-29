import {windowLayers,combineLayers} from "./scene-layers.js";
import {speechSlices} from "./clip-sources.js";
// Version-local clips. The API never accepts a serialized piece, media path or
// clock from the browser. Only an existing shot ID and a cut position are inputs.
import {shotCaptions} from './animation-director.js';
import {SHOT_TEXT_LIMIT} from './shot-plan.js';
import {guideWindow} from './film-guide.js';

const round=n=>Number(n.toFixed(6));
const overlap=(start,length,from,to)=>{
  const a=Math.max(start,from), b=Math.min(start+length,to);
  if (b-a<.0001) return null;
  return {start:round(a-from),duration:round(b-a),skip:round(a-start)};
};

export function splitWarning(scene,at) {
  if (scene.locked || scene.captionsLocked) return 'ANIMATION_EDIT_CONFLICT';
  if (!Number.isFinite(at) || at<.5 || scene.duration-at<.499999) return 'ANIMATION_CUT_RANGE';
  return speechSlices(scene).some(t=>{
    const start=t.start+(scene.voiceOffset||0);
    return at>start+.001 && at<start+t.duration-.001;
  }) ? 'ANIMATION_CUT_SPEECH' : null;
}

// The screen text and video clock belong to a visual piece, while captions,
// narration, effects and layer overrides belong to the editable parent shot.
export function visualPieces(scene,part) {
  if (part.pieces) return part.pieces;
  const {html,css,tracks,vector}=part;
  return [{html,css,tracks,...(vector?{vector}:{}),from:0,length:scene.duration,rate:1,original:scene.duration,transition:scene.transition || 'cut'}];
}
function frameSource(scene,i) {
  const {imageId,imageLayout,camera,film,captionStyle,styleTemplate,illustration}=scene.panels?.[i] || scene;
  return {imageId,imageLayout,camera,film,captionStyle,...(illustration?{illustration}:{}),...(styleTemplate!==undefined?{styleTemplate}:{})};
}
function windows(scene,part,from,to) {
  const pieces=[],panels=[];
  let elapsed=0;
  for (const [i,piece] of visualPieces(scene,part).entries()) {
    const clip=overlap(elapsed,piece.length,from,to);
    elapsed+=piece.length;
    if (!clip) continue;
    panels.push(frameSource(scene,i));
    pieces.push({...piece,from:round(piece.from+clip.skip*piece.rate),length:clip.duration,
      transition:clip.skip?'cut':i?piece.transition:scene.transition || 'cut'});
  }
  return {pieces,panels};
}
function sliceAudio(rows,from,to,voice=false) {
  return rows.flatMap(row=>{
    const clip=overlap(row.start,row.duration,from,to);
    if (!clip) return [];
    const {start,duration,skip}=clip;
    const result={...row,start,duration};
    if (voice || row.asset || row.sample || row.library) result.offset=round((row.offset||0)+skip*(row.tempo||1));
    if (voice && (row.fadeIn || row.fadeOut)) {
      result.fadeIn=Math.max(0,round((row.fadeIn || 0)-skip));
      result.fadeOut=Math.max(0,round((row.fadeOut || 0)-(row.duration-duration-skip)));
    }
    if (!voice && (row.asset || row.sample || row.library)) {
      result.fadeIn=Math.max(0,Math.min(duration,(row.fadeIn||0)-skip));
      result.fadeOut=Math.max(0,Math.min(duration-result.fadeIn,(row.fadeOut||0)-(row.duration-duration-skip)));
    }
    return [result];
  });
}
export function sliceNotes(notes,from,to) {
  return (notes || []).flatMap((note,i)=>{
    const clip=overlap(note.start,note.duration,from,to);
    if (!clip) return [];
    return [{...note,start:clip.start,duration:clip.duration,original:note.original || note.duration,
      skip:round((note.skip || 0)+clip.skip),seed:note.seed || i+1}];
  });
}
function withTakes(scene,takes) {
  delete scene.voiceReview;delete scene.voiceTiming;delete scene.voiceId;delete scene.takes;delete scene.speaker;delete scene.voiceTempo;
  delete scene.voiceOffset;delete scene.voiceSourceOffset;delete scene.voiceDuration;delete scene.voiceGain;delete scene.voiceFade;
  if (takes.length) {
    scene.voiceId=takes[0].asset;
    scene.voiceDuration=round(Math.max(...takes.map(t=>t.start+t.duration)));
    scene.takes=takes;
  }
  return scene;
}
function takeList(scene) {
  return speechSlices(scene).map(t=>({...t,start:t.start+(scene.voiceOffset||0),gain:t.gain*(scene.voiceGain??1)}));
}
function subrange(cues,from,to) {
  return cues.flatMap(c=>{
    const hit=overlap(c.start,c.end-c.start,from,to);
    return hit?[{...c,start:hit.start,end:round(hit.start+hit.duration)}]:[];
  });
}
function splitText(scene,at) {
  const text=scene.narration||'', chars=Array.from(text);
  const ratio=(at-(scene.voiceOffset||0))/(scene.voiceDuration || scene.duration);
  let position=Math.max(0,Math.min(chars.length,Math.round(chars.length*ratio)));
  if (position>0 && position<chars.length) {
    const spaces=chars.flatMap((c,i)=>/[，。！？；,.!?;\s]/u.test(c) && i+1<chars.length ? [i+1]:[]);
    const nearest=spaces.sort((a,b)=>Math.abs(a-position)-Math.abs(b-position))[0];
    if (Math.abs(nearest-position)<=Math.max(2,chars.length*.1)) position=nearest;
  }
  return [chars.slice(0,position).join('').trimEnd(),chars.slice(position).join('').trimStart()];
}
export function splitFinished(scene,part,at,newId,width) {
  const texts=splitText(scene,at),subtitles=shotCaptions(scene,width),takes=takeList(scene);
  return [[0,at],[at,scene.duration]].map(([from,to],i)=>{
    const {pieces,panels}=windows(scene,part,from,to);
    const shot={...scene,...panels[0],panels,sources:[],handoff:i?scene.handoff:undefined,shotId:i?newId:scene.shotId,duration:round(to-from),
      narration:texts[i],title:i?`${scene.title.slice(0,75)} · 2`:scene.title,transition:i?'cut':scene.transition || 'cut',
      layers:windowLayers(scene.layers,from,to),subtitles:subrange(subtitles,from,to),fx:sliceAudio(scene.fx || [],from,to),
      autoCuts:scene.autoCuts ?? !Array.isArray(scene.subtitles)};
    if (!Object.hasOwn(panels[0],"styleTemplate")) delete shot.styleTemplate;
    if (shot.focusPhrase && !shot.narration.includes(shot.focusPhrase)) delete shot.focusPhrase;
    if (scene.waypoints) shot.waypoints=guideWindow(scene,from,to);
    return {scene:withTakes(shot,sliceAudio(takes,from,to,true)),part:{pieces,score:sliceNotes(part.score,from,to)}};
  });
}
export function mergeFinished(first,second,width) {
  const a=first.scene,b=second.scene;
  const left=windows(a,first.part,0,a.duration),right=windows(b,second.part,0,b.duration);
  const join=(x,y)=>[...x,...y.map(c=>({...c,start:round(c.start+a.duration)}))];
  const captions=join(shotCaptions(a,width),shotCaptions(b,width).map(c=>({...c,end:round(c.end+a.duration)})));
  const scene={...a,...left.panels[0],sources:[],handoff:b.handoff,intent:undefined,layers:combineLayers(a,b),panels:[...left.panels,...right.panels],duration:round(a.duration+b.duration),
    title:`${a.title} · ${b.title}`.slice(0,80),description:[a.description,b.description].join('\n').slice(0,SHOT_TEXT_LIMIT),
    narration:[a.narration,b.narration].filter(Boolean).join(a.phraseTiming==="characters" && /\p{Script=Han}/u.test(a.narration || "")?"":" "),subtitles:captions,fx:join(a.fx || [],b.fx || []),
    autoCuts:(a.autoCuts ?? !Array.isArray(a.subtitles)) && (b.autoCuts ?? !Array.isArray(b.subtitles))};
  if (a.beat!==b.beat) {delete scene.beat;delete scene.focusPhrase;}
  if (a.acceptance || b.acceptance) scene.acceptance=[...new Set([...(a.acceptance || []),...(b.acceptance || [])])];
  if (a.animation || b.animation) scene.animation=[a.animation,b.animation].filter(Boolean).join("\n").slice(0,SHOT_TEXT_LIMIT);
  if (a.waypoints || b.waypoints) scene.waypoints=[
    ...guideWindow(a,0,a.duration,0,scene.duration),...guideWindow(b,0,b.duration,a.duration,scene.duration)
  ];
  const score=join(first.part.score||[],second.part.score||[]);
  return {scene:withTakes(scene,join(takeList(a),takeList(b))),part:{pieces:[...left.pieces,...right.pieces],score}};
}

// Expand for rendering only. The editing timeline continues to show one shot.
export function playbackPieces(scene,width) {
  if (!scene.pieces) return [scene];
  const cues=shotCaptions(scene,width);
  let elapsed=0;
  return scene.pieces.map((piece,i)=>{
    const local=elapsed;elapsed+=piece.length;
    const panel=scene.panels?.[i] || {};
    return {...piece,...panel,ready:scene.ready,index:scene.index,captionStyle:panel.captionStyle || scene.captionStyle,
      start:scene.start+local,duration:piece.length,transition:i?piece.transition:scene.transition,
      subtitles:subrange(cues,local,elapsed),layers:windowLayers(scene.layers,local,elapsed)};
  });
}
