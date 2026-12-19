// CI only: post-migration Postgres and private loopback fixture bucket. The
// bytes below model an already inspected receipt, not a speech quality test.
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createHash,randomUUID} from 'node:crypto';
import {domainFixture} from '../support/domain-fixture.mjs';
import {auditionIdentity,resolveAudition} from '../../src/lib/domain/studio/audition-reuse.js';
import {animationEvidence,animationStatement,controlAnimation,copyAnimationProject,matchingAuditions,narrateAnimation,redeemAudition,renameAnimation} from '../../src/lib/domain/studio/animation-agent.js';
import {enqueueExport,cancelExport,exportHistory,queueHeartbeat} from '../../src/lib/domain/studio/animation-exports.js';
import {filmDraft} from '../../src/lib/domain/studio/animation-drafts.js';
import {MANIFEST,scenePath} from '../../src/lib/domain/studio/animation-project.js';
import {filmTemplates} from '../../src/lib/video/film-templates.js';
import {filmSpec,editorPlan} from '../../src/lib/video/film-spec.js';
import {compileFilm} from '../../src/lib/video/film-art.js';

// The domain module normally uses the application singleton. Bind it to the
// fixture instead: no access to DATABASE_URL, an external bucket or provider.
const test=vi.hoisted(()=>({fixture:null}));
vi.mock('../../src/lib/prisma.js',()=>({prisma:new Proxy({}, {get(_,key){
  const db=test.fixture.db,member=db[key];
  return typeof member==='function'?member.bind(db):member;
}})}));
vi.mock('../../src/lib/infra/storage/s3.js',()=>({objectStorage:()=>({
  stream:async key=>new Response(await test.fixture.store.get(key)).body,
})}));
vi.mock('../../src/lib/domain/studio/animation-sound.js',()=>({
  speak:vi.fn(()=>{throw new Error('Unexpected synthesis');}),
  validateSound:vi.fn(()=>{throw new Error('Unexpected new speech request');}),
  nativeRoster:()=>[],animationVoiceLibrary:async()=>[],preflightSpeech:vi.fn(),
}));
const users=[];
beforeAll(async()=>{test.fixture=await domainFixture();});
afterAll(async()=>{
  if (!test.fixture) return;
  const {db}=test.fixture;
  await db.animationSession.deleteMany({where:{userId:{in:users}}});
  await db.speechAudition.deleteMany({where:{userId:{in:users}}});
  await test.fixture.cleanup();
});
async function owner() {const user=await test.fixture.user(20);users.push(user.id);return user.id;}
const speaker={mode:'library',id:'fixture',speed:1,provider:'studio-test',quote:'revision',cost:8};
async function sample(userId,text) {
  const {id,digest}=auditionIdentity(userId,speaker,text);
  const objectKey=`${userId}/animation/${digest}-${randomUUID()}.mp3`,data=Buffer.from(`test receipt ${id}`);
  await test.fixture.store.put(objectKey,data,'audio/mpeg');
  await test.fixture.db.speechAudition.create({data:{id,digest,userId,status:'held',provider:speaker.provider,voice:speaker.id,
    credits:8,audioMs:2200,timing:{kind:'sentence',marks:[[Array.from(text).length,1]]},
    receipt:{objectKey,bytes:data.length,checksum:createHash('sha256').update(data).digest('hex')}}});
  return {id,objectKey};
}
async function film(userId) {
  const recipe=filmTemplates.find(t=>t.id==='citrus');
  const {plan,parts,duration}=compileFilm(recipe,true);
  plan.scenes.forEach((s,i)=>{s.shotId=`s${i}`;});
  const session=await test.fixture.db.animationSession.create({data:{userId,kind:'html',name:'CI film',promptRatio:recipe.ratio,
    promptDuration:duration,currentVersion:1,runs:{create:{userId,version:1,status:'completed',completedAt:new Date(),
      tokenUsage:{duration,ratio:recipe.ratio},files:{create:[{path:MANIFEST,content:JSON.stringify(filmSpec(plan)),mimeType:'application/json'},
        ...parts.map((part,i)=>({path:scenePath(i+1),content:JSON.stringify(part),mimeType:'application/json'}))]}}}},include:{runs:true}});
  return {plan,cursor:address(session.runs[0])};
}
function address(run) {return {runId:run.id,sessionId:run.sessionId,steps:run.eventSequence,revision:run.updatedAt.getTime()};}

it('project picker: rename and copy the selected revision once, without sharing or billing state',async()=>{
  const {db}=test.fixture,userId=await owner(),other=await owner();
  const {cursor}=await film(userId);
  const original=await db.animationSession.findUniqueOrThrow({where:{id:cursor.sessionId}});
  const source=await db.animationRun.update({where:{id:cursor.runId},data:{tokenUsage:{credits:8,favorite:true,background:true,
    shareHash:'private',shareUntil:Date.now()+60000,terms:'old',channel:'original',autoSound:true}}});
  const rename={sessionId:original.id,name:'Edited title',revision:original.updatedAt.getTime()};
  await expect(renameAnimation(other,rename)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  const renamed=await renameAnimation(userId,rename);
  const input={...address(source),name:'Independent copy',zh:false,sessionRevision:renamed.revision},key=randomUUID();
  await expect(copyAnimationProject(other,input,key)).rejects.toMatchObject({code:'ANIMATION_SESSION_NOT_FOUND'});
  await expect(copyAnimationProject(userId,{...input,sessionRevision:renamed.revision-1},key)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  await expect(copyAnimationProject(userId,{...input,revision:input.revision-1},key)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  const copy=await copyAnimationProject(userId,input,key);
  expect(await copyAnimationProject(userId,input,key)).toEqual(copy);
  await expect(copyAnimationProject(userId,{...input,name:'Different'},key)).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'});
  const saved=await db.animationSession.findUniqueOrThrow({where:{id:copy.sessionId},include:{runs:true}});
  expect(saved).toMatchObject({userId,name:input.name,kind:'html',currentVersion:1,promptDuration:original.promptDuration,promptRatio:original.promptRatio});
  expect(saved.runs).toHaveLength(1);
  const [run]=saved.runs;
  expect(run).toMatchObject({status:'completed',version:1,tokenUsage:{credits:0,terms:null,channel:null,background:false,favorite:false,autoSound:true}});
  expect(run.tokenUsage.shareHash).toBeUndefined();
  expect(run.tokenUsage.shareUntil).toBeUndefined();
  const files=runId=>db.animationFile.findMany({where:{runId},select:{path:true,content:true},orderBy:{path:'asc'}});
  expect(await files(run.id)).toEqual(await files(source.id));
  expect(await db.animationSession.findUniqueOrThrow({where:{id:original.id}})).toMatchObject({name:rename.name,currentVersion:1});
  expect(await db.animationCharge.count({where:{runId:run.id}})).toBe(0);
  expect((await db.user.findUniqueOrThrow({where:{id:userId}})).credits).toBe(20);
});

it('V06/V11/V12: racing redemptions settle once; reuse links the original debit without resynthesis or a new charge',async()=>{
  const {db}=test.fixture,userId=await owner(),other=await owner();
  const {plan,cursor}=await film(userId),text=plan.scenes[0].narration;
  const {id}=await sample(userId,text);
  const voice={...speaker};delete voice.speed;
  expect((await resolveAudition(db,userId,voice,text)).id).toBe(id);
  await expect(redeemAudition(other,id,8)).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'});
  await expect(redeemAudition(userId,id,9)).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'});
  expect(await matchingAuditions(userId,{...cursor,voice})).toEqual([]);
  // Both tabs have explicitly accepted exactly the original price.
  const results=await Promise.all([redeemAudition(userId,id,8),redeemAudition(userId,id,8)]);
  expect(results).toEqual([{id,credits:8},{id,credits:8}]);
  expect(await db.creditTransaction.count({where:{userId,businessKey:`animation:sample:${id}`,amount:-8}})).toBe(1);
  expect((await db.user.findUnique({where:{id:userId}})).credits).toBe(12);
  expect((await db.creditLot.aggregate({where:{userId},_sum:{remaining:true,reserved:true}}))._sum).toEqual({remaining:12,reserved:0});
  await expect(matchingAuditions(other,{...cursor,voice})).rejects.toMatchObject({code:'ANIMATION_SESSION_NOT_FOUND'});
  const matches=await matchingAuditions(userId,{...cursor,voice});
  expect(matches).toEqual([{id,shotId:'s0',audioMs:2200}]);
  const input={...cursor,voice,amount:0,targets:['s0'],reuse:[{...matches[0],tempo:1}]};
  await narrateAnimation(userId,input);
  await expect(narrateAnimation(userId,input)).rejects.toMatchObject({code:'ANIMATION_RUN_BUSY'});
  const find=()=>db.animationRun.findFirstOrThrow({where:{sessionId:cursor.sessionId,version:2}});
  const candidate=await find();
  expect(candidate.status).toBe('candidate');
  expect(await db.videoOperation.findMany({where:{runId:candidate.id}})).toMatchObject([{stage:'reuse',credits:0,step:null,auditionId:id,shot:1}]);
  expect(await db.assetReference.count({where:{assetId:id,entityId:candidate.id}})).toBe(1);
  expect(await db.animationCharge.count({where:{runId:candidate.id}})).toBe(0);
  const take=await db.animationFile.findFirstOrThrow({where:{runId:candidate.id,path:MANIFEST}});
  expect(editorPlan(JSON.parse(take.content)).scenes[0]).toMatchObject({voiceId:id,voiceTiming:{kind:'sentence'},voiceReview:{reason:'audition'}});
  await expect(controlAnimation(userId,{...address(candidate),apply:true},'candidate')).rejects.toMatchObject({code:'ANIMATION_LISTEN_REQUIRED'});
  await controlAnimation(userId,{...address(candidate),confirmed:true,shotId:'s0'},'heard');
  await controlAnimation(userId,{...address(await find()),apply:true},'candidate');
  const receipt=await animationEvidence(userId,cursor.sessionId,2);
  expect(receipt).toMatchObject({status:'completed',reviewPending:0,ledgerNet:0,reconciled:true,operations:[{stage:'reuse',originalSettled:true}]});
  expect(JSON.stringify(receipt)).not.toContain(id);
  expect(await animationStatement(userId,cursor.sessionId,2)).toMatchObject({versionCredits:0,projectCredits:0,reusedShots:[1]});
  expect((await db.user.findUnique({where:{id:userId}})).credits).toBe(12);
});

it('V08/V12: edited objects cannot be redeemed, cross-owner drafts and stale cursors cannot pin media',async()=>{
  const {db,store}=test.fixture,userId=await owner(),other=await owner();
  const {plan,cursor}=await film(userId);
  const {id,objectKey}=await sample(userId,plan.scenes[0].narration);
  const bytes=await store.get(objectKey);bytes[0]^=1;await store.put(objectKey,bytes,'audio/mpeg');
  await expect(redeemAudition(userId,id,8)).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
  expect(await db.creditTransaction.count({where:{userId,type:'consume'}})).toBe(0);
  const base={...cursor,cursor:null,payload:{script:false,index:0,rows:null,mix:{scenes:plan.scenes}}};
  const foreign=await db.asset.findFirstOrThrow({where:{userId:other}});
  await expect(filmDraft(userId,{...base,payload:{...base.payload,mix:{scenes:[{imageId:foreign.id}]}}})).rejects.toMatchObject({code:'INVALID_SOURCE'});
  const saved=await filmDraft(userId,base);
  await expect(filmDraft(userId,base)).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  await filmDraft(userId,{...base,cursor:saved.cursor,payload:null});
  await expect(filmDraft(userId,{...base,cursor:saved.cursor})).rejects.toMatchObject({code:'ANIMATION_EDIT_CONFLICT'});
  expect((await filmDraft(userId,cursor)).payload).toBeNull();
});

it('V10/V12: the same version has only one active export; no foreign cancellation, late replay or unreviewed delivery',async()=>{
  const {db}=test.fixture,userId=await owner(),other=await owner();
  const {cursor,plan}=await film(userId),key=randomUUID(),second=randomUUID();
  // Only the isolated test database receives this heartbeat. No render worker
  // or browser is started, and no rendering request is issued by this test.
  vi.stubEnv('ANIMATION_RENDER_URL','http://127.0.0.1:1');
  vi.stubEnv('ANIMATION_RENDER_KEY','test'.repeat(10));
  const heartbeat=await db.serviceHeartbeat.createMany({data:[{id:queueHeartbeat,details:{mix:3,review:2}}],skipDuplicates:true});
  try {
    const [a,b]=await Promise.all([enqueueExport(userId,{...cursor,price:1},key),enqueueExport(userId,{...cursor,price:1},second)]);
    expect(a.id).toBe(b.id);
    expect(a).toMatchObject({status:'queued',version:1,sessionId:cursor.sessionId});
    expect(await exportHistory(other,cursor.sessionId)).toEqual([]);
    await expect(cancelExport(other,a.id)).rejects.toMatchObject({code:'ANIMATION_RUN_BUSY'});
    expect(await exportHistory(userId,cursor.sessionId)).toHaveLength(1);
    await cancelExport(userId,a.id);
    // Reuse the key of the actual winner, not the key of the coalesced tab.
    const expected=createHash('sha256').update(JSON.stringify(['video-mp4',userId,key])).digest('hex').slice(0,32);
    expect((await enqueueExport(userId,{...cursor,price:1},expected===a.id?key:second)).status).toBe('cancelled');
    const next=await db.animationRun.create({data:{sessionId:cursor.sessionId,userId,version:2,status:'completed',tokenUsage:{},
      files:{create:{path:MANIFEST,mimeType:'application/json',content:JSON.stringify(filmSpec({...plan,speechAsset:'unreviewed',speechReview:true,speechDuration:2}))}}}});
    await db.animationSession.update({where:{id:cursor.sessionId},data:{currentVersion:2}});
    await expect(enqueueExport(userId,address(next),randomUUID())).rejects.toMatchObject({code:'ANIMATION_LISTEN_REQUIRED'});
    expect(await exportHistory(userId,cursor.sessionId)).toMatchObject([{id:a.id,status:'cancelled',version:1}]);
  } finally {
    vi.unstubAllEnvs();
    if (heartbeat.count) await db.serviceHeartbeat.deleteMany({where:{id:queueHeartbeat}});
  }
});
