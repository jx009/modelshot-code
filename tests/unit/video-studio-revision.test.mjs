import {describe,expect,it} from 'vitest';
import {revisionImpact,applyRevision,pendingVisuals,canReviseLine,revisionWork} from '../../src/lib/video/production-revision.js';
import {publicUsage,settledAnimationStep} from '../../src/lib/domain/studio/animation-project.js';

const shots=[1,2,3].map(index=>({index,shotId:`s${index}`,title:`title ${index}`,description:'before',ready:true,narration:'line',voiceId:`audio-${index}`,voiceDuration:2,voiceTiming:[1],subtitles:[1],duration:3}));
const edit={shotId:'s2',base:'before',description:'before',original:{title:'title 2',narration:'line',transition:'cut',composition:'auto'}};
const permission=publicUsage({nativeVoice:true});
describe('edits at a settled production boundary',()=>{
  it('keeps late audio and other shots when changing only the art',()=>{
    const settled=settledAnimationStep({usage:{nativeVoice:true},status:'running',cost:3},'paused');
    expect(settled.status).toBe('paused');expect(settled.usage.credits).toBe(3);
    const change={...edit,description:'new art'},plan={scenes:structuredClone(shots)};
    const impact=revisionImpact(shots,change,publicUsage(settled.usage));
    expect(impact).toMatchObject({missing:[],pending:[2],description:'new art'});
    applyRevision(plan,impact,change);
    expect(plan.scenes).toEqual([shots[0],{...shots[1],description:'new art',transition:'cut'},shots[2]]);
  });
  it('replaces only invalidated narration, never reopens visual generation after the last line',()=>{
    const change={...edit,narration:'new line'},plan={scenes:structuredClone(shots)};
    const impact=revisionImpact(shots,change,permission);
    expect(impact.missing).toEqual([2]);
    expect(revisionWork(impact)).toEqual({voiceLead:false,voicePending:true,written:true});
    applyRevision(plan,impact,change);
    for(const key of ['voiceId','voiceTiming','voiceDuration','subtitles']) expect(plan.scenes[1]).not.toHaveProperty(key);
    expect(plan.scenes[2]).toEqual(shots[2]);
  });
  it('does not promote restored delivery requirements into speech consent',()=>{
    const restored=publicUsage({fullNarration:true,onlyScene:[]});
    expect(restored).toMatchObject({speech:true,recordingEnabled:false,scoped:false});
    expect(canReviseLine(shots[1],{},restored)).toBe(false);
    const caption={...shots[1],voiceId:null};
    expect(canReviseLine(caption,{},restored)).toBe(false);
    expect(canReviseLine(caption,{},publicUsage({}))).toBe(true);
    expect(canReviseLine(caption,{locks:['text']},permission)).toBe(false);
    expect(canReviseLine(caption,{speechAsset:'upload'},permission)).toBe(false);
    const lines=[shots[0],caption,shots[2]];
    expect(revisionImpact(lines,{...edit,narration:'subtitles'},publicUsage({})).missing).toEqual([]);
  });
  it('keeps earlier pending art, excludes settled shots, and handles free transitions',()=>{
    const pending=pendingVisuals({onlyScene:[1,2],revised:[2]});
    const updated=revisionImpact([...shots.slice(0,2),{...shots[2],ready:false,voiceId:null}],{...edit,composition:'macro'},{...permission,pendingVisuals:pending});
    expect(revisionWork(updated)).toMatchObject({onlyScene:[1,2,3],voiceLead:true,voicePending:true});
    const free=revisionImpact(shots,{...edit,transition:'fade'},permission);
    expect(revisionWork(free)).toEqual({written:true,voiceLead:false,voicePending:false});
    for(const diff of [{locked:true},{title:'changed'},{narration:'changed'},{description:'changed'},{composition:'macro'},{transition:'slide'}]) {
      expect(revisionImpact([{...shots[1],...diff}],{...edit,transition:'fade'},permission)).toBeNull();
    }
  });
});

it('stages several explicit retakes at a paused boundary and does not clear the script or score',()=>{
  const edit={shotId:'s1',base:'before',description:'before',redraw:['s1','s3']};
  const plan={scenes:structuredClone(shots)};
  const impact=revisionImpact(shots,edit,permission);
  expect(impact).toMatchObject({retakes:[1,3],pending:[1,3],missing:[]});
  applyRevision(plan,impact,edit);expect(plan.scenes).toEqual(shots);
  expect(revisionImpact(shots,{...edit,narration:'different script'},permission)).toBeNull();
  expect(revisionImpact(shots,{...edit,redraw:['s1','removed']},permission)).toBeNull();
  expect(revisionImpact([shots[0],shots[1],{...shots[2],locked:true}],edit,permission)).toBeNull();
  expect(revisionImpact([shots[0],shots[1],{...shots[2],ready:false}],edit,permission)).toBeNull();
});
