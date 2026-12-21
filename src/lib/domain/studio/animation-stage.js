import {checkScene} from "./animation-checks.js";
import {sceneMotionIssue} from "../../video/shot-composition.js";
import {focusWindow} from "../../video/film-story.js";
import {shotCaptions} from "../../video/animation-director.js";

const defaults={x:0,y:0,scale:1,rotate:0,opacity:1,strokeDashoffset:0};
function pose(target,values) {
  if (typeof target!=="string" || !/^#[A-Za-z_][\w-]*$/.test(target) ||
      !values || !Object.keys(values).length || !Object.entries(values).every(([k,v])=>Object.hasOwn(defaults,k) && Number.isFinite(v))) {
    throw new Error("Stage motions need an existing #id and numeric pose properties");
  }
  return values;
}

// The saved tracks include holds, so a later turn can resume even after the
// original tool response has been trimmed out of the conversation.
export function endPoses(part) {
  const actors=new Map();
  for (const {target,to} of [...part.tracks].sort((a,b)=>a.start-b.start)) {
    actors.set(target,{...actors.get(target),...pose(target,to)});
  }
  return actors;
}

// Compile one coordinate space into independently seekable, editable clips.
// A new move only names its destination. Infer its origin per property, even
// when a different property on the same actor is moving concurrently.
function chapterTracks(actors,chapter,scene,width) {
  if (!Array.isArray(chapter.moves) || !chapter.moves.length || chapter.moves.length>80) throw new Error("Provide 1–80 moves per chapter");
  const cues=shotCaptions(scene,width);
  const focus=focusWindow(scene,cues);
  const moves=chapter.moves.map(move=>{
    if (move.onFocus===true) {
      if (!focus) throw new Error("Use onFocus only when actionClock.focus is present");
      return {...move,start:focus.start,duration:move.duration ?? Number((focus.end-focus.start).toFixed(6))};
    }
    if (move.phrase==null) return move;
    const cue=Number.isInteger(move.phrase) && cues[move.phrase-1];
    if (!cue) throw new Error("Use a one-based spoken phrase index");
    return {...move,start:cue.start,duration:move.duration ?? Number((cue.end-cue.start).toFixed(6))};
  }).sort((a,b)=>a.start-b.start);
  const changed=new Map(),tracks=[];
  for (const {target,start,duration,to,ease} of moves) {
    const current=actors.get(target) || {};
    const from={};
    const keys=changed.get(target) || new Set();
    for (const [k,v] of Object.entries(pose(target,to))) {
      from[k]=current[k] ?? defaults[k];
      current[k]=v;
      keys.add(k);
    }
    changed.set(target,keys);
    actors.set(target,current);
    tracks.push({target,start,duration,from,to,ease});
  }
  if (!tracks.some(({from,to})=>Object.keys(to).some(key=>to[key]!==from[key]))) {
    throw new Error("Move at least one stage element to a new pose in each chapter");
  }
  // A resumed chapter reads tracks in time order, which can differ from
  // the order in which the original actors and properties were authored.
  for (const target of [...actors.keys()].sort()) {
    const state=actors.get(target);
    const hold=Object.fromEntries(Object.keys(defaults).filter(key=>Object.hasOwn(state,key) && !changed.get(target)?.has(key))
      .map(key=>[key,state[key]]));
    if (Object.keys(hold).length) tracks.push({target,start:0,duration:scene.duration,from:hold,to:hold});
  }
  return tracks;
}

export function compileStage(args,scenes,prior,{width,requireLabel,inspect,onPartial}) {
  if (!Array.isArray(args.chapters) || !args.chapters.length || args.chapters.length>scenes.length) throw new Error("Supply consecutive chapters from the first unfinished scene");
  if (prior && (!prior.sharedStage || args.html || args.css || args.initial?.length)) throw new Error("Continue the saved stage with chapters only, or use write_scene");
  const html=prior?.html ?? args.html,css=prior?.css ?? args.css ?? "";
  const actors=prior?endPoses(prior):new Map();
  const initial=args.initial ?? [];
  if (!Array.isArray(initial) || initial.length>80) throw new Error("Use at most 80 initial poses");
  for (const {target,values} of initial) actors.set(target,{...pose(target,values)});
  const parts=[];
  for (const [i,chapter] of args.chapters.entries()) {
    const scene=scenes[i];
    try {
      if (chapter?.index!==scene.index || scene.ready || scene.locked) throw new Error("Only consecutive unfinished, unlocked chapters can share a new stage");
      const tracks=chapterTracks(actors,chapter,scene,width);
      const part={sharedStage:true,html,css,tracks};
      const movement=checkScene(part,scene.duration,requireLabel,inspect);
      if (inspect) {
        const issue=sceneMotionIssue(part,scene.duration,movement);
        if (issue) throw new Error(`Chapter ${scene.index}: ${issue}`);
      }
      parts.push(part);
    } catch (error) {
      if (!onPartial || !parts.length) throw error;
      onPartial(error);
      break;
    }
  }
  return parts;
}
