import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {doubaoPreset,DOUBAO_TTS} from "../../src/lib/studio/doubao-speech.js";
import {prisma} from "../../src/lib/prisma.js";
import {chooseSpeech} from "../../src/lib/video/speech-selection.js";
import {bindPersonal,includePersonalVoices,enrollVoice,removePersonal} from "../../src/lib/domain/studio/personal-voices.js";
import {voiceRequest,privateDemo,checkRecording} from "../../src/lib/domain/studio/personal-voice-provider.js";
import {synthesizeSpeech} from "../../src/lib/domain/studio/voice.js";

vi.mock("../../src/lib/prisma.js",()=>({prisma:{
  $transaction:vi.fn(),$queryRaw:vi.fn(),
  personalVoice:{findFirst:vi.fn(),findUnique:vi.fn(),findMany:vi.fn(),updateMany:vi.fn(),create:vi.fn()},
}}));

const channel=protocol=>({...DOUBAO_TTS[protocol],apiKey:"fixture",name:"voice",voiceOptions:doubaoPreset(protocol)});
const speaker="S_test",id="pv:"+"a".repeat(40);
const recording=()=>{
  const bytes=Buffer.alloc(320044);
  bytes.write("RIFF");bytes.writeUInt32LE(320036,4);bytes.write("WAVEfmt ",8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(320000,40);
  return bytes;
};
beforeEach(()=>{
  vi.stubEnv("PERSONAL_VOICE_PROVIDER","voice");
  vi.stubEnv("PERSONAL_VOICE_SLOTS",speaker);
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});

it("rejects silence, bad size and malformed recordings before reserving a speaker",()=>{
  for (const clip of [recording(),Buffer.from("invalid"),recording().subarray(0,320043)]) {
    expect(()=>checkRecording(clip.toString("base64"))).toThrow("PERSONAL_VOICE_AUDIO");
  }
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

it("keeps local IDs account scoped and auto recommendations public",async()=>{
  const c=channel("volc3"),offer={provider:c.name,managed:true,voices:[...c.voiceOptions.voices],defaultVoice:c.voiceOptions.defaultVoice};
  prisma.personalVoice.findMany.mockResolvedValue([{id,label:"Narrator",state:"ready"}]);
  await includePersonalVoices(offer,"alice",c.voiceOptions);
  expect(prisma.personalVoice.findMany.mock.calls[0][0].where).toMatchObject({userId:"alice",provider:c.name,protocol:"volc3",state:"ready",speaker:{in:[speaker]}});
  expect(offer.voices.at(-1)).toMatchObject({personal:true,id});
  expect(JSON.stringify(offer)).not.toContain(speaker);
  expect(chooseSpeech({mode:"auto"},[offer]).id).toBe(offer.defaultVoice);
  prisma.personalVoice.findFirst.mockResolvedValue(null);
  await expect(bindPersonal(c,"bob",id)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  expect(prisma.personalVoice.findFirst.mock.calls[0][0].where).toMatchObject({userId:"bob",state:"ready",id});
  prisma.personalVoice.updateMany.mockResolvedValue({count:0});
  await expect(removePersonal("bob",id)).rejects.toThrow("PERSONAL_VOICE_MISSING");
  expect(prisma.personalVoice.updateMany.mock.calls[0][0].where).toMatchObject({id,userId:"bob"});
});

it("never resends audio for an already reserved submission",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  prisma.$transaction.mockImplementation(fn=>fn(prisma));
  prisma.personalVoice.findUnique.mockResolvedValue({id});
  const audio=recording();audio.fill(6,44);
  await enrollVoice("alice",channel("volc3"),{key:"same-request",audio:audio.toString("base64")});
  expect(prisma.personalVoice.create).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each(["volc","volc3"])("uses a bound slot and refuses raw user-supplied speaker names on %s",async protocol=>{
  const c=channel(protocol);
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({speaker_id:speaker,status:1}));
  expect(await voiceRequest(c,speaker,{audio:"fixture",language:0},fetcher)).toMatchObject({state:"training"});
  expect(fetcher.mock.calls[0][0]).toBe(c.baseURL+"/api/v3/tts/voice_clone");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({speaker_id:speaker,audio:{data:"fixture",format:"wav"}});
  await expect(synthesizeSpeech(c,{text:"你好",voice:speaker},{fetcher})).rejects.toThrow("VOICE_UNSUPPORTED");
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockResolvedValueOnce(new Response("",{status:403}));
  await expect(synthesizeSpeech({...c,personalVoice:{id,speaker}},{text:"你好",voice:id},{fetcher})).rejects.toThrow("VOICE_PROVIDER_REJECTED");
  const [url,options]=fetcher.mock.calls[1];
  if (protocol==="volc") {
    expect(options.headers["X-Api-Resource-Id"]).toBe("seed-icl-2.0");
    expect(JSON.parse(options.body).req_params.speaker).toBe(speaker);
  } else expect(url).toBe(c.baseURL+"/api/v3/text-to-speech/"+speaker+"/streaming");
});

it("never follows an untrusted demo link",async()=>{
  const fetcher=vi.fn();
  await expect(privateDemo("https://bytespeech.com.example/demo",fetcher)).rejects.toThrow("PERSONAL_VOICE_PROVIDER");
  expect(fetcher).not.toHaveBeenCalled();
});
