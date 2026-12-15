import {shotCaptions} from "./animation-director.js";
import {millis} from "./shot-plan.js";

// Labels are display copy. A spoken phrase locates each one after recording or
// reordering. Keep private narration and planning notes out of the player.
export function chapterGuide(input,scenes,derive=false) {
  if (!Array.isArray(input?.points)) {
    if (!derive || scenes.length<3 || scenes.length>8) return null;
    const labels=scenes.map(s=>s.title.trim());
    if (new Set(labels).size!==labels.length || labels.some(x=>Array.from(x).length>6)) return null;
    input={points:labels.map((label,i)=>({chapter:i+1,label}))};
  }
  const color=value=>typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value);
  const points=[];
  for (const p of input.points.slice(0,12)) {
    const scene=scenes[p?.chapter-1];
    if (!Number.isInteger(p?.chapter) || !scene || typeof p.label!=="string" || !p.label.trim()) continue;
    const label=p.label.trim();
    if (Array.from(label).length>12) continue;
    const phrase=typeof p.phrase==="string"?p.phrase.trim().slice(0,40):"";
    points.push({chapter:p.chapter,label,phrase:scene.narration?.includes(phrase)?phrase:""});
  }
  if (points.length<2) return null;
  return {points,accent:color(input.accent)?input.accent:"#e5bc71",
    ink:color(input.ink)?input.ink:"#fff5dd",paper:color(input.paper)?input.paper:"#151923"};
}

export function bindGuide(plan) {
  if (!plan.guide) return;
  for (const [i,scene] of plan.scenes.entries()) {
    const points=plan.guide.points.filter(p=>p.chapter===i+1).map(({label,phrase})=>({label,phrase}));
    if (points.length) scene.waypoints=points;
  }
  delete plan.guide.points;
}

function localPoints(scene) {
  if (!scene.waypoints?.length) return [];
  const cues=shotCaptions(scene,1280);
  return scene.waypoints.map(({label,phrase,ratio},i)=>{
    const cue=phrase && cues.find(c=>c.text.includes(phrase));
    const at=cue?cue.start+(cue.end-cue.start)*cue.text.indexOf(phrase)/cue.text.length:
      scene.duration*(ratio ?? i/scene.waypoints.length);
    return {label,at};
  });
}

// A splice freezes each milestone onto its surviving visual window. Ratios
// follow future speed changes and never depend on an edited subtitle string.
export function guideWindow(scene,from,to,offset=0,length=to-from) {
  return localPoints(scene).flatMap(({label,at})=>at>=from && at<to?
    [{label,ratio:(at-from+offset)/length}]:[]);
}

export function timedGuide(scenes,guide) {
  if (!guide) return null;
  const points=[];
  for (const scene of scenes) {
    for (const {label,at} of localPoints(scene)) {
      points.push({label,time:millis(scene.start+at)});
    }
  }
  if (points.length<2 || points.length>12) return null;
  points.sort((a,b)=>a.time-b.time);
  return {ink:guide.ink,paper:guide.paper,accent:guide.accent,points};
}
