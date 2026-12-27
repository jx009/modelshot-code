import {it,expect,vi} from 'vitest';
import {eligibleSpeech,compatibleBackup,quotaDecision,withSpeechSlot} from '../../src/lib/domain/studio/speech-capacity.js';
import {speechCredits,speechTotal,chooseSpeech} from '../../src/lib/video/speech-selection.js';

const options={identity:'producer-speaker-pool-02',version:'3',language:'zh-CN',protocol:'volc3',region:'local',dataScope:'private studio',voices:[{id:'voice-a'}]};
const primary={name:'primary',model:'doubao-seed-tts-3.0',creditCost:5,voiceOptions:options};
const backup={...primary,name:'standby'};
it("allows three simultaneous calls by default without overwriting channel limits",()=>{
  expect(quotaDecision({},null,2,1)).toBeNull();
  expect(quotaDecision({},null,3,1)).toBe("SPEECH_BUSY");
  expect(quotaDecision({concurrency:2},null,2,1)).toBe("SPEECH_BUSY");
  expect(quotaDecision({concurrency:4},null,3,1)).toBeNull();
});

it('routes a consistent audience and never silently widens a restricted voice',()=>{
  expect(eligibleSpeech('v',{rollout:0},'a')).toBe(false);
  expect(eligibleSpeech('v',{rollout:90},undefined)).toBe(false);
  expect(eligibleSpeech('v',{rollout:42},'a')).toBe(eligibleSpeech('v',{rollout:42},'a'));
  expect(eligibleSpeech('v',{rollout:100},'a')).toBe(true);
});
it('requires the same speaker, rate and data scope on an approved standby',()=>{
  expect(compatibleBackup(primary,backup,'voice-a')).toBe(true);
  expect(compatibleBackup(primary,backup,'voice-b')).toBe(false);
  expect(compatibleBackup(primary,{...backup,creditCost:6},'voice-a')).toBe(false);
  for (const change of [{meter:{unit:'seconds',rate:1}},{protocol:'google'},{identity:''},{region:'other'},{version:'4'},{dataScope:'different'}]) {
    expect(compatibleBackup(primary,{...backup,voiceOptions:{...options,...change}},'voice-a')).toBe(false);
  }
});
it('binds usage-based prices to the displayed maximum and counts code points',()=>{
  const characters={...options,cost:5,meter:{unit:'characters',rate:50}};
  expect(speechCredits(characters,'春🌿')).toBe(1);
  expect(speechCredits(characters,'春'.repeat(100))).toBe(5);
  expect(speechTotal(characters,[{narration:'声'},{narration:'两句话'},{narration:''}])).toBe(3);
  const timed={...characters,meter:{unit:'seconds',rate:4}};
  expect(speechCredits(timed,'Hello')).toBe(5);
  expect(speechCredits(timed,'Hello',2.5)).toBe(1);
  expect(speechCredits(timed,'Hello',2.501)).toBe(2);
  expect(speechCredits(timed,'Hello',23)).toBe(5);
  expect(chooseSpeech({mode:'auto'},[{...timed,managed:true,provider:'test',defaultVoice:'voice-a'}],'讲解')).toMatchObject({meter:timed.meter,cost:5});
});
it('checks limits before dispatch and releases the slot on a failed call without resetting daily usage',async()=>{
  const limits={concurrency:1,dailyCharacters:100,dailyRequests:3};
  expect(quotaDecision(limits,{requests:2,characters:90},0,10)).toBeNull();
  expect(quotaDecision(limits,{requests:2,characters:90},1,5)).toBe('SPEECH_BUSY');
  expect(quotaDecision(limits,{requests:2,characters:90},0,11)).toBe('SPEECH_QUOTA');
  expect(quotaDecision(limits,{requests:3,characters:0},0,1)).toBe('SPEECH_QUOTA');
  const db={$transaction:fn=>fn(db),$queryRaw:vi.fn(),speechLease:{count:vi.fn().mockResolvedValueOnce(1).mockResolvedValue(0),create:vi.fn().mockResolvedValue({id:'slot'}),deleteMany:vi.fn().mockResolvedValue({})},speechCapacity:{findUnique:vi.fn(),upsert:vi.fn()}};
  const call=vi.fn().mockRejectedValue(new Error('uncertain'));
  const provider={name:'service',voiceOptions:limits};
  await expect(withSpeechSlot(provider,'abc',call,db)).rejects.toMatchObject({code:'SPEECH_BUSY'});
  expect(call).not.toHaveBeenCalled();
  await expect(withSpeechSlot(provider,'abc',call,db)).rejects.toThrow('uncertain');
  expect(db.speechCapacity.upsert).toHaveBeenCalledTimes(1);
  expect(db.speechLease.deleteMany).toHaveBeenLastCalledWith({where:{id:'slot',provider:'service'}});
  expect(call).toHaveBeenCalledTimes(1);
});
