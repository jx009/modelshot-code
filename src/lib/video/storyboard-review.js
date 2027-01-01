import {focusWindow} from './film-story.js';
import {compositionFor} from './shot-composition.js';
import {shotCaptions} from './animation-director.js';

// Do not bake a history lesson, fixed dates, named entities or a shot count
// into the generator. These checks concern the structure of the proposed film.
const normalized=s=>String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const repeated=values=>{
  const found=new Map();
  values.forEach((value,i)=>{
    const key=normalized(value);
    if (key.length<6) return;
    if (!found.has(key)) found.set(key,[]);
    found.get(key).push(i+1);
  });
  return [...found.values()].filter(uses=>uses.length>1).flat();
};
export function storyboardReview(scenes) {
  const layouts=new Set(scenes.map(compositionFor).filter(id=>id!=='auto'));
  const lines=scenes.map(s=>s.narration);
  const unspoken=scenes.flatMap((s,i)=>s.narration && normalized(s.narration)===normalized(s.title)?[i+1]:[]);
  const duplicatedCopy=repeated(lines),duplicatedArt=repeated(scenes.map(s=>s.description));
  const links=scenes.flatMap((s,i)=>/https?:\/\/|\[\d+\]|<\/?(?:div|script|html|svg)\b|\*\*/i.test(s.narration || '')?[i+1]:[]);
  const issues=[];
  if (links.length) issues.push({code:'citations',indices:links});
  if (scenes.length>=4) {
    if (layouts.size<2) issues.push({code:'framing',indices:[]});
    if (duplicatedCopy.length>=Math.max(3,scenes.length/2)) issues.push({code:'copy',indices:duplicatedCopy});
    if (duplicatedArt.length>=Math.max(3,scenes.length/2)) issues.push({code:'art',indices:duplicatedArt});
    if (unspoken.length>=scenes.length/2) issues.push({code:'labels',indices:unspoken});
  }
  return {layouts:layouts.size,issues};
}
export function proposalProblem(scenes,direction) {
  const report=storyboardReview(scenes);
  const warnings={citations:'Remove Markdown, citations and links from narration. Use source numbers only in the sources field.',
    framing:'Use at least two distinct compositions in this explainer. Show a change of view that advances the argument.',
    copy:'Repeated narration. Give each shot a new spoken idea, not a repeated refrain.',
    art:'Repeated visual instructions. Give each shot its own subject action, placement and exit pose.',
    labels:'Use spoken sentences, not a list of chapter titles.'};
  const issue=report.issues.find(i=>i.code==='citations' || direction.varyShots);
  if (!issue) return null;
  return `${warnings[issue.code]}${issue.indices.length?` Check shots ${issue.indices.join(', ')}.`:''}`;
}

// Only accept indices into the citations the platform actually received.
// The user can remove or change a link, but cannot supply an arbitrary URL.
export function sourceNumbers(indices,available) {
  return [...new Set((Array.isArray(indices)?indices:[]).filter(n=>Number.isInteger(n) && n>=1 && n<=Math.min(6,available)))];
}
export function approvedSources(scene,original,available) {
  const unchanged=original && scene.title===original.title && scene.description===original.description &&
    (scene.narration || '')===(original.narration || '') && (scene.intent || '')===(original.intent || '');
  const links=sourceNumbers(scene.sources ?? (unchanged?original.sources:[]),available);
  return {...scene,sources:links};
}

// A shot's local motion clock follows measured speech, not a single global
// cadence. Use the real per-sentence ratios if available. The last action
// settles before the cut, leaving room for a readable closing pose.
export function actionClock(scene,width=1280) {
  const {duration,voiceDuration,voiceTiming,voiceOffset=0}=scene;
  const end=Math.min(duration,voiceOffset+(voiceDuration || duration));
  const round=t=>Number(t.toFixed(3));
  const settle=round(Math.min(duration*.94,end));
  const phrases=scene.phraseCaptions?shotCaptions(scene,width):null;
  const focus=focusWindow(scene,phrases);
  const cues=phrases?phrases.map(c=>c.end):
    voiceTiming?.marks?.map(([,u])=>round(voiceOffset+u*voiceDuration)) || [];
  const beats=cues.filter(t=>t>voiceOffset && t<settle-.12).slice(0,6);
  if (!beats.length && settle-voiceOffset>=2) beats.push(round(voiceOffset+(settle-voiceOffset)*.47));
  return {start:round(voiceOffset),beats,settle,...(focus?{focus}:{})};
}

const narrationTools=new Set(["plan_narration","write_narration","review_narration","stage_narration"]);

// Films use the count to select the next tool set. Standalone SVG uses its
// own private repair checkpoint. The legacy editor keeps the two-strike pause.
export function repairDecision(previous,outcome,truncated=false,continuous=false) {
  if (outcome.changes.size || outcome.question || outcome.status!=='running') return {rejections:0};
  // Narration has its own checkpoint and repair instructions.
  if (outcome.names.length===1 && narrationTools.has(outcome.names[0])) return {rejections:0};
  if (truncated || !outcome.problem) return {rejections:previous.rejections || 0};
  const rejections=(previous.rejections || 0)+1;
  if (continuous || rejections<2) return {rejections};
  return {rejections:0,pause:outcome.names.some(name=>name==='confirm_script' || name==='write_story')?'ANIMATION_PLAN_REVIEW':'ANIMATION_ART_REVIEW'};
}
