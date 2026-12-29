// The timeline's time resolution already bounds valid storyboard sizes. Don't
// impose a second cap tied to how many calls the director has made.
import {MAX_FILM_SECONDS,MIN_SHOT_SECONDS} from "./film-capacity.mjs";
export {MIN_SHOT_SECONDS,MAX_SVG_SECONDS,TIMELINE_SLOTS,MAX_FILM_SECONDS} from "./film-capacity.mjs";
// Shot directions are prose for the illustrator, so their length is guidance.
// These bounds only stop a runaway reply. Nothing below them is cut or refused.
export const SHOT_TEXT_LIMIT=2000, HANDOFF_LIMIT=500;
export const millis = value => Math.round(value*1000)/1000;
export const filmSeconds = value => Math.max(1, Math.min(MAX_FILM_SECONDS, millis(Number(value) || 1)));
export const validFilmSeconds = value => Number.isFinite(value) && value>=1 && value<=MAX_FILM_SECONDS && value===millis(value);


// Script and finished timeline use the same edit vocabulary. Only editable
// fields travel back to the server; media is resolved from the source snapshot.
export function editableShots(scenes) {
  return scenes.map(({shotId,title,description,duration,narration,transition,composition,intent,handoff,sources},i)=>({
    shotId:shotId || `legacy-${i+1}`,title,description,duration,...(intent?{intent}:{}),...(handoff?{handoff}:{}),...(sources?{sources}:{}),...(composition?{composition}:{}),
    narration:narration || "",transition:transition || "cut",
  }));
}
export const planSeconds = rows => millis(rows.reduce((n,s)=>n+s.duration,0));
export function planProblem(rows,finished=false) {
  if (!rows?.length || rows.some(row=>!row.title?.trim() || (!finished && !row.description?.trim()) || !Number.isFinite(row.duration) || row.duration<MIN_SHOT_SECONDS)) return "fields";
  const total = planSeconds(rows);
  if (!validFilmSeconds(total)) return "duration";
  if (new Set(rows.map(s=>s.shotId)).size!==rows.length) return "identity";
  return "";
}
export function moveShot(rows,id,destination) {
  const source=rows.findIndex(row=>row.shotId===id);
  if (source<0 || source===destination || destination<0 || destination>=rows.length) return rows;
  const result=rows.slice();
  result.splice(destination,0,...result.splice(source,1));
  return result;
}
export function cutScript(row,id) {
  const duration=Math.floor(row.duration*2)/4;
  const chars=Array.from(row.narration);
  const middle=Math.ceil(chars.length/2);
  const stops=chars.flatMap((c,i)=>/[。！？；，.!?;,\s]/u.test(c) && i<chars.length-1 ? [i+1] : []);
  const split=stops.sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle))[0] || middle;
  return [{...row,handoff:undefined,sources:[],duration,narration:chars.slice(0,split).join("").trimEnd()},
    {...row,shotId:id,intent:undefined,sources:[],title:`${row.title.slice(0,76)} · 2`,duration:row.duration-duration,narration:chars.slice(split).join("").trimStart(),transition:"cut"}];
}
export function joinScript(a,b) {
  const narration=[a.narration,b.narration].filter(Boolean).join(/\p{Script=Han}/u.test(a.narration || "")?"":" ");
  const description=[a.description,b.description].filter(Boolean).join("\n");
  if (narration.length>400 || description.length>SHOT_TEXT_LIMIT) return null;
  return {...a,narration,description,intent:[a.intent,b.intent].filter(Boolean).join(" · ").slice(0,120),handoff:b.handoff,sources:[],duration:Math.round((a.duration+b.duration)*1000)/1000};
}
export function editHistory(history,rows) {
  if (rows===history.rows) return history;
  return {past:[...history.past.slice(-49),history.rows],rows,future:[]};
}
export function travelHistory(history,undo) {
  const from=undo?"past":"future",to=undo?"future":"past";
  if (!history[from].length) return history;
  return {[from]:history[from].slice(0,-1),rows:history[from].at(-1),[to]:[...history[to],history.rows]};
}

// Resolve a new timeline from an immutable source. Both the preview and the
// writer use this transform; only the server resolves stored media and markup.
export function arrangementRows(scenes) {
  return scenes.map(({shotId,title,duration,transition,locked})=>({shotId,title,duration,transition:transition || "cut",locked:!!locked}));
}

export function arrangementConflict(original,rows,wholeVoice) {
  const length=planSeconds(rows);
  if (!rows.length || !validFilmSeconds(length) ||
      new Set(rows.map(r=>r.shotId)).size!==rows.length) return "ANIMATION_EDIT_CONFLICT";
  const changed=original.length!==rows.length || original.some((s,i)=>s.shotId!==rows[i].shotId || s.duration!==rows[i].duration);
  if (changed && wholeVoice) return "ANIMATION_WHOLE_TRACK";
  const lookup=new Map(original.map(s=>[s.shotId,s]));
  for (const [i,s] of original.entries()) {
    if (!s.locked) continue;
    const row=rows[i];
    if (row?.shotId!==s.shotId || row.source || row.duration!==s.duration || row.title!==s.title ||
      row.transition!==(s.transition || "cut") || Math.abs(planSeconds(rows.slice(0,i))-s.start)>.001) return "ANIMATION_EDIT_CONFLICT";
  }
  for (const row of rows) {
    const src=lookup.get(row.source || row.shotId);
    if (!src || (row.source && lookup.has(row.shotId)) || !Number.isFinite(row.duration) || row.duration<MIN_SHOT_SECONDS) return "ANIMATION_EDIT_CONFLICT";
    if (src.voiceId && row.duration+.001<(src.voiceDuration || src.duration)+(src.voiceOffset || 0)) return "ANIMATION_VOICE_LONG";
    if (src.subtitles?.some(c=>c.end>row.duration+.001)) return "ANIMATION_CAPTION_RANGE";
    if (src.fx?.some(c=>c.start+c.duration>row.duration+.001)) return "ANIMATION_EFFECT_RANGE";
  }
  return null;
}

export function retimePart(content,before,after) {
  if (before===after) return content;
  const part=JSON.parse(content), factor=after/before;
  for (const piece of part.pieces || []) {
    piece.length*=factor;piece.rate/=factor;
  }
  for (const track of [...(part.tracks || []),...(part.score || [])]) {
    track.start*=factor; track.duration*=factor;
    if (track.stagger) track.stagger*=factor;
    if (track.original) track.original*=factor;
    if (track.skip) track.skip*=factor;
  }
  return JSON.stringify(part);
}

// Rolling edit: move the cut, keeping both the project duration and all other
// cuts unchanged. Snap to the playhead, real speech ends or subtitle boundaries.
export function rollingCut(scenes,index,time,snap=.09,playhead) {
  const left=scenes[index], right=scenes[index+1];
  if (!left || !right || !Number.isFinite(time)) return null;
  const start=left.start,end=right.start+right.duration;
  const edges=[playhead,right.start,Math.round(time*10)/10];
  for (const shot of [left,right]) {
    if (shot.voiceDuration) edges.unshift(shot.start+(shot.voiceOffset||0)+shot.voiceDuration);
    for (const cue of shot.subtitles || []) edges.unshift(shot.start+cue.start,shot.start+cue.end);
  }
  const nearest=edges.find(x=>Number.isFinite(x) && Math.abs(x-time)<=snap);
  const cut=Math.min(end-.5,Math.max(start+.5,nearest ?? time));
  const rows=arrangementRows(scenes);
  const length=Math.round((cut-start)*1000)/1000;
  rows[index].duration=length;
  rows[index+1].duration=Number((left.duration+right.duration-length).toFixed(6));
  return rows;
}

export function moveSelection(scenes,ids,destination) {
  const chosen=new Set(ids),rows=arrangementRows(scenes);
  const selected=rows.filter(s=>chosen.has(s.shotId));
  if (!selected.length || chosen.has(rows[destination]?.shotId)) return rows;
  const rest=rows.filter(s=>!chosen.has(s.shotId));
  const at=rest.findIndex(s=>s.shotId===rows[destination]?.shotId);
  if (at<0) return rows;
  rest.splice(at+Number(destination>rows.findIndex(s=>chosen.has(s.shotId))),0,...selected);
  return rest;
}

// A transition can be edited in either inspector. A board reorder alone must
// not silently reset an entrance chosen in Media, and vice versa.
export function composeRows(original,mixed,rows) {
  const saved=new Map(original.map((scene,i)=>[scene.shotId,{scene,mix:mixed[i]}]));
  const result=[];
  for (const row of rows) {
    const input=saved.get(row.source || row.shotId);
    if (!input?.mix) return {error:'ANIMATION_EDIT_CONFLICT'};
    const {scene,mix}=input;
    const prior=scene.transition || 'cut';
    const transition=mix.transition || 'cut';
    if (transition!==prior && row.transition!==prior && row.transition!==transition) return {error:'ANIMATION_TRANSITION_CONFLICT'};
    if (mix.duration!==scene.duration && row.duration!==scene.duration && row.duration!==mix.duration) return {error:'ANIMATION_EDIT_CONFLICT'};
    result.push({...row,duration:mix.duration===scene.duration?row.duration:mix.duration,transition:row.transition===prior?transition:row.transition});
  }
  return {rows:result};
}
