import {describe,expect,it,vi} from 'vitest';
import {compareSpeech,reviewSpeech} from '../../src/lib/domain/studio/speech-review.js';
import {speechWarnings} from '../../src/lib/video/clip-sources.js';
import {auditionLines,wordAligned} from '../../src/lib/video/speech-timing.js';

describe('V07 / V10 • independent speech review',()=>{
  it('keeps only timing and match information, never a second script',()=>{
    const review=compareSpeech('北宋，辽。',3,[['北宋',0,1],['辽。',1.1,2.8]]);
    expect(review.status).toBe('matched');expect(JSON.stringify(review)).not.toContain('北宋');
    const chunks=wordAligned([{text:'北宋，',until:.6},{text:'辽。',until:1}],review);
    expect(chunks[0].until).toBeCloseTo(1/3);
    expect(compareSpeech('One day in spring.',2,[['One day',.3,1.8]])).toMatchObject({status:'review',tail:true});
    expect(compareSpeech('missing',3,[]).status).toBe('review');
    expect(compareSpeech('bad marks',1,[['bad',.9,.2]])).toEqual({status:'unavailable'});
  });
  it('never sends the script and does not repeat an uncertain service request',async()=>{
    vi.stubEnv('SPEECH_REVIEW_URL','http://review.invalid');vi.stubEnv('SPEECH_REVIEW_KEY','x'.repeat(36));
    try {
      const bytes=Buffer.from('test-audio'),fetcher=vi.fn(async()=>{throw new Error('timeout');});
      const result=await reviewSpeech(bytes,'private script',2,Date.now()+60000,fetcher);
      expect(result.status).toBe('unavailable');expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][1].body).toBe(bytes);
      expect(JSON.stringify(fetcher.mock.calls[0])).not.toContain('private script');
    } finally {vi.unstubAllEnvs();}
  });
  it('requires confirmation per heard source window, not for the whole account',()=>{
    const scene={voiceId:'asset',voiceReview:{status:'review',tail:true},duration:5,voiceDuration:4,shotId:'s'};
    const plan={scenes:[scene]};
    const [note]=speechWarnings(plan,{});
    expect(note.tail).toBe(true);
    expect(speechWarnings(plan,{heard:note.keys})).toHaveLength(0);
    expect(speechWarnings({scenes:[{...scene,voiceDuration:3}]},{heard:note.keys})).toHaveLength(1);
    expect(speechWarnings({scenes:[{...scene,voiceId:'another'}]},{heard:note.keys})).toHaveLength(1);
  });
  it('auditions the script rather than sending a manual caption to a provider',()=>{
    const lines=auditionLines({duration:5,voiceDuration:4,voiceOffset:.5,narration:'第一句。下一句。',voiceTiming:{marks:[[4,.375],[8,1]]},subtitles:[{text:'private note'}]});
    expect(lines).toEqual([{text:'第一句。',start:.5,end:2},{text:'下一句。',start:2,end:4.5}]);
  });
});

it('checks the exact reviewed platform proof and refuses an interrupted or changed object',async()=>{
  const {readSpeechProof}=await import('../../src/lib/domain/studio/speech-preview.js');
  const {createHash}=await import('node:crypto');
  const sample=Buffer.from('fixture'),sha256=createHash('sha256').update(sample).digest('hex');
  const proof={id:'86ad46e3-6aab-401d-a8ff-93b8b1796bd0',bytes:sample.length,sha256};
  const store={stream:vi.fn(async()=>new Response(sample).body)};
  expect(await readSpeechProof(proof,store)).toEqual(sample);
  expect(store.stream.mock.calls[0][0]).toBe(`speech-samples/${proof.id}.mp3`);
  await expect(readSpeechProof({...proof,sha256:'bad'},store)).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
  await expect(readSpeechProof({...proof,bytes:4},store)).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
});
