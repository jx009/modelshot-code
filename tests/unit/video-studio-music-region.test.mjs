import {it,expect} from 'vitest';
import {validLoop,musicPosition,trimMusic,matchedMusic} from '../../src/lib/video/music-region.js';
import {mixPlan,publicTrack,mixProblem,defaultBed} from '../../src/lib/video/audio-plan.js';
import {musicChoices} from '../../src/lib/video/audio-library.js';
import {applySound} from '../../src/lib/video/animation-director.js';
import {waveform} from '../../src/lib/video/animation-media.js';
import {effectAnchor,snapAudio,shiftLane} from '../../src/lib/video/lane-edit.js';
import {actionPoints,alignEffect} from '../../src/lib/video/motion-edit.js';
import {audioFilter} from '../../src/workers/animation-audio.mjs';

it('uses one source window for the browser, waveform, renderer and trim operations',()=>{
  const region={from:2,to:4};
  const plan=applySound({scenes:[]},{voice:{mode:'off'},music:'library',trackId:'cc0-calm-loop',region,captions:'off',effects:false});
  const [spec]=mixPlan(plan,[],[],10);
  expect(mixProblem(plan,10)).toBeNull();
  expect(publicTrack(spec).region).toEqual(region);
  expect(musicPosition(spec,2.25,18)).toBeCloseTo(2.25);
  expect(trimMusic(spec,-.25)).toBeCloseTo(3.75);
  expect(shiftLane(plan,[],10,720,{lane:'music',edge:'start',delta:3.2}).plan.bed.offset).toBeCloseTo(3.2);
  expect(waveform([.8,.9,1,.5,.1,.1],1,4,true,4,2,region)).toEqual([14,7,14,7]);
  const filter=audioFilter({...publicTrack(spec),length:10},0,10);
  expect(filter).toContain('aloop=loop=-1:size=96000:start=0');
  expect(filter).toContain('atrim=start_sample=96000:end_sample=192000');
  expect(()=>audioFilter({...publicTrack(spec),kind:'voice',length:10},0,10)).toThrow();
  expect(mixProblem({...plan,bed:{...plan.bed,loop:false}},10)).toBe('ANIMATION_MUSIC_RANGE');
  expect(validLoop({from:1,to:1.2},4)).toBe(false);
  expect(validLoop({from:1,to:33},60)).toBe(false);
  expect(validLoop({from:2,to:10},9)).toBe(false);
  expect(musicPosition(defaultBed,5.2,2)).toBeCloseTo(1.2);
});
it('ranks available music by topic without changing the source collection',()=>{
  const songs=musicChoices(true,[]);
  expect(matchedMusic(songs,{prompt:'中国历史',duration:60})[0].song.id).toBe('cc0-mystical-piano');
  expect(matchedMusic(songs,{prompt:'漫画故事',duration:15})[0].song.id).toBe('cc0-jrpg-piano');
  expect(songs[0].id).toBe('cc0-calm-loop');
});
it('places the accent rather than the source start at a visible action',()=>{
  const part={pieces:[{length:2,from:1,rate:2,tracks:[{start:2,duration:2,target:'.one'}]},{length:2,from:0,rate:1,tracks:[{start:1,duration:.5,target:'.two'}]}]};
  const points=actionPoints(part,{duration:4,motions:[{segment:1,slot:0,start:.5,duration:.8}]});
  expect(points.map(p=>p.at)).toEqual([.5,1.5,2,2.5,3.3]);
  expect(alignEffect({sync:.5,duration:1},.2,2)).toEqual({offset:.3,start:0,duration:.7});
  expect(alignEffect({sync:.5,duration:1},1.4,2)).toEqual({offset:0,start:.9,duration:1});
  expect(alignEffect({sync:0,duration:1},1.999,2)).toBeNull();
});

it('keeps a verified upload window through approval and drops it when removing music',()=>{
  const region={from:1,to:3};
  const sound={music:'upload',trackSeconds:4,trackId:'mine',region,voice:{mode:'off'}};
  const plan=applySound({scenes:[]},sound);
  expect(plan).toMatchObject({musicDuration:4,musicAsset:'mine',bed:{region,offset:1}});
  expect(mixProblem({...plan,musicDuration:2},5)).toBe('ANIMATION_MUSIC_RANGE');
  const silent=applySound(plan,{music:'off',voice:{mode:'off'}});
  expect(silent.musicDuration).toBeUndefined();expect(silent.bed.region).toBeUndefined();
});
it('snaps the audible transient, not an already trimmed-away marker',()=>{
  expect(effectAnchor({sync:.5,offset:.1,duration:1})).toBe(.4);
  expect(effectAnchor({sync:.5,offset:.6,duration:.4})).toBe(0);
  expect(snapAudio(5.55,[],0,.1,[5.6])).toBe(5.6);
  expect(snapAudio(5.55,[],0,0,[5.6])).toBe(5.55);
  expect(alignEffect({sync:.2,duration:.5},1.9999,2)).toBeNull();
});

it('does not move implicit subtitle boundaries when retiming a voice under a caption lock',()=>{
  const scene={index:1,shotId:'a',duration:4,narration:'Test.',voiceId:'take',voiceDuration:2,voiceOffset:0};
  const plan={scenes:[scene],locks:['text']};
  const shifted=shiftLane(plan,[scene],4,720,{lane:'voice',slot:0,shotId:'a',edge:'move',delta:.5});
  expect(shifted.plan.scenes[0]).toMatchObject({voiceOffset:.5,subtitles:[{text:'Test.',start:0,end:2}]});
  expect(scene.subtitles).toBeUndefined();
});
