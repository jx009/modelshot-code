import {describe,it,expect,vi} from 'vitest';
import {mixPlan,playbackTracks,recordingWindow} from '../../src/lib/video/audio-plan.js';
import {narrationMissing,speechProgress} from '../../src/lib/video/clip-sources.js';
import {nextUsage,publicUsage} from '../../src/lib/domain/studio/animation-project.js';
import {mixHistory,mixReducer} from '../../src/lib/video/mix-history.js';
import {shotCaptions,applySound} from '../../src/lib/video/animation-director.js';
import {sentenceTiming} from '../../src/lib/video/speech-timing.js';
import {filmDraft} from '../../src/lib/domain/studio/animation-drafts.js';
import {speechPublished,speechFingerprint,visibleVoices} from '../../src/lib/domain/studio/speech-proof.js';
import {withSpeechSlot} from '../../src/lib/domain/studio/speech-capacity.js';
import {matchingTime,versionChanges} from '../../src/lib/video/version-changes.js';
import {standaloneDocument} from '../../src/lib/domain/studio/animation-templates.js';
import {attributedSvg,filmNotices} from '../../src/lib/domain/studio/film-notices.js';

const scene={index:1,shotId:'s',start:0,duration:5,voiceId:'recording',voiceDuration:4,narration:'朝代。再看。'};
const missing={...scene,shotId:'b',index:2,start:5,voiceId:null};
const film={duration:10,scenes:[scene,missing]};

describe('V06 / V07 • narration and the source clock',()=>{
  it('preserves requirements across a derivative but never restores paid or background consent',()=>{
    const old={nativeVoice:true,sound:{voice:{backup:{provider:'secondary'}}},background:true};
    const usage=nextUsage(old,old,10);
    expect(usage.sound).toBeUndefined();expect(usage.background).toBe(false);
    expect(usage.nativeVoice).toBeUndefined();expect(publicUsage(usage).speech).toBe(true);
    expect(narrationMissing(film,usage)).toBe(true);
    expect(narrationMissing(film,{...usage,voiceTargets:['s']})).toBe(true);
    expect(narrationMissing(film,{...usage,waived:true})).toBe(false);
    expect(narrationMissing(film,{voiceTargets:['s']})).toBe(false);
    expect(narrationMissing(film,{voiceTargets:['gone']})).toBe(true);
    expect(speechProgress(film,{nativeVoice:true,channel:'a'})).toEqual({provider:'a',requested:2,ready:1});
  });
  it('requires a choice for long recordings; validates source offset, tempo and ripple length',()=>{
    expect(recordingWindow(7.2,6)).toBeNull();
    expect(recordingWindow(7.2,6,{mode:'tempo'})).toMatchObject({tempo:1.2,duration:6});
    expect(recordingWindow(8,6,{mode:'tempo'})).toBeNull();
    expect(recordingWindow(7.2,6,{mode:'extend'}).extend).toBe(2);
    expect(recordingWindow(7.2,6,{mode:'trim',offset:1.201})).toBeNull();
    const plan=applySound(film,{voice:{mode:'upload',id:'take',seconds:15,fit:{mode:'trim',offset:4}},music:'off'});
    expect(mixPlan(plan,plan.scenes,[],10)[0]).toMatchObject({kind:'speech',start:0,offset:4,duration:10});
  });
  it('joins adjacent cuts only at identical source time, rate and gain',()=>{
    const first={kind:'voice',src:'data:audio/mpeg;base64,AAAA',tempo:1.1,offset:2,start:0,duration:2,volume:.8};
    const second={...first,start:2,offset:4.2};
    expect(playbackTracks([first,second])).toEqual([{...first,duration:4}]);
    for (const change of [{volume:.7},{tempo:1},{offset:4},{start:2.01},{src:'different'}]) expect(playbackTracks([first,{...second,...change}])).toHaveLength(2);
    const html=standaloneDocument('<body></body>',720,1280,[first,{...second,volume:.7}],'</pre><script>x</script>');
    expect(html.split(first.src)).toHaveLength(2);expect(html).not.toContain('</pre><script>x');
  });
  it('uses sample-derived sentence marks, preserves locked text and distinguishes estimated pauses',()=>{
    const voiceTiming=sentenceTiming(scene.narration,4,[[3,1000],[6,4000]]);
    expect(voiceTiming.kind).toBe('sentence');
    expect(shotCaptions({...scene,voiceTiming,voiceOffset:.2},1280)).toEqual([{start:.2,end:1.2,text:'朝代。'},{start:1.2,end:4.2,text:'再看。'}]);
    expect(sentenceTiming(scene.narration,4,[[6,8000]],[2.08])?.kind).toBe('pause');
    expect(sentenceTiming(scene.narration,4,[[4,1000],[3,1020],[6,4000]])).toBeNull();
    const subtitles=[{text:'手改',start:.5,end:1}];
    expect(shotCaptions({...scene,voiceTiming,subtitles,captionsLocked:true},720)).toBe(subtitles);
  });
});

describe('V08 • independent draft and edit history',()=>{
  it('undoes a whole-track replacement as one edit and drops redo after branching',()=>{
    const group={},base={scenes:[scene]};
    const change=mixReducer(mixReducer(mixHistory(base),{group,key:'speechAsset',value:'upload'}),{group,key:'scenes',value:[missing]});
    const back=mixReducer(change,{type:'undo'});
    expect(back.present).toBe(base);
    expect(mixReducer(back,{type:'redo'}).present).toEqual(change.present);
    expect(mixReducer(back,{group:{},key:'volume',value:.5}).future).toEqual([]);
  });
  it('does not overwrite another tab, advance the agent, or resurrect a discarded draft',async()=>{
    const run={version:2,eventSequence:1,session:{currentVersion:2},updatedAt:new Date(321),status:'completed',draft:null};
    const tx={$queryRaw:vi.fn(async()=>[{id:"r"}]),animationRun:{findFirst:vi.fn(async()=>run)},animationDraft:{
      createMany:vi.fn(async({data})=>{run.draft=data[0];return {count:1};}),
      updateMany:vi.fn(async({data})=>{run.draft=data;return {count:1};}),
    }};
    const db={$transaction:fn=>fn(tx)},base={sessionId:'p',runId:'r',revision:321};
    const write={...base,cursor:null,payload:{rows:[{shotId:'s'}],mix:null,script:false,index:0}};
    const {cursor}=await filmDraft('owner',write,db);
    await expect(filmDraft('owner',write,db)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
    await filmDraft('owner',{...base,cursor,payload:null},db);
    expect((await filmDraft('owner',base,db)).payload).toBeNull();
    await expect(filmDraft('owner',write,db)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
    run.session.currentVersion=3;
    await expect(filmDraft('owner',base,db)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  });
  it('compares shot identity instead of accidentally treating source paths as IDs',()=>{
    const next={duration:11,scenes:[{...missing,index:1,start:0},{...scene,index:2,start:5,duration:6}]};
    expect(matchingTime(film,next,2.5)).toBe(8);
    expect(versionChanges(film,next).map(v=>v.kind)).toEqual(['timing','timing']);
    expect(versionChanges(film,{...film,scenes:[scene,{...missing,voiceId:'new'}]})).toEqual([{kind:'voice',at:2,old:2,shotId:'b'}]);
  });
});

describe('V10 / V11 / V12 • licensing, activation and admission',()=>{
  it('includes the approved version and deduplicates a repeated soundtrack credit',async()=>{
    const files=new Map([['credits.json',JSON.stringify({id:'intro',version:2,author:'Studio',license:'MIT'})]]);
    const notices=await filmNotices(files,{scenes:[{fx:[{sample:'paper-3'},{sample:'paper-3'}]}]});
    expect(notices).toContain('intro v2 · Studio · MIT');expect(notices.split('Soundza')).toHaveLength(2);
    expect(attributedSvg('<svg></svg>','</desc><script>')).not.toContain('<script>');
  });
  it('does not publish a hidden speaker or treat an empty shelf as ready',()=>{
    const options={voices:[{id:'ok'},{id:'pending',hidden:true}]},cfg={voiceOptions:options};
    cfg.speechProofs=[{voice:'ok',approved:true,fingerprint:speechFingerprint('openai',cfg,'ok')}];
    expect(visibleVoices(options)).toEqual([{id:'ok'}]);expect(speechPublished('openai',cfg)).toBe(true);
    options.defaultVoice='pending';expect(speechPublished('openai',cfg)).toBe(false);
    options.voices[0].hidden=true;expect(speechPublished('openai',cfg)).toBe(false);
  });
  it('refunds admission only before dispatch, not on an unknown upstream result',async()=>{
    const db={$transaction:fn=>fn(db),$queryRaw:vi.fn(),speechLease:{count:async()=>0,create:async()=>({id:'l'}),deleteMany:async()=>({count:1})},speechCapacity:{findUnique:vi.fn(),upsert:vi.fn(),update:vi.fn()}};
    const channel={name:'p',voiceOptions:{}},send=vi.fn(async()=>{throw new Error('timeout');});
    await expect(withSpeechSlot(channel,'a🌱',send,db,async()=>{throw new Error('paused');})).rejects.toThrow('paused');
    expect(send).not.toHaveBeenCalled();expect(db.speechCapacity.update).toHaveBeenCalledWith(expect.objectContaining({data:{requests:{decrement:1},characters:{decrement:2}}}));
    await expect(withSpeechSlot(channel,'a🌱',send,db)).rejects.toThrow('timeout');expect(db.speechCapacity.update).toHaveBeenCalledTimes(1);
  });
});

it('retimes the selected source motion in a composite without accepting new markup',async()=>{
  const {reviseMotion,motionRows}=await import('../../src/lib/video/motion-edit.js');
  const source={pieces:[0,1].map(i=>({html:`<div>${i}</div>`,original:4,length:2,rate:1,from:1,tracks:[{target:'.title',start:0,duration:3,from:{x:10},to:{x:20}}]}))};
  expect(motionRows(source,4)).toHaveLength(2);
  const change={segment:1,slot:0,start:1,duration:2,ease:'out',target:'script',html:'bad'};
  const result=reviseMotion(source,[change],4);
  expect(result.pieces[0]).toEqual(source.pieces[0]);
  expect(result.pieces[1].html).toBe('<div>1</div>');
  expect(result.pieces[1].tracks[0]).toMatchObject({target:'.title',start:1,duration:2});
  expect(reviseMotion(source,[change,change],4)).toBeNull();
  expect(reviseMotion(source,[{...change,start:3}],4)).toBeNull();
});

it('keeps whole narration trim offsets in the shared playback clock',async()=>{
  const {shiftLane}=await import('../../src/lib/video/lane-edit.js');
  const full={scenes:[],speechAsset:'whole',speechTempo:1.2,speechDuration:8};
  const trim={lane:'voice',edge:'start',delta:2};
  expect(shiftLane(full,[],10,1280,trim).error).toBe('ANIMATION_CUT_SPEECH');
  const {plan}=shiftLane(full,[],10,1280,{...trim,confirmSpeech:true});
  expect(mixPlan(plan,[],[],10)[0]).toMatchObject({offset:2.4,start:2,duration:6,tempo:1.2});
  expect(full.speechDuration).toBe(8);
});

it('isolates subsequent proposals made in the same run and rejects a superseded write after waiting for media',async()=>{
  const run={version:1,eventSequence:4,status:'waiting_input',updatedAt:new Date(123),session:{currentVersion:1},draft:null};
  const tx={animationRun:{findFirst:async()=>run},$queryRaw:vi.fn(async()=>[{id:'r'}]),animationDraft:{createMany:async({data})=>{run.draft=data[0];return {count:1};}}};
  const db={$transaction:fn=>fn(tx)},base={sessionId:'s',runId:'r',revision:123};
  const payload={script:true,index:0,rows:[{title:'first script'}],mix:null};
  const {cursor}=await filmDraft('owner',{...base,cursor:null,payload},db);
  expect((await filmDraft('owner',base,db)).payload).toEqual(payload);
  run.eventSequence=5;
  expect(await filmDraft('owner',base,db)).toMatchObject({cursor,payload:null});
  tx.$queryRaw.mockResolvedValueOnce([]);
  await expect(filmDraft('owner',{...base,cursor,payload},db)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
});

it('marks only a take the review heard as different, never a reused take or a review that did not answer',async()=>{
  const {deliveryState}=await import('../../src/components/animation/ProductionCard.jsx');
  const {speechWarnings}=await import('../../src/lib/video/clip-sources.js');
  const run={status:'completed',version:2,usage:{reusedShots:[1],credits:0,speech:true}};
  const shot=voiceReview=>({mode:'scenes',preview:'x',content:'x',scenes:[{index:1,shotId:'s',duration:2,ready:true,narration:'x',voiceId:'a',voiceReview}],captions:'outline'});
  expect(deliveryState(run,shot({status:'review',reason:'audition'}))).toBe('ready');
  expect(deliveryState(run,shot({status:'unavailable'}))).toBe('ready');
  const heard=shot({status:'review'});
  expect(deliveryState(run,heard)).toBe('listen');
  run.usage.heard=speechWarnings(heard,run.usage)[0].keys;
  expect(deliveryState(run,heard)).toBe('ready');
});

it('checks decoded frame count, consecutive black ranges, loop discontinuity and silent buses',async()=>{
  const {reviewFrames,reviewBus}=await import('../deployment/video-quality-signals.mjs');
  const size=64*36,pixels=Buffer.alloc(size*24,160),doc={mode:'svg',seconds:1,shots:[]};
  expect(reviewFrames(pixels,doc)).toMatchObject({still:[1],seam:0,black:[]});
  pixels.fill(0,0,size*2);pixels.fill(0,size*12,size*13);
  expect(reviewFrames(pixels,doc)).toMatchObject({seam:160,black:[0,.5]});
  expect(()=>reviewFrames(pixels.subarray(1),doc)).toThrow();
  expect(reviewBus(Buffer.alloc(16000),1)).toEqual({peak:0,activeSeconds:0});
  expect(()=>reviewBus(Buffer.alloc(150),1)).toThrow();
});
