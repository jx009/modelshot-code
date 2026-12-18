import {describe,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {resolveAudition,auditionIdentity,auditionMatches,applyAuditions,lockAuditionAssets,recordReuse} from '../../src/lib/domain/studio/audition-reuse.js';
import {DEFAULT_VOICE_SAMPLE} from '../../src/lib/video/speech-selection.js';
import {reuseTempo,auditionPlan} from '../../src/lib/video/audition-plan.js';
import {speechProgress,speechWarnings} from '../../src/lib/video/clip-sources.js';
import {plannedScoreBytes,scoreBytes} from '../../src/lib/video/animation-score.js';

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
    expect(DEFAULT_VOICE_SAMPLE).toBe('您好，欢迎使用来塔绘梦');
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
  it('charges only the remaining scope and forces review before delivery',async()=>{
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
    expect(speechWarnings({scenes:shots},usage)[0]).toMatchObject({audition:true,index:1});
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
