import {expect,it} from 'vitest';
import {audioDisplayName,audioNameHeader,audioMetadata} from '../../src/lib/video/audio-profile.js';
import {inspectMediaBytes} from '../../src/lib/domain/studio/media-inspect.js';
import {speechWarnings,reviewedWindows} from '../../src/lib/video/clip-sources.js';

it('only returns finite display metadata, without path or extra keys',()=>{
  const label=audioNameHeader('C:\\temp\\复听-01.mp3')['X-Audio-Name'];
  expect(audioDisplayName(label)).toBe('复听-01.mp3');
  expect(audioDisplayName('%FF')).toBe('');
  expect(audioDisplayName('path%2Fname%0D%0A.mp3')).toBe('name.mp3');
  const peaks=Array(96).fill(50);
  const valid={name:'voice.mp3',duration:1,peaks};
  expect(audioMetadata({...valid,path:'never return this'})).toEqual(valid);
  expect(audioMetadata({...valid,peaks:[...peaks,200]}).peaks).toBeUndefined();
  expect(audioMetadata({...valid,duration:-1})).toEqual({});
});
it('requires both waveform inspection and speech checks for a new uploaded narration',async()=>{
  const peaks=Array(96).fill(80);
  const inspect=patch=>inspectMediaBytes(new Uint8Array([0]),'mp3',{speech:true,waveform:true,toolsURL:'https://fixture.invalid',toolsKey:'fixture',fetcher:async url=>{
    expect(url.endsWith('/motion/inspect?speech=true&waveform=true')).toBe(true);
    return Response.json({type:'audio',contentType:'audio/mpeg',duration:2,audible:true,peaks,...patch});
  }});
  expect((await inspect({})).peaks).toEqual(peaks);
  await expect(inspect({peaks:[0]})).rejects.toMatchObject({code:'VIDEO_MEDIA_INVALID'});
  await expect(inspect({audible:false})).rejects.toMatchObject({code:'ANIMATION_VOICE_INVALID'});
});
it('requires listening to a newly selected whole-track recording and any changed source window',()=>{
  const legacy={scenes:[{duration:3,narration:'Test.'}],speechAsset:'audio',speechStart:.4,speechDuration:2.5};
  expect(speechWarnings(legacy,{})).toEqual([]);
  const plan={...legacy,speechReview:true};
  const [warn]=speechWarnings(plan,{});
  expect(warn).toMatchObject({whole:true,manual:true,scene:{shotId:'full-recording',start:.4,duration:2.5}});
  const heard=warn.keys;
  expect([...reviewedWindows(plan)]).toEqual(heard);
  expect(speechWarnings(plan,{heard})).toEqual([]);
  expect(speechWarnings({...plan,speechSourceOffset:.2},{heard})).toHaveLength(1);
  expect(speechWarnings({...plan,speechAsset:'new'},{heard})).toHaveLength(1);
});

it('checks the complete stored recording before sharing or rendering, including same-length corruption',async()=>{
  const {verifiedFilmAudio}=await import('../../src/lib/domain/studio/film-audio-integrity.js');
  const {createHash}=await import('node:crypto');
  const bytes=Buffer.from('original');
  const asset={status:'active',contentType:'audio/mpeg',objectKey:'owner/test',bytes:bytes.length,checksum:createHash('sha256').update(bytes).digest('hex')};
  const store=body=>({stream:async()=>new Response(body).body});
  expect(await verifiedFilmAudio(asset,store(bytes),100)).toEqual(bytes);
  await expect(verifiedFilmAudio(asset,store(bytes),2)).rejects.toMatchObject({code:'ANIMATION_MEDIA_LIMIT'});
  for (const damaged of [Buffer.from('altered!'),bytes.subarray(1),Buffer.concat([bytes,bytes])]) {
    await expect(verifiedFilmAudio(asset,store(damaged),100)).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
  }
});

it('does not let a recording of another source window or a missing tail certify a local take',async()=>{
  const {playedWindow}=await import('../../src/lib/video/animation-media.js');
  const voice={kind:'voice',offset:1,duration:3,tempo:1.2};
  const ranges=rows=>({length:rows.length,start:i=>rows[i][0],end:i=>rows[i][1]});
  expect(playedWindow(voice,ranges([[1,2.4],[2.45,4.6]]))).toBe(true);
  expect(playedWindow(voice,ranges([[1,3.8]]))).toBe(false);
  expect(playedWindow(voice,ranges([[0,3.6]]))).toBe(false);
  expect(playedWindow({kind:'effects'},ranges([]))).toBe(false);
});
