import {describe,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {resolveAudition,auditionIdentity,auditionMatches,applyAuditions,lockAuditionAssets,recordReuse} from '../../src/lib/domain/studio/audition-reuse.js';
import {DEFAULT_VOICE_SAMPLE} from '../../src/lib/video/speech-selection.js';
import {reuseTempo,auditionPlan} from '../../src/lib/video/audition-plan.js';
import {speechProgress,speechWarnings} from '../../src/lib/video/clip-sources.js';
import {plannedScoreBytes,scoreBytes} from '../../src/lib/video/animation-score.js';
import {DOUBAO_TTS,doubaoPreset} from '../../src/lib/studio/doubao-speech.js';
import {speechFingerprint,speechPublished,studioVoiceRevision} from '../../src/lib/domain/studio/speech-proof.js';
import {speechPreview} from '../../src/lib/domain/studio/speech-preview.js';
import {POST} from '../../src/app/api/admin/providers/speech/route.js';

const mock=vi.hoisted(()=>({
  db:{modelProvider:{findUnique:vi.fn(),findFirst:vi.fn(),updateMany:vi.fn()},studioToolConfig:{findUnique:vi.fn()},$queryRaw:vi.fn()},
  synthesize:vi.fn(),objects:new Map(),
}));
vi.mock('@/lib/prisma',()=>({prisma:mock.db}));
vi.mock('@/lib/admin-auth',()=>({requireAdmin:async()=>({user:{id:'root'}})}));
vi.mock('@/lib/crypto',()=>({decryptSecret:()=>''}));
vi.mock('@/lib/domain/identity/rate-limit',()=>({rateLimit:vi.fn()}));
vi.mock('@/lib/domain/identity/admin-operation',()=>({auditedOperation:async(_id,_key,_action,_input,mutate)=>mutate(mock.db)}));
vi.mock('@/lib/domain/studio/speech-capacity',()=>({eligibleSpeech:()=>true,withSpeechSlot:(_cfg,_text,task)=>task(),supplierCost:()=>null}));
vi.mock('@/lib/domain/studio/voice',()=>({synthesizeSpeech:mock.synthesize}));
vi.mock('@/lib/domain/studio/media-inspect',()=>({inspectMediaBytes:async()=>({type:'audio',contentType:'audio/mpeg',duration:9})}));
vi.mock('@/lib/infra/storage/s3',()=>({objectStorage:()=>({
  put:async(key,bytes)=>mock.objects.set(key,bytes),
  stream:async key=>new Response(mock.objects.get(key)).body,
})}));

const voice={mode:'library',id:'speaker',speed:1,provider:'primary',quote:'revision',cost:8};
const words='An entire sentence.';
function fixture() {
  const {id,digest}=auditionIdentity('owner',voice,words);
  const raw=Buffer.from('mock mp3');
  const asset={id,objectKey:`owner/animation/${digest}-saved.mp3`,bytes:raw.length,checksum:createHash('sha256').update(raw).digest('hex')};
  const receipt={id,digest,voice:'speaker',provider:'primary',audioMs:3300,credits:8,status:'succeeded'};
  const db={creditTransaction:{findMany:vi.fn(async()=>[{businessKey:`animation:sample:${id}`,amount:-8,type:'consume'}])},speechAudition:{findMany:vi.fn(async({where})=>where.userId==='owner' && where.status===receipt.status && where.id.in.includes(id)?[receipt]:[])},asset:{findMany:vi.fn(async()=>[asset])}};
  const store={stream:vi.fn(async()=>new Response(raw).body)};
  const shots=[{shotId:'a',index:1,narration:words,duration:3},{shotId:'b',index:2,narration:'Another line.',duration:4}];
  return {db,store,receipt,asset,shots,selected:{id,audioMs:3300,shotId:'a',tempo:1.1}};
}

describe('V06/V12 • reuse settled whole-shot audio',()=>{
  it('keys the welcome demo by its spoken copy without reusing an old locale demo or a script take',async()=>{
    const db={speechAudition:{findMany:async()=>[]},asset:{findMany:async()=>[]}};
    const speaker={...voice,speed:1.1};
    const demo=await resolveAudition(db,'owner',speaker);
    expect(DEFAULT_VOICE_SAMPLE).toBe('欢迎使用来塔绘梦，让我们开始制作视频吧');
    expect(demo.id).not.toBe(auditionIdentity('owner',speaker,{demo:'您好，欢迎使用来塔绘梦'}).id);
    expect(demo).toEqual(auditionIdentity('owner',speaker,{demo:DEFAULT_VOICE_SAMPLE}));
    for (const legacy of [true,false]) expect(demo.id).not.toBe(auditionIdentity('owner',speaker,legacy).id);
    const script=await resolveAudition(db,'owner',speaker,DEFAULT_VOICE_SAMPLE);
    expect(script).toEqual(auditionIdentity('owner',speaker,DEFAULT_VOICE_SAMPLE));
    expect(demo.id).not.toBe(script.id);
  });
  it('does not offer a partial read, a changed speaker, an unsettled sample, or a different account',async()=>{
    const {db,shots,selected,receipt}=fixture();
    const matches=await auditionMatches(db,'owner',voice,shots);
    expect(matches).toEqual([{shotId:'a',id:selected.id,audioMs:3300}]);
    expect(JSON.stringify(matches)).not.toMatch(/digest|objectKey|mock|sentence|primary/);
    expect(await auditionMatches(db,'other',voice,shots)).toEqual([]);
    for (const patch of [{quote:'changed'},{id:'other'},{speed:1.1},{provider:'other'}]) {
      expect(await auditionMatches(db,'owner',{...voice,...patch},shots)).toEqual([]);
    }
    expect(await auditionMatches(db,'owner',voice,[{...shots[0],narration:words+' More.'}])).toEqual([]);
    receipt.status='held';expect(await auditionMatches(db,'owner',voice,shots)).toEqual([]);
  });
  it('uses the original receipt at implicit normal speed while preserving all billing terms',async()=>{
    const {db,shots,selected}=fixture();
    const plain={...voice};delete plain.speed;
    expect((await auditionMatches(db,'owner',plain,shots))[0].id).toBe(selected.id);
    expect((await resolveAudition(db,'owner',plain,words)).id).toBe(selected.id);
    const fresh={speechAudition:{findMany:async()=>[]},asset:{findMany:async()=>[]}};
    expect(await resolveAudition(fresh,'owner',voice,words)).toEqual(await resolveAudition(fresh,'owner',plain,words));
    expect(await auditionMatches(db,'owner',{...plain,cost:7},shots)).toEqual([]);
  });
  it('copies bounded normalized timing only and discards stale or malformed marks',async()=>{
    const {db,shots,selected,receipt,store}=fixture();
    receipt.timing={kind:'sentence',marks:[[3,.4],[words.length,1]],extra:'private'};
    await applyAuditions(db,store,'owner',voice,shots,[selected]);
    expect(shots[0].voiceTiming).toEqual({kind:'sentence',marks:receipt.timing.marks});
    receipt.timing={kind:'sentence',marks:[[3,1.1],[words.length,1]]};
    await applyAuditions(db,store,'owner',voice,shots,[selected]);
    expect(shots[0].voiceTiming).toBeUndefined();
  });
  it('never infers payment from a successful status or adds a debit to a free sample',async()=>{
    const {db,receipt,shots}=fixture();
    db.creditTransaction.findMany.mockResolvedValue([]);
    expect(await auditionMatches(db,'owner',voice,shots)).toEqual([]);
    receipt.credits=0;
    expect(await auditionMatches(db,'owner',voice,shots)).toHaveLength(1);
  });
  it('charges only the remaining scope and does not ask the author to listen to a reused take',async()=>{
    const {db,store,shots}=fixture();
    const matches=await auditionMatches(db,'owner',voice,shots);
    expect(auditionPlan(voice,shots,matches,[]).amount).toBe(16);
    const {reused,remaining,amount}=auditionPlan(voice,shots,matches,['a']);
    expect(amount).toBe(8);expect(remaining).toEqual([shots[1]]);
    const rows=await applyAuditions(db,store,'owner',voice,shots,reused);
    expect(shots[0].voiceDuration).toBeCloseTo(3);
    expect(shots[1].voiceId).toBeUndefined();
    const usage={nativeVoice:true,sound:{voice},reusedShots:[1]};
    expect(speechProgress({scenes:shots},usage)).toMatchObject({requested:1,ready:0});
    // A take the author already chose at the audition is not a suspect recording.
    expect(speechWarnings({scenes:shots},usage)).toEqual([]);
    const tx={videoOperation:{createMany:vi.fn()},$queryRaw:vi.fn(),asset:{count:vi.fn(async()=>1)}};
    await lockAuditionAssets(tx,'owner',rows);await recordReuse(tx,'run',rows,[1],voice);
    expect(tx.videoOperation.createMany.mock.calls[0][0].data[0]).toMatchObject({stage:'reuse',shot:1,credits:0,voice:'speaker',auditionId:rows[0].assetId});
    tx.asset.count.mockResolvedValueOnce(0);
    await expect(lockAuditionAssets(tx,'owner',rows)).rejects.toMatchObject({code:'ANIMATION_SAMPLE_CHANGED'});
  });
  it('refuses a stale time, duplicate choice or damaged object without a paid fallback',async()=>{
    const {db,store,shots,selected,asset}=fixture();
    expect(reuseTempo(3750,3)).toBe(1.25);expect(reuseTempo(3751,3)).toBeNull();
    for (const choices of [[selected,selected],[{...selected,shotId:'removed'}],[{...selected,audioMs:2000}],[{...selected,tempo:1}]]) {
      await expect(applyAuditions(db,store,'owner',voice,shots,choices)).rejects.toMatchObject({code:'ANIMATION_SAMPLE_CHANGED'});
    }
    asset.checksum='bad';
    await expect(applyAuditions(db,store,'owner',voice,shots,[selected])).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
    expect(shots[0].voiceId).toBeUndefined();
  });
  it('reserves two independent masters only when both are enabled',()=>{
    expect(plannedScoreBytes({music:'original',effects:true},120)).toBe(scoreBytes(120,true)+scoreBytes(120));
    expect(plannedScoreBytes({music:'library',effects:true},60)).toBe(scoreBytes(60));
    expect(plannedScoreBytes({music:'off',effects:false},60)).toBe(0);
  });
});

function publishedVoice() {
  const options=doubaoPreset('volc3');
  const cfg={studioCapability:'voice',studioDefault:true,...DOUBAO_TTS.volc3,voiceOptions:options,apiKeyEnc:'mock'};
  cfg.speechProofs=options.voices.filter(v=>!v.hidden).map(({id},i)=>({
    id:`dec909a5-3016-424c-9a03-dcf0ec538bf${i}`,approved:true,voice:id,bytes:8,
    fingerprint:speechFingerprint('openai',cfg,id),
  }));
  const [old,other]=cfg.speechProofs;
  const row={id:'id',kind:'openai',name:'test',creditCost:1,isActive:true,updatedAt:new Date(),config:JSON.stringify(cfg)};
  mock.objects.clear();
  mock.objects.set(`speech-samples/${old.id}.mp3`,Buffer.from('old clip'));
  mock.synthesize.mockReset().mockResolvedValue(Buffer.from('new clip'));
  mock.db.modelProvider.findUnique.mockImplementation(async()=>({...row}));
  mock.db.modelProvider.findFirst.mockImplementation(async()=>({...row}));
  mock.db.modelProvider.updateMany.mockImplementation(async({where,data})=>{
    if (where.config!==row.config || where.isActive!==true || where.updatedAt!==row.updatedAt) return {count:0};
    Object.assign(row,{updatedAt:new Date(0)},data);
    return {count:1};
  });
  const post=fields=>POST(new Request('https://example.test/api/admin/providers/speech',{method:'POST',
    headers:{'content-type':'application/json','idempotency-key':'1234567890abcdef'},
    body:JSON.stringify({id:row.id,voice:old.voice,revision:row.updatedAt.toISOString(),reason:'update sample',...fields})}));
  const preview=(id,admin=false)=>speechPreview(new Request('https://example.test/?provider=test&sample='+id),admin);
  return {row,old,other,post,preview,config:()=>JSON.parse(row.config)};
}

describe('approved free voice clips',()=>{
  it('stages the new copy privately and swaps only the reviewed voice without expiring quotes',async()=>{
    const {row,old,other,post,preview,config}=publishedVoice();
    const revision=studioVoiceRevision(row,config());
    expect((await post({replace:old.id})).status).toBe(200);
    const draft=config().speechProofs.find(p=>!p.approved);
    expect(draft).toMatchObject({voice:old.voice,sampleText:DEFAULT_VOICE_SAMPLE,characters:Array.from(DEFAULT_VOICE_SAMPLE).length});
    expect(mock.synthesize.mock.calls[0][1].text).toBe(DEFAULT_VOICE_SAMPLE);
    expect(speechPublished(row.kind,config())).toBe(true);
    expect(await (await preview(old.id)).text()).toBe('old clip');
    expect(await (await preview(draft.id,true)).text()).toBe('new clip');
    await expect(preview(draft.id)).rejects.toMatchObject({status:404});
    expect((await post({sample:draft.id})).status).toBe(200);
    expect(await (await preview(draft.id)).text()).toBe('new clip');
    await expect(preview(old.id)).rejects.toMatchObject({status:404});
    expect(config().speechProofs).toEqual([other,{...draft,approved:true}]);
    expect(studioVoiceRevision(row,config())).toBe(revision);
    expect((await post({replace:draft.id})).status).toBe(409);
    expect(mock.synthesize).toHaveBeenCalledTimes(1);
  });
  it('rejects stale paid actions, incorrect approvals and corrupted drafts while retaining the original',async()=>{
    const {old,other,post,preview,config}=publishedVoice();
    expect((await post({})).status).toBe(409);
    expect((await post({replace:other.id})).status).toBe(409);
    expect((await post({replace:old.id})).status).toBe(200);
    expect((await post({replace:old.id})).status).toBe(409);
    expect((await post({sample:old.id})).status).toBe(409);
    const draft=config().speechProofs.find(p=>!p.approved);
    mock.objects.set(`speech-samples/${draft.id}.mp3`,Buffer.from('bad clip'));
    expect((await post({sample:draft.id})).status).toBe(404);
    expect(await (await preview(old.id)).text()).toBe('old clip');
    expect(mock.synthesize).toHaveBeenCalledTimes(1);
  });
});
