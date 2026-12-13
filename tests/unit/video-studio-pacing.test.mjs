import {it,expect} from 'vitest';
import {borrowSilence} from '../../src/lib/video/audio-plan.js';
import {planSpeechCapacity} from '../../src/lib/domain/studio/speech-capacity.js';
import {playableWindow,retainPlayhead} from '../../src/lib/video/preview-window.js';
import {sceneMotionIssue,illustrationRequired,compositionFor} from '../../src/lib/video/shot-composition.js';

it('uses a selected composition before inferred subject cues',()=>{
  expect(compositionFor({title:'地图',description:'并列对照'})).toBe('compare');
  expect(compositionFor({title:'地图',composition:'macro'})).toBe('macro');
  expect(illustrationRequired('只要纯文字讲解',{lesson:true})).toBe(false);
  const shot={html:'<div class="circle"></div>',css:'',tracks:[{start:0,duration:1,from:{opacity:0},to:{opacity:1}}]};
  expect(sceneMotionIssue(shot,6)).toMatch(/opacity/);
  shot.tracks[0]={start:0,duration:1,from:{x:0},to:{x:48}};
  expect(sceneMotionIssue(shot,6)).toMatch(/entrance/);
  shot.tracks[0].duration=5;
  expect(sceneMotionIssue(shot,6)).toBeNull();
});
it('uses only measured silence and preserves total duration, locks and all words',()=>{
  const first={duration:6,narration:'a',voiceId:'saved',voiceDuration:4},next={duration:6,narration:'b'};
  const plan={scenes:[first,next]};
  expect(borrowSilence(plan,next,7.2)).toEqual({durations:[4.8,7.2],borrowed:1.2});
  expect(first.duration).toBe(6);
  expect(borrowSilence({...plan,locks:['music']},next,7.2)).toBeNull();
  expect(borrowSilence({scenes:[{...first,voiceId:null},next]},next,7.2)).toBeNull();
  expect(borrowSilence({scenes:[{...first,subtitles:[{end:5.93}]},next]},next,7.2)).toBeNull();
});
it('preflights the whole requested scope before synthesis',()=>{
  const lines=[{narration:'甲'},{narration:'乙🌱'},{narration:''}];
  const used={characters:3,requests:1};
  expect(planSpeechCapacity(lines,{dailyRequests:2},used)).toBe('SPEECH_QUOTA');
  expect(planSpeechCapacity(lines,{dailyRequests:2},used,{dailyCharacters:2},null)).toBeNull();
  expect(planSpeechCapacity(lines,{textLimit:1},used)).toBe('SPEECH_TEXT_LIMIT');
  expect(used).toEqual({characters:3,requests:1});
});
it('never plays an unfinished shot or rewinds a still-valid playhead',()=>{
  const scenes=[true,true,false,true].map((ready,i)=>({start:i*2,duration:2,ready}));
  expect(playableWindow(scenes,1)).toEqual({start:0,end:4});
  expect(retainPlayhead(scenes,4.5,8)).toBe(6);
  expect(retainPlayhead(scenes,3.6,8)).toBe(3.6);
  expect(playableWindow([],0)).toBeNull();
});

it('validates a bounded static legacy timeline without evaluating it',async()=>{
  const {upgradeLegacy}=await import('../../src/lib/domain/studio/animation-legacy.js');
  const {checkProject,readPlan,scenePath}=await import('../../src/lib/domain/studio/animation-project.js');
  const {starterFile}=await import('../../src/lib/domain/studio/animation-templates.js');
  const source=starterFile('html','16:9',2).replace('id="stage"></div>','id="stage">A new beginning</div>')
    .replace('timeline({ paused: true });','timeline({ paused: true }); window.mainTimeline.fromTo("#stage",{x:0},{x:140,duration:2},0);');
  const copy=upgradeLegacy(source,'Copy',2,'s');
  expect(readPlan(copy).scenes[0].duration).toBe(2);
  expect(JSON.parse(copy.get(scenePath(1))).tracks[0].to.x).toBe(140);
  expect(copy.has('index.html')).toBe(false);
  expect(()=>checkProject({kind:'html',promptDuration:2},copy)).not.toThrow();
  expect(()=>upgradeLegacy(source,'Copy',1,'s')).toThrow('ANIMATION_LEGACY_COMPLEX');
});

it('does not count a configured but outdated service as available',async()=>{
  const {nodeStatus}=await import('../../src/lib/domain/studio/video-node-status.js');
  const probe=data=>nodeStatus('https://example.invalid','fixture','ready',r=>r.mix===3 && r.review===2,async()=>Response.json(data));
  expect(await probe({mix:2,review:2})).toBe('outdated');
  expect(await probe({mix:3,review:2,busy:true})).toBe('busy');
  expect(await probe({mix:3,review:2,busy:false})).toBe('ready');
});

it('pins the model, published speaker set, unit price and processing scope for queued fixed-price jobs',async()=>{
  const {studioVoiceRevision}=await import('../../src/lib/domain/studio/speech-proof.js');
  const row={name:'a',kind:'openai',creditCost:3};
  const cfg={model:'voice',voiceOptions:{voices:[{id:'a',label:'one'}],region:'local',version:'1'}};
  const first=studioVoiceRevision(row,cfg);
  expect(studioVoiceRevision({...row,creditCost:4},cfg)).not.toBe(first);
  expect(studioVoiceRevision(row,{...cfg,model:'another'})).not.toBe(first);
  for (const change of [{region:'remote'},{version:'2'},{voices:[{id:'a',hidden:true}]}]) {
    expect(studioVoiceRevision(row,{...cfg,voiceOptions:{...cfg.voiceOptions,...change}})).not.toBe(first);
  }
});

it('upgrades bounded relative timing and static from/to chains without executing legacy code',async()=>{
  const {upgradeLegacy}=await import('../../src/lib/domain/studio/animation-legacy.js');
  const {starterFile}=await import('../../src/lib/domain/studio/animation-templates.js');
  const html=starterFile('html','16:9',6).replace('id="stage"></div>','id="stage"><div class="mark">1</div><div class="mark">2</div></div>');
  const convert=code=>upgradeLegacy(html.replace('timeline({ paused: true });',`timeline({ paused: true })${code};`),'Copy',6,'s');
  const tracks=JSON.parse(convert('.from(".mark",{opacity:0,duration:1,stagger:0.2}).to("#stage",{x:200,duration:1},">+=0.3").to("#stage",{x:0,duration:1})').get('scenes/1.json')).tracks;
  expect(tracks[0]).toMatchObject({from:{opacity:0},to:{opacity:1}});
  expect(tracks[1].start).toBeCloseTo(1.5);
  expect(tracks[2]).toMatchObject({start:2.5,from:{x:200},to:{x:0}});
  for(const unsupported of ['.to("#stage",{x:foo(),duration:1})','.to("#stage",{x:12,duration:1},"label")','.to("#stage",{x:12,duration:1});other()','.to("#stage",{x:12,duration:1},"-=2")']) {
    expect(()=>convert(unsupported)).toThrow('ANIMATION_LEGACY_COMPLEX');
  }
});

it('keeps placeholders and pending visual retakes out of playable interval labels',async()=>{
  const {savedIntervals}=await import('../../src/lib/video/preview-window.js');
  const shots=Array.from({length:6},(_,i)=>({index:i+1,ready:i!==3,start:2*i,duration:2}));
  expect(savedIntervals(shots,[2])).toEqual([{first:1,last:1,start:0,end:2},{first:3,last:3,start:4,end:6},{first:5,last:6,start:8,end:12}]);
  expect(savedIntervals(shots,[1,2,3,5,6])).toEqual([]);
});
