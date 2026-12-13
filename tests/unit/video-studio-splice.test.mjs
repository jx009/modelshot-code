import {shiftLane,snapAudio} from "../../src/lib/video/lane-edit.js";
import {describe,expect,it} from 'vitest';
import {MANIFEST,scenePath,timeline,projectScore,readPlan} from '../../src/lib/domain/studio/animation-project.js';
import {sceneDocument} from '../../src/lib/domain/studio/animation-templates.js';
import {editLabels,sceneLabels} from '../../src/lib/domain/studio/animation-labels.js';
import {spliceProject} from '../../src/lib/domain/studio/animation-splice.js';
import {mixPlan} from '../../src/lib/video/audio-plan.js';
import {playbackPieces} from '../../src/lib/video/film-splice.js';
import {referencedIds} from '../../src/lib/video/clip-sources.js';
import {retimePart} from '../../src/lib/video/shot-plan.js';
import {renderScore} from '../../src/lib/video/animation-score.js';

const session={kind:'html',promptRatio:'16:9',promptDuration:8};
const visual=label=>({html:`<p class="title">${label}</p>`,css:'',tracks:[{target:'.title',start:0,duration:4,from:{x:0},to:{x:80}}],
  score:[{sound:'keys',note:68,endNote:68,start:1,duration:2,gain:.5}]});
const film=()=>new Map([[MANIFEST,JSON.stringify({scenes:['a','b'].map((id,i)=>({title:id,shotId:id,description:'movement',duration:4,transition:i?'slide':'cut',
  imageId:`image-${id}`,narration:'Hello world',voiceId:`voice-${id}`,voiceOffset:.5,voiceDuration:3,voiceTempo:1.2,
  subtitles:[{start:1,end:3,text:'Hello world'}],layers:[{id:'layer',imageId:`extra-${id}`,type:'image',start:.5,end:3.8}],
  fx:[{sample:'book-page-flip',start:1.5,duration:1,offset:.1,fadeIn:0,fadeOut:0,gain:.5}]}))})],
  [scenePath(1),JSON.stringify(visual('A'))],[scenePath(2),JSON.stringify(visual('B'))]]);
const part=(files,i)=>JSON.parse(files.get(scenePath(i)));
const cut={kind:'split',shotId:'a',at:2,confirmSpeech:true};
const merge={kind:'merge',shotId:'a',next:'b'};

describe('V08 • completed film editing',()=>{
  it('uses the actual source time, keeping both sides of speech, effects, motion and captions',()=>{
    const old=film(),result=spliceProject(session,old,cut);
    const shots=timeline(result);
    expect(shots.map(s=>s.start)).toEqual([0,2,4]);
    expect(shots[0].shotId).toBe('a');expect(shots[1].shotId).not.toBe('a');
    expect(shots[2].shotId).toBe('b');
    expect(part(result,2).pieces[0]).toMatchObject({from:2,length:2,original:4});
    expect(part(result,3)).toEqual(part(old,2));
    expect(shots[1].layers[0]).toMatchObject({start:0,elapsed:1.5,end:1.8});
    expect(shots[1].subtitles).toEqual([{start:0,end:1,text:'Hello world'}]);
    expect(shots[1].fx[0].offset).toBeCloseTo(.6);
    const tracks=mixPlan(readPlan(result),shots,projectScore(result,8),8);
    expect(tracks.filter(t=>t.kind==='voice').map(t=>[t.asset,t.start,t.offset,t.duration])).toEqual([
      ['voice-a',.5,0,1.5],['voice-a',2,1.8,1.5],['voice-b',4.5,0,3]]);
    expect(Buffer.compare(Buffer.from(renderScore(projectScore(result,8),8)),Buffer.from(renderScore(projectScore(old,8),8)))).toBe(0);
    expect(timeline(old)).toHaveLength(2);
  });
  it('preserves separate artwork, text editing and both audio assets when joining',()=>{
    const joined=spliceProject(session,film(),merge),shot=timeline(joined)[0],source=part(joined,1);
    expect(shot.takes.map(t=>t.start)).toEqual([.5,4.5]);
    expect(new Set(shot.layers.map(l=>l.id)).size).toBe(2);
    expect(referencedIds(readPlan(joined)).sort()).toEqual(['extra-a','extra-b','image-a','image-b','voice-a','voice-b']);
    expect(sceneLabels(source)).toEqual(['A','B']);
    const patched=editLabels(source,[{slot:1,original:'B',text:'new'}],8);
    expect(sceneLabels(patched)).toEqual(['A','new']);
    const playback=playbackPieces({...shot,...source},1280);
    expect(playback.map(p=>[p.index,p.start,p.imageId,p.transition])).toEqual([[1,0,'image-a','cut'],[1,4,'image-b','slide']]);
    const doc=sceneDocument([{...shot,...source}],1280,720,8,'outline',{'extra-a':'data:image/png;base64,AAAA'});
    expect(doc).not.toContain('extra-a');expect(doc).not.toContain('voice-a');expect(doc).not.toContain('image-b');
    expect(JSON.parse(retimePart(JSON.stringify(source),8,16)).pieces[1]).toMatchObject({length:8,rate:.5});
  });
  it('rejects missing consent, stale neighboring shots and locked tracks before mutation',()=>{
    expect(()=>spliceProject(session,film(),{...cut,confirmSpeech:false})).toThrow('ANIMATION_CUT_SPEECH');
    expect(()=>spliceProject(session,film(),{...cut,at:.25})).toThrow('ANIMATION_CUT_RANGE');
    expect(()=>spliceProject(session,film(),{...merge,next:'other'})).toThrow('ANIMATION_EDIT_CONFLICT');
    const original=film(),plan=readPlan(original);plan.scenes[1].captionsLocked=true;original.set(MANIFEST,JSON.stringify(plan));
    expect(()=>spliceProject(session,original,merge)).toThrow('ANIMATION_EDIT_CONFLICT');
  });
});

it('V08: trims from the correct source position and prevents unconfirmed speech loss',()=>{
  const files=film(),scenes=timeline(files),plan=readPlan(files);
  const trim={lane:'voice',slot:0,shotId:'a',edge:'start',delta:.5};
  expect(shiftLane(plan,scenes,8,1280,trim).error).toBe('ANIMATION_CUT_SPEECH');
  const changed=shiftLane(plan,scenes,8,1280,{...trim,confirmSpeech:true});
  expect(changed.plan.scenes[0]).toMatchObject({voiceSourceOffset:.6,voiceOffset:1,voiceDuration:2.5});
  expect(plan.scenes[0]).not.toHaveProperty('voiceSourceOffset');
  const lock=shiftLane(plan,scenes,8,1280,{lane:'voice',edge:'lock'});
  expect(shiftLane(lock.plan,scenes,8,1280,{...trim,confirmSpeech:true}).error).toBe('ANIMATION_EDIT_CONFLICT');
  expect(shiftLane(plan,scenes,8,1280,{shotId:'a',lane:'text',edge:'move',slot:0,delta:2}).error).toBe('ANIMATION_CAPTION_RANGE');
  expect(snapAudio(3.47,scenes,0,.05)).toBe(3.5);
});

it('V08: advancing a shot window cannot reset its clock or reveal a hidden image reference',()=>{
  const original=film();
  const first=spliceProject(session,original,{...cut,at:1});
  const id=timeline(first)[1].shotId;
  const again=spliceProject(session,first,{...cut,at:1,shotId:id});
  expect(part(again,3).pieces[0].from).toBe(2);
  const source={...timeline(again)[2],...part(again,3),layers:[{id:'user-layer',type:'image',hidden:true,start:0,end:1,imageId:'private-image'}]};
  const content=sceneDocument([source],1280,720,2,'off',{'private-image':'data:image/png;base64,PRIVATE'});
  expect(content).not.toContain('private-image');
  expect(content).not.toContain('PRIVATE');
});
