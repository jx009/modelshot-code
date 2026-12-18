import {speechSlices} from './clip-sources.js';

const signature=(obj,keys)=>JSON.stringify(keys.map(k=>obj[k] ?? null));
const same=(a,b,keys)=>signature(a,keys)===signature(b,keys);
const part=(file,scene)=>{
  const value=file.sources?.[`scenes/${scene.index}.json`];
  if (!value) return {};
  try {return JSON.parse(value);} catch {return {};}
};
// Compare stable objects rather than raw timeline.json strings: inserting a
// shot changes every later index and start but not the associated recordings.
export function versionChanges(prior,next) {
  const result=[];
  if (prior.ratio!==next.ratio) result.push({kind:'frame'});
  if (!same(prior,next,['music','musicAsset','volume','bed','scoreVolume','arrangement','originalMusic','fxVolume','effects']) ||
    prior.sources?.['score.json']!==next.sources?.['score.json']) result.push({kind:'mix'});
  if (!same(prior,next,['speechAsset','speechStart','speechDuration','speechTempo','speechSourceOffset','speechFade','voiceVolume'])) result.push({kind:'voice'});
  if (prior.captions!==next.captions) result.push({kind:'captions'});
  if (prior.sources?.['animation.svg']!==next.sources?.['animation.svg'] || prior.sources?.['index.html']!==next.sources?.['index.html']) result.push({kind:'visual'});
  const before=new Map(prior.scenes.map(s=>[s.shotId,s]));
  for (const shot of next.scenes) {
    const old=before.get(shot.shotId);
    const mark=kind=>result.push({kind,at:shot.index,old:old?.index,shotId:shot.shotId});
    if (!old) {mark('added');continue;}
    before.delete(shot.shotId);
    if (!same(old,shot,['index','duration','transition','locked'])) mark('timing');
    const a=part(prior,old),b=part(next,shot);
    if (!same(a,b,['html','css','tracks','pieces','vector']) || !same(old,shot,['imageId','imageLayout','layers','panels','camera','film'])) mark('visual');
    if (!same(a,b,['score']) || !same(old,shot,['fx'])) mark('mix');
    if (JSON.stringify(speechSlices(old))!==JSON.stringify(speechSlices(shot)) || !same(old,shot,['voiceGain','voiceOffset'])) mark('voice');
    if (!same(old,shot,['subtitles','captionStyle','captionsLocked'])) mark('captions');
    if (!same(old,shot,['title','narration','description'])) mark('copy');
  }
  for (const s of before.values()) result.push({kind:'removed',old:s.index,shotId:s.shotId});
  return result;
}
export function matchingTime(from,to,time) {
  const old=from.scenes.find(s=>s.start<=time && time<s.start+s.duration);
  const current=old && to.scenes.find(s=>s.shotId===old.shotId);
  if (current) return current.start+(time-old.start)*current.duration/old.duration;
  return Math.min(to.duration,Math.max(0,time*to.duration/from.duration));
}
