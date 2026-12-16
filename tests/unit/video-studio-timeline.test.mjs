import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {mixPlan,mixProblem,mixGain,offlineGain,publicTrack,defaultBed,speechFit} from "../../src/lib/video/audio-plan.js";
import {accents,musicBeds} from "../../src/lib/video/audio-library.js";
import {editIntent} from "../../src/lib/video/edit-intent.js";
import {MAX_FILM_SECONDS,arrangementConflict,rollingCut,moveSelection,retimePart} from "../../src/lib/video/shot-plan.js";
import {editLabels,sceneLabels} from "../../src/lib/domain/studio/animation-labels.js";
import {audioFilter,verifyOutput} from "../../src/workers/animation-audio.mjs";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {applyToolCalls,scenePath,MANIFEST} from "../../src/lib/domain/studio/animation-project.js";
import {reverseAnimationCharge} from "../../src/lib/domain/studio/video-admin.js";

const scenes=Array.from({length:4},(_,i)=>({title:`Shot ${i+1}`,shotId:`s${i}`,index:i+1,description:"Pan",duration:4,start:i*4,ready:true}));
const part={html:'<p class="a">Caption</p><svg><text>Caption</text></svg>',css:"",tracks:[{target:".a",start:0,duration:3,from:{opacity:0},to:{opacity:1}}],score:[{sound:"tick",start:2,duration:.1,gain:.2}]};
const files=new Map([[MANIFEST,JSON.stringify({scenes})],...scenes.map(s=>[scenePath(s.index),JSON.stringify(part)])]);
const call=(name,args)=>({id:`tool-${name}`,function:{name,arguments:JSON.stringify(args)}});

describe("V05 / V08: non-destructive editing",()=>{
  it("rolls one cut and preserves unrelated timings, locking linked tracks",()=>{
    const rows=rollingCut(scenes,0,4.43,.05,4.45);
    expect(rows.map(s=>s.duration)).toEqual([4.45,3.55,4,4]);
    expect(arrangementConflict(scenes,rows,false)).toBeNull();
    expect(arrangementConflict(scenes,rows,true)).toBe("ANIMATION_WHOLE_TRACK");
    expect(arrangementConflict(scenes.map(s=>({...s,locked:s.index===2})),rows,false)).toBe("ANIMATION_EDIT_CONFLICT");
    expect(arrangementConflict(scenes.map(s=>({...s,voiceId:"audio",voiceDuration:3.7})),rows,false)).toBe("ANIMATION_VOICE_LONG");
    const output=JSON.parse(retimePart(JSON.stringify(part),4,2));
    expect(output.tracks[0].duration).toBe(1.5);
    expect(output.score[0].start).toBe(1);
    expect(output.html).toBe(part.html);
  });
  it("preserves group order and blocks completion if a requested shot was skipped",()=>{
    expect(moveSelection(scenes,["s2","s1"],0).map(s=>s.shotId)).toEqual(["s1","s2","s0","s3"]);
    const project={kind:"html",promptDuration:16,visualOnly:true,autoSound:true};
    const bad=applyToolCalls(project,{tool_calls:[call("write_scene",{...part,index:3})]},files,false,false,[1,2]);
    expect(bad.changes.size).toBe(0);
    const update=[call("write_scene",{...part,index:1,score:[]}),call("complete",{})];
    const partial=applyToolCalls(project,{tool_calls:update},files,false,false,[1,2]);
    expect(partial.status).not.toBe("completed");
    const done=applyToolCalls({...project,revised:[2]},{tool_calls:update},files,false,false,[1,2]);
    expect(done.status).toBe("completed");
    expect(JSON.parse(done.changes.get(scenePath(1))).score).toEqual(part.score);
  });
  it("edits one duplicate label as plain text without accepting stale original copy",()=>{
    const edit={slot:1,original:"Caption",text:"12 < 34 & 56"};
    const changed=editLabels(part,[edit],4);
    expect(sceneLabels(changed)).toEqual(["Caption",edit.text]);
    expect(changed.html).toContain("&lt;");
    expect(()=>editLabels(changed,[edit],4)).toThrow();
    expect(()=>editLabels(part,[edit,edit],4)).toThrow();
  });
});

describe("V06 / V07 / V10: one mix across destinations",()=>{
  it("keeps music steady through shot pauses, including when a trimmed loop starts in the gap",()=>{
    const shots=[{start:0,duration:6,index:1,voiceId:"a",voiceDuration:3.272,
      fx:[{asset:"chime",start:4,duration:.4,gain:.5,offset:0}]},
      {start:6,duration:7,index:2,voiceId:"b",voiceOffset:.12,voiceDuration:5.4}];
    const plan={musicAsset:"bed",volume:.5,bed:{...defaultBed,start:4,offset:1,region:{from:1,to:2}}};
    const tracks=mixPlan(plan,shots,[{sound:"pad",start:0,duration:4}],13);
    const music=tracks.find(t=>t.kind==="music"),score=tracks.find(t=>t.kind==="score");
    expect(tracks.filter(t=>t.kind==="music")).toHaveLength(1);
    expect(music.ducking).toEqual([[0,7.52]]);
    expect(score.ducking).toEqual([[0,11.52]]);
    expect(tracks.find(t=>t.kind==="effects").ducking).toEqual([]);
    for (const time of [4,5,5.99,6,6.12,6.5]) expect(mixGain(music,time)).toBeCloseTo(.19);
    const steady=mixPlan({...plan,bed:{...plan.bed,duck:false}},shots,[],13).find(t=>t.kind==="music");
    expect(steady.ducking).toEqual([]);
    expect(mixGain(steady,6.5)).toBe(.5);
  });
  it("lets music recover in a long pause with the same envelope in the embedded player and renderer",()=>{
    const shots=[{start:0,duration:4,voiceId:"first",voiceDuration:2},
      {start:4,duration:4,voiceId:"muted",voiceGain:0},{start:8,duration:4,voiceId:"last",voiceDuration:3}];
    const music=mixPlan({musicAsset:"bed",bed:defaultBed,volume:.5},shots,[],12).find(t=>t.kind==="music");
    expect(music.ducking).toEqual([[0,2],[8,11]]);
    expect(mixGain(music,2.25)).toBeCloseTo(.19);
    expect(mixGain(music,2.975)).toBeCloseTo(.345);
    expect(mixGain(music,4)).toBeCloseTo(.5);
    expect(mixGain(music,7.75)).toBeCloseTo(.345);
    const gainAt=Function(`${offlineGain};return gainAt`)();
    for (const time of [1.9,2.1,2.975,4,7.75,8,11.95]) {
      expect(gainAt(publicTrack(music),time)).toBeCloseTo(mixGain(music,time),6);
    }
    const filter=audioFilter({...publicTrack(music),length:12},0,12);
    expect(filter).toContain('cos(PI*');
    expect(filter).toContain('(3.65-t)/1.35');
  });
  it("keeps the measured take for a timing decision rather than truncating or billing a repeat",()=>{
    expect(speechFit({duration:6},7.2,60)).toEqual({conflict:true,tempo:1.2,extend:2});
    expect(speechFit({duration:6},7.2,60,true)).toEqual({tempo:1,extend:2});
    expect(speechFit({duration:6},8,MAX_FILM_SECONDS,true)).toEqual({conflict:true,tempo:null,extend:null});
    const scene={duration:6,voiceId:"take",voiceOffset:.25,voiceDuration:4.5,narration:"A line"};
    expect(shotCaptions(scene,1280)).toEqual([{start:.25,end:4.75,text:"A line"}]);
  });
  it("matches speech windows, offsets and music fades without publishing media selectors",()=>{
    const source={...scenes[1],voiceId:"private",voiceOffset:.5,voiceDuration:2,voiceTempo:1.2,
      fx:[{sample:"book-page-flip",start:1,duration:.7,offset:.2,gain:.5}]};
    const plan={bed:{...defaultBed,start:2,end:10,offset:.8,fadeIn:1,fadeOut:1},music:"cc0-calm-loop",volume:.5,scenes:[source]};
    const tracks=mixPlan(plan,plan.scenes,[],16);
    expect(mixProblem(plan,16)).toBeNull();
    expect(tracks.map(t=>t.kind)).toEqual(["voice","music","effects"]);
    expect(tracks[2].start).toBe(5);
    expect(tracks[1].ducking).toEqual([[2.5,4.5]]);
    expect(mixGain(tracks[1],2.5)).toBeCloseTo(.25);
    expect(mixGain(tracks[1],5)).toBeCloseTo(.19);
    expect(mixGain(tracks[1],9.5)).toBeCloseTo(.25);
    expect(JSON.stringify(tracks.map(publicTrack))).not.toContain("private");
    expect(audioFilter({...publicTrack(tracks[0]),length:2},0,16)).toContain("atempo=1.2");
    expect(audioFilter({...publicTrack(tracks[1]),length:8},1,16)).toContain("atrim=start=0.8:duration=8");
    expect(()=>audioFilter({...tracks[1],length:8,ducking:[[0,45]]},1,16)).toThrow();
    expect(mixProblem({...plan,bed:{...plan.bed,end:2}},16)).toBe("ANIMATION_MUSIC_RANGE");
  });
  it("rejects a partial render or missing audio even when FFmpeg exited cleanly",()=>{
    const project={width:1280,height:720,duration:16,tracks:[{kind:"voice",start:12,length:4}]};
    const frame={codec_type:"video",width:1280,height:720,duration:"16"};
    expect(()=>verifyOutput({streams:[frame]},project)).toThrow();
    expect(()=>verifyOutput({streams:[frame,{codec_type:"audio",duration:"7"}]},project)).toThrow();
    expect(()=>verifyOutput({streams:[frame,{codec_type:"audio",duration:"16"}]},project)).not.toThrow();
  });
  it.each([...accents,...musicBeds])("bundles the CC0 source of $id with its digest",asset=>{
    const folder=asset.src.split("/").slice(1,-1).join("/");
    const data=readFileSync(join("public",asset.src));
    expect(data.length).toBe(asset.bytes);
    const source=readFileSync(join("public",folder,"SOURCES.txt"),"utf8");
    expect(source).toContain(createHash("sha256").update(data).digest("hex").toUpperCase());
  });
});

it("V11: does not invent a refundable allocation for an old charge",async()=>{
  const tx={animationCharge:{findFirst:vi.fn().mockResolvedValue({creditsCharged:3,userId:"a",run:{userId:"a",status:"completed"},allocations:null})},creditTransaction:{create:vi.fn()}};
  await expect(reverseAnimationCharge(tx,"run","charge")).rejects.toMatchObject({code:"ANIMATION_REFUND_UNAVAILABLE"});
  expect(tx.creditTransaction.create).not.toHaveBeenCalled();
});

it("V11: reverses only the original debit and restores each source lot exactly once",async()=>{
  const claim={userId:"owner",creditsCharged:7,idempotencyKey:"run:2",run:{userId:"owner",status:"completed"},
    allocations:[{lotId:"first",amount:3},{lotId:"second",amount:4}]};
  const tx={
    $queryRaw:vi.fn(),user:{findUnique:vi.fn().mockResolvedValue({id:"owner",status:"active"}),update:vi.fn()},
    animationCharge:{findFirst:vi.fn().mockResolvedValue(claim),updateMany:vi.fn().mockResolvedValueOnce({count:1}).mockResolvedValue({count:0})},
    creditTransaction:{findFirst:vi.fn().mockResolvedValue(null),findUnique:vi.fn().mockResolvedValue({id:"debit",type:"consume",userId:"owner",channel:"credits",amount:-7}),create:vi.fn().mockResolvedValue({id:"credit"})},
    creditLot:{updateMany:vi.fn().mockResolvedValue({count:1})},
  };
  await reverseAnimationCharge(tx,"run","charge");
  await expect(reverseAnimationCharge(tx,"run","charge")).rejects.toMatchObject({code:"ANIMATION_REFUND_UNAVAILABLE"});
  expect(tx.user.update).toHaveBeenCalledTimes(1);
  expect(tx.creditLot.updateMany.mock.calls.map(([row])=>[row.where.id,row.data.remaining.increment])).toEqual([["first",3],["second",4]]);
  expect(tx.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(tx.creditTransaction.create.mock.calls[0][0].data).toMatchObject({sourceTransactionId:"debit",businessKey:"refund:animation:run:2",amount:7});
});

it("V08: a narration change cannot silently truncate a locked caption or overlap effects",()=>{
  const original=[{...scenes[0],subtitles:[{start:.2,end:3.8,text:"Locked"}],captionsLocked:true},...scenes.slice(1)];
  const rows=rollingCut(original,0,3,0);
  expect(arrangementConflict(original,rows,false)).toBe("ANIMATION_CAPTION_RANGE");
  const bad={fx:[{sample:"book-page-flip",start:0,offset:1.2,duration:.4}],duration:4};
  expect(mixProblem({scenes:[bad]},4)).toBe("ANIMATION_EFFECT_RANGE");
});


it("V05: spoken edit intents can only narrow a selection, never widen it",()=>{
  expect(editIntent("把第三镜改成三条并行时间线，别动声音",scenes)).toEqual({action:"visual",scope:[3]});
  expect(editIntent("把第三镜移到第一镜",scenes)).toEqual({action:"move",source:3,destination:1});
  expect(editIntent("给第二镜换音色",scenes)).toMatchObject({action:"voice",scope:[2]});
  expect(editIntent("把这一镜改成并行时间线",scenes)).toEqual({action:"invalid"});
  expect(editIntent("给第二镜换音色",scenes,["s0"])).toEqual({action:"invalid"});
  expect(editIntent("全片更换音色",scenes,["s1"])).toEqual({action:"invalid"});
  expect(editIntent("把第十一镜改成蓝色",scenes)).toEqual({action:"invalid"});
});

it('checks actual encoded frame count, codecs and the full padded audio bus',()=>{
  const project={width:1280,height:720,duration:5,tracks:[{kind:'music'}]};
  const video={codec_type:'video',codec_name:'h264',width:1280,height:720,duration:'5',avg_frame_rate:'24/1',nb_frames:'120'};
  const audio={codec_type:'audio',codec_name:'aac',duration:'5'};
  const inspect=(...streams)=>verifyOutput({streams},project,24);
  expect(()=>inspect(video,audio)).not.toThrow();
  expect(()=>inspect({...video,nb_frames:'119'},audio)).toThrow();
  expect(()=>inspect({...video,avg_frame_rate:'0/0'},audio)).toThrow();
  expect(()=>inspect(video,{...audio,duration:'3'})).toThrow();
  expect(()=>inspect(video,audio,audio)).toThrow();
});

it('preserves outer voice fades when a contiguous recording is split and rejoined',async()=>{
  const {mixPlan,mixProblem,mixGain,playbackTracks,publicTrack}=await import('../../src/lib/video/audio-plan.js');
  const {splitFinished}=await import('../../src/lib/video/film-splice.js');
  const {audioFilter}=await import('../../src/workers/animation-audio.mjs');
  const original={shotId:'a',title:'A',index:1,duration:4,start:0,voiceId:'v',voiceDuration:4,voiceFade:{fadeIn:.2,fadeOut:.4}};
  const clips=splitFinished(original,{html:'<p>Title</p>',css:'',tracks:[]},2,'b',1280).map(({scene},i)=>({...scene,start:i*2,index:i+1}));
  const split=mixPlan({},clips,[],4),joined=playbackTracks(split);
  expect(joined).toHaveLength(1);
  expect(joined[0]).toMatchObject({duration:4,fadeIn:.2,fadeOut:.4});
  expect(mixGain(joined[0],.1)).toBeCloseTo(.5);
  expect(mixGain(joined[0],3.8)).toBeCloseTo(.5);
  expect(audioFilter({...publicTrack(joined[0]),length:4},0,4)).toContain('afade=t=out:st=3.6:d=0.4');
  expect(playbackTracks([{...split[0],fadeOut:.1},split[1]])).toHaveLength(2);
  const whole={scenes:[],speechAsset:'v',speechDuration:1,speechFade:{fadeIn:.2,fadeOut:.4}};
  expect(mixProblem(whole,4)).toBe('ANIMATION_VOICE_FADE');
  const valid={...whole,speechDuration:2};
  expect(mixProblem(valid,4)).toBeNull();
  expect(mixPlan(valid,[],[],4)[0]).toMatchObject({kind:'speech',fadeIn:.2,fadeOut:.4});
});

it('merges retimed recordings and both transition controls by stable shot IDs or returns an explicit conflict',async()=>{
  const {composeRows}=await import('../../src/lib/video/shot-plan.js');
  const saved=[{shotId:'a',duration:4,transition:'cut'},{shotId:'b',duration:6,transition:'fade'}];
  const mixed=[{duration:5,transition:'slide'},saved[1]];
  const rows=[{...saved[1],transition:'cut'},saved[0],{...saved[0],shotId:'copy',source:'a'}];
  expect(composeRows(saved,mixed,rows).rows).toEqual([rows[0],{...saved[0],duration:5,transition:'slide'},{...rows[2],duration:5,transition:'slide'}]);
  expect(composeRows(saved,mixed,[{...saved[0],transition:'fade'}]).error).toBe('ANIMATION_TRANSITION_CONFLICT');
  expect(composeRows(saved,mixed,[{...saved[0],duration:3}]).error).toBe('ANIMATION_EDIT_CONFLICT');
  expect(composeRows(saved,mixed,[{...saved[0],shotId:'unknown'}]).error).toBe('ANIMATION_EDIT_CONFLICT');
});
