import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {doubaoPreset,DOUBAO_TTS} from "../../src/lib/studio/doubao-speech.js";
import {prisma} from "../../src/lib/prisma.js";
import {chooseSpeech} from "../../src/lib/video/speech-selection.js";
import {bindPersonal,includePersonalVoices,enrollVoice,removePersonal,personalList,inspectPersonal,reconcilePaidVoices} from "../../src/lib/domain/studio/personal-voices.js";
import {personalVoiceStatus,voiceSettings,saveVoiceSettings} from "../../src/lib/domain/studio/personal-voice-settings.js";
import {speechFingerprint} from "../../src/lib/domain/studio/speech-proof.js";
import {voiceRequest,privateDemo,checkRecording} from "../../src/lib/domain/studio/personal-voice-provider.js";
import {synthesizeSpeech} from "../../src/lib/domain/studio/voice.js";
import {personalChannel} from "../../src/lib/domain/studio/animation-sound.js";
import {GET,PATCH} from "../../src/app/api/admin/voice-library/route.js";
import {requireAdmin} from "../../src/lib/admin-auth.js";
import {slotQuote} from "../../src/lib/domain/studio/voice-plans.js";

vi.mock("../../src/lib/admin-auth.js",()=>({requireAdmin:vi.fn()}));
vi.mock("../../src/lib/crypto.js",()=>({decryptSecret:vi.fn(value=>value==="fixture"?"test-voice-key":null)}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:{
  $transaction:vi.fn(),$queryRaw:vi.fn(),
  user:{findUnique:vi.fn(),updateMany:vi.fn(),update:vi.fn()},adminAuditLog:{findUnique:vi.fn(),create:vi.fn()},
  creditLot:{findMany:vi.fn(),update:vi.fn()},creditTransaction:{create:vi.fn(),findUnique:vi.fn()},
  systemConfig:{findUnique:vi.fn(),upsert:vi.fn()},modelProvider:{findUnique:vi.fn(),findMany:vi.fn()},studioToolConfig:{findUnique:vi.fn()},
  personalVoice:{findFirst:vi.fn(),findUnique:vi.fn(),findMany:vi.fn(),count:vi.fn(),updateMany:vi.fn(),create:vi.fn()},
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
  prisma.systemConfig.findUnique.mockResolvedValue(null);
  prisma.user.findUnique.mockResolvedValue({id:"alice",credits:2000,status:"active"});
  prisma.creditLot.findMany.mockResolvedValue([{id:"purchased",remaining:2000,reserved:0}]);
  prisma.user.updateMany.mockResolvedValue({count:1});
  prisma.personalVoice.updateMany.mockResolvedValue({count:1});
  vi.stubEnv("PERSONAL_VOICE_PROVIDER","voice");
  vi.stubEnv("PERSONAL_VOICE_SLOTS",speaker);
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});

it("counts dedicated slots only, without exposing speaker IDs or recycling removed voices",async()=>{
  const options=channel("volc3").voiceOptions;
  vi.stubEnv("PERSONAL_VOICE_SLOTS"," S_test, S_test,invalid,S_public,S_second ");
  options.voices.push({id:"S_public",hidden:true});
  prisma.personalVoice.count.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
  const status=await personalVoiceStatus("voice",options);
  expect(status).toMatchObject({mode:"prepaid",imported:true,legacyAuth:false,total:2,free:1});
  expect(JSON.stringify(status)).not.toContain(speaker);
  expect(prisma.personalVoice.count).toHaveBeenCalledWith({where:{speaker:{in:["S_test","S_second"]}}});
  expect((await personalVoiceStatus("voice",options)).free).toBe(0);
});

it("distinguishes missing, legacy and unreadable cloning resources without contacting the provider",async()=>{
  const options=channel("volc").voiceOptions;
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  expect(await personalVoiceStatus("other",options)).toMatchObject({mode:"off",total:0});
  expect(await personalVoiceStatus("voice",{...options,appId:"old"})).toMatchObject({legacyAuth:true,total:0});
  vi.stubEnv("PERSONAL_VOICE_SLOTS","");
  expect(await personalVoiceStatus("voice",options)).toMatchObject({mode:"off",total:0});
  expect(prisma.personalVoice.count).not.toHaveBeenCalled();
  vi.stubEnv("PERSONAL_VOICE_SLOTS",speaker);
  prisma.personalVoice.count.mockRejectedValueOnce(new Error("table unavailable"));
  expect(await personalVoiceStatus("voice",options)).toMatchObject({total:1,free:null});
  expect(fetcher).not.toHaveBeenCalled();
});

async function configured(protocol="volc3",legacy=false) {
  if (!legacy) {
    vi.stubEnv("PERSONAL_VOICE_PROVIDER","");
    vi.stubEnv("PERSONAL_VOICE_SLOTS","");
  }
  const db=new Map([["video.voice.plans",{value:JSON.stringify(prices)}]]);
  prisma.systemConfig.findUnique.mockImplementation(async({where})=>db.get(where.key));
  prisma.systemConfig.upsert.mockImplementation(async({create})=>{db.set(create.key,create);});
  const c={...channel(protocol),updatedAt:new Date("2026-01-01T00:00:00Z")};
  const cfg={...DOUBAO_TTS[protocol],studioCapability:"voice",studioDefault:true,apiKeyEnc:"fixture",voiceOptions:c.voiceOptions};
  cfg.speechProofs=c.voiceOptions.voices.map(({id})=>({voice:id,approved:true,fingerprint:speechFingerprint("openai",cfg,id)}));
  const row={id:"model",kind:"openai",name:c.name,isActive:true,updatedAt:c.updatedAt,config:JSON.stringify(cfg)};
  prisma.modelProvider.findUnique.mockResolvedValue(row);
  prisma.modelProvider.findMany.mockResolvedValue([row]);
  prisma.studioToolConfig.findUnique.mockResolvedValue({isEnabled:true});
  prisma.$transaction.mockImplementation(fn=>Array.isArray(fn)?Promise.all(fn):fn(prisma));
  const status=()=>personalVoiceStatus(c.name,c.voiceOptions);
  const input={id:"model",mode:"postpaid",channelRevision:c.updatedAt.toISOString(),revision:(await status()).revision,
    slots:[],limit:2,confirmCharges:true};
  return {c,status,input,row,cfg};
}

it("uses the published TTS key and root-only admin settings end to end without contacting Volcengine",async()=>{
  const {row,cfg}=await configured();
  const admin={id:"administrator",status:"active",role:"root"};
  requireAdmin.mockResolvedValue({user:admin});
  prisma.user.findUnique.mockResolvedValue(admin);
  prisma.personalVoice.count.mockResolvedValue(0);
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const url="https://local.example/api/admin/voice-library";
  const load=async()=> (await GET(new Request(url))).json();
  const {channels,cloning}=await load();
  const request=()=>new Request(url,{method:"PATCH",headers:{"Content-Type":"application/json","Idempotency-Key":"test-admin-key-123456"},
    body:JSON.stringify({id:channels[0].id,channelRevision:channels[0].revision,revision:cloning.revision,mode:"postpaid",
      slots:[],limit:3,confirmCharges:true,reason:"Enable personal voices"})});
  requireAdmin.mockResolvedValueOnce({response:new Response("",{status:403})});
  expect((await PATCH(request())).status).toBe(403);
  expect(prisma.systemConfig.upsert).not.toHaveBeenCalled();
  expect((await PATCH(request())).status).toBe(200);
  expect(requireAdmin).toHaveBeenCalledWith(expect.anything(),"root");
  const data=await load();
  expect(data.cloning).toMatchObject({mode:"postpaid",free:3,total:3});
  expect(JSON.stringify([data,prisma.adminAuditLog.create.mock.calls])).not.toMatch(/test-voice-key|fixture/);
  expect((await personalChannel("alice"))?.apiKey).toBe("test-voice-key");
  prisma.modelProvider.findMany.mockResolvedValueOnce([{...row,config:JSON.stringify({...cfg,studioDefault:false})}]);
  expect(await personalChannel("alice")).toBeNull();
  prisma.studioToolConfig.findUnique.mockResolvedValueOnce({isEnabled:false});
  expect(await personalChannel("alice")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps the public catalog available and legacy slots disabled for a damaged saved configuration",async()=>{
  const {c,status,input}=await configured("volc",true);
  const offer={provider:c.name,voices:[...c.voiceOptions.voices]};
  for (const value of [null,"{",JSON.stringify({mode:"postpaid",slots:[],limit:"100",revision:"bad"})]) {
    prisma.systemConfig.findUnique.mockResolvedValue({value});
    expect(await status()).toMatchObject({invalid:true,mode:"off",prepaid:0});
    await includePersonalVoices(offer,"alice",c.voiceOptions);
    await expect(saveVoiceSettings(prisma,input)).rejects.toThrow("PROVIDER_CONFIGURATION_CHANGED");
  }
  expect(offer.voices).toEqual(c.voiceOptions.voices);
  expect(prisma.personalVoice.findMany).not.toHaveBeenCalled();
  expect(prisma.systemConfig.upsert).not.toHaveBeenCalled();
});

it("requires explicit billing consent, checks both revisions and isolates channels and model versions",async()=>{
  const {c,status,input}=await configured();
  expect((await status()).mode).toBe("off");
  await expect(saveVoiceSettings(prisma,{...input,confirmCharges:false})).rejects.toThrow("PERSONAL_VOICE_CONFIRM");
  await expect(saveVoiceSettings(prisma,{...input,channelRevision:"stale"})).rejects.toThrow("PROVIDER_CONFIGURATION_CHANGED");
  expect(prisma.systemConfig.upsert).not.toHaveBeenCalled();
  await saveVoiceSettings(prisma,input);
  await expect(saveVoiceSettings(prisma,input)).rejects.toThrow("PROVIDER_CONFIGURATION_CHANGED");
  prisma.personalVoice.count.mockResolvedValue(1);
  expect(await status()).toMatchObject({mode:"postpaid",total:2,free:1,prepaid:0});
  expect((await voiceSettings("other",c.voiceOptions)).mode).toBe("off");
  expect((await voiceSettings(c.name,channel("volc").voiceOptions)).mode).toBe("off");
  expect(prisma.personalVoice.count).toHaveBeenCalledWith({where:{provider:c.name,protocol:"volc3",
    speaker:{startsWith:"LTclone"},state:{not:"failed"}}});
});

it("imports prepaid IDs, preserves legacy assignments and never falls back to env after disabling",async()=>{
  const {c,status,input}=await configured("volc",true);
  const add={...input,mode:"prepaid",confirmCharges:false,slots:["S_second","S_second"]};
  await expect(saveVoiceSettings(prisma,{...add,slots:["bogus"]})).rejects.toThrow("PERSONAL_VOICE_SLOTS_INVALID");
  const result=await saveVoiceSettings(prisma,add);
  expect(result.audit.slots).toBe(2);
  expect(JSON.stringify(result.audit)).not.toContain("S_second");
  expect(await voiceSettings(c.name,c.voiceOptions)).toMatchObject({mode:"prepaid",legacy:false,slots:[speaker,"S_second"]});
  prisma.personalVoice.count.mockResolvedValue(0);
  await saveVoiceSettings(prisma,{...input,mode:"off",revision:(await status()).revision});
  expect(await status()).toMatchObject({mode:"off",prepaid:2});
  await expect(bindPersonal(c,"alice",id)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
});

const prices={revision:"slot-price",slotCredits:960,referenceEnabled:false,minuteCredits:12,perUser:2};
async function purchase(c) {
  const {quote,credits}=slotQuote(prices,c,await voiceSettings(c.name,c.voiceOptions));
  return {consent:"slot-v1",revision:quote,credits};
}
it.each(["volc","volc3"])("registers and queries a private custom voice with the selected %s key and no env",async protocol=>{
  const {c,input}=await configured(protocol);
  await saveVoiceSettings(prisma,input);
  prisma.personalVoice.count.mockResolvedValue(0);
  prisma.personalVoice.findUnique.mockResolvedValue(null);
  prisma.personalVoice.create.mockImplementation(async({data})=>data);
  prisma.personalVoice.findFirst.mockResolvedValue({id});
  const fetcher=vi.fn(async(url,req)=>{
    const data=JSON.parse(req.body);
    if (url.endsWith("get_voice")) return Response.json({speaker_id:data.custom_speaker_id,status:2,speaker_status:[{model_type:5}]});
    return Response.json({speaker_id:"custom_speaker_id",custom_speaker_id:data.custom_speaker_id,status:1});
  });
  vi.stubGlobal("fetch",fetcher);
  const audio=recording();audio.fill(6,44);
  await enrollVoice("alice",c,{key:"new-request",audio:audio.toString("base64"),language:0,label:"Mine",...await purchase(c)});
  const row=prisma.personalVoice.create.mock.calls[0][0].data;
  expect(row.speaker).toMatch(/^LTclone[a-f0-9]{32}$/);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toBe(c.baseURL+"/api/v3/tts/voice_clone");
  expect(fetcher.mock.calls[0][1].headers["X-Api-Key"]).toBe(c.apiKey);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({speaker_id:"custom_speaker_id",custom_speaker_id:row.speaker,
    extra_params:{demo_text:"欢迎使用来塔绘梦，让我们开始制作视频吧"}});
  prisma.personalVoice.findFirst.mockResolvedValue({...row,state:"training",createdAt:new Date()});
  await inspectPersonal("alice",c,row.id);
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({speaker_id:"custom_speaker_id",custom_speaker_id:row.speaker});
  expect(prisma.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("ready");
  const bound=await bindPersonal(c,"alice",row.id);
  const mp3=Buffer.from("ID3sample"),clip=mp3.toString("base64");
  const events=protocol==="volc"?[{code:0,data:clip},{code:20000000}]:[{event:"ready"},{event:"audio",audio:clip},
    {event:"final",reason:"TTS_STREAM_FINAL_REASON_CLOSED",is_final:true}];
  fetcher.mockResolvedValueOnce(new Response(events.map(event=>JSON.stringify(event)).join("\n")));
  expect(await synthesizeSpeech(bound,{text:"你好",voice:row.id},{fetcher})).toEqual(mp3);
  const [url,req]=fetcher.mock.calls[2];
  if (protocol==="volc") expect(JSON.parse(req.body).req_params.speaker).toBe(row.speaker);
  else {
    expect(url).toContain("/"+row.speaker+"/streaming");
    expect(JSON.parse(req.body).voice_settings.similarity_boost).toBe(true);
  }
  await expect(synthesizeSpeech(c,{text:"你好",voice:row.speaker},{fetcher})).rejects.toThrow("VOICE_UNSUPPORTED");
  prisma.personalVoice.findMany.mockResolvedValue([{...row,state:"ready"}]);
  prisma.personalVoice.count.mockResolvedValue(2);
  const list=await personalList("alice",c);
  expect(list).toMatchObject({voices:[{id:row.id,label:"Mine",state:"ready"}],reason:"full"});
  expect(JSON.stringify(list)).not.toContain(row.speaker);
});

it("reconciles a registration timeout by looking up the original ID without resending the recording",async()=>{
  const {c,input}=await configured();
  await saveVoiceSettings(prisma,input);
  prisma.personalVoice.count.mockResolvedValue(0);
  prisma.personalVoice.create.mockImplementation(async({data})=>data);
  prisma.personalVoice.findFirst.mockResolvedValue({id});
  const fetcher=vi.fn().mockResolvedValueOnce(new Response("",{status:408}));
  vi.stubGlobal("fetch",fetcher);
  const audio=recording();audio.fill(6,44);
  const clip={key:"same-upload",audio:audio.toString("base64"),language:0,label:"Narrator",...await purchase(c)};
  await enrollVoice("alice",c,clip);
  const row=prisma.personalVoice.create.mock.calls[0][0].data;
  expect(prisma.personalVoice.updateMany.mock.calls[0][0].data.state).toBe("training");
  prisma.personalVoice.findUnique.mockResolvedValue(row);
  await enrollVoice("alice",c,clip);
  prisma.personalVoice.findFirst.mockResolvedValue({...row,state:"training",createdAt:new Date()});
  expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(1);
  expect(prisma.creditTransaction.create.mock.calls[0][0].data).toMatchObject({amount:-960,businessKey:"voice-slot:"+row.id});
  fetcher.mockResolvedValueOnce(Response.json({speaker_id:row.speaker,status:2}));
  await inspectPersonal("alice",c,row.id);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({speaker_id:"custom_speaker_id",custom_speaker_id:row.speaker});
  expect(prisma.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("ready");
});

it("rejects changed slot terms and restores the original credit lot exactly once on failure",async()=>{
  const {c,input}=await configured();
  await saveVoiceSettings(prisma,input);
  prisma.personalVoice.count.mockResolvedValue(0);
  prisma.personalVoice.create.mockImplementation(async({data})=>data);
  prisma.personalVoice.findFirst.mockResolvedValue({id});
  prisma.personalVoice.updateMany.mockResolvedValueOnce({count:1}).mockResolvedValueOnce({count:1}).mockResolvedValue({count:0});
  prisma.creditTransaction.findUnique.mockResolvedValue({id:"debit",userId:"alice",amount:-960});
  const fetcher=vi.fn().mockResolvedValue(new Response("",{status:422}));
  vi.stubGlobal("fetch",fetcher);
  const audio=recording();audio.fill(6,44);
  const clip={key:"same-upload",audio:audio.toString("base64"),language:0,label:"Narrator",...await purchase(c)};
  for (const modified of [{credits:0},{revision:"old"},{consent:"self-v1"}]) {
    await expect(enrollVoice("alice",c,{...clip,...modified})).rejects.toThrow("PERSONAL_VOICE_CHANGED");
  }
  expect(fetcher).not.toHaveBeenCalled();
  expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
  await enrollVoice("alice",c,clip);
  const row=prisma.personalVoice.create.mock.calls[0][0].data;
  expect(prisma.creditTransaction.create.mock.calls.map(([{data}])=>data.amount)).toEqual([-960,960]);
  expect(prisma.personalVoice.updateMany.mock.invocationCallOrder[0]).toBeLessThan(fetcher.mock.invocationCallOrder[0]);
  expect(prisma.personalVoice.updateMany.mock.calls[1][0].where).toMatchObject({state:"training",id:row.id});
  expect(prisma.creditLot.update.mock.calls.at(-1)[0]).toEqual({where:{id:"purchased"},data:{remaining:{increment:960}}});
  expect(prisma.creditTransaction.create.mock.calls[1][0].data).toMatchObject({sourceTransactionId:"debit",businessKey:"refund:voice-slot:"+row.id});
  prisma.personalVoice.findUnique.mockResolvedValue(row);
  await enrollVoice("alice",c,clip);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(2);
});

it.each(["ready","failed","network","expired"])("reconciles a paid voice after closing the browser (%s)",async outcome=>{
  const {c}=await configured("volc",true);
  const expired=outcome==="expired" || outcome==="ready";
  const row={userId:"alice",id,state:"training",speaker,consentVersion:"slot-v1",
    createdAt:new Date(Date.now()-(expired?25*3600000:300000)),updatedAt:new Date(Date.now()-180000),
    slotPayment:{credits:960,allocations:[{lotId:"purchased",amount:960}]}};
  prisma.personalVoice.findMany.mockResolvedValue([row]);
  prisma.personalVoice.findFirst.mockResolvedValue(row);
  let state=row.state;
  prisma.personalVoice.updateMany.mockImplementation(async ({where,data})=>{
    if (where.state!==state) return {count:0};
    state=data.state || state;
    return {count:1};
  });
  prisma.creditTransaction.findUnique.mockResolvedValue({id:"charge",userId:"alice",amount:-960});
  const fetcher=vi.fn(async()=>{
    if (["network","expired"].includes(outcome)) throw new Error("offline");
    return Response.json({speaker_id:speaker,status:outcome==="ready"?2:3});
  });
  vi.stubGlobal("fetch",fetcher);
  await personalList("alice",c);
  expect(prisma.personalVoice.updateMany).not.toHaveBeenCalled();
  await reconcilePaidVoices(async()=>c);
  expect(state).toBe(outcome==="ready"?"ready":outcome==="network"?"training":"failed");
  if (state!=="training") await reconcilePaidVoices(async()=>c);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toMatch(/get_voice$/);
  expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(state==="failed"?1:0);
  if (state==="failed") expect(prisma.creditTransaction.create.mock.calls[0][0].data).toMatchObject({amount:960,type:"refund"});
});

it("blocks slot enrollment before upload when credits are insufficient",async()=>{
  const {c,input}=await configured();
  await saveVoiceSettings(prisma,input);
  prisma.personalVoice.count.mockResolvedValue(0);
  prisma.creditLot.findMany.mockResolvedValue([{id:"low",remaining:10,reserved:0}]);
  prisma.user.findUnique.mockResolvedValue({id:"alice",credits:10,status:"active"});
  const audio=recording();audio.fill(6,44);
  const fetcher=vi.fn();
  vi.stubGlobal("fetch",fetcher);
  await expect(enrollVoice("alice",c,{key:"poor",audio:audio.toString("base64"),...await purchase(c)})).rejects.toThrow("INSUFFICIENT_CREDITS");
  expect(fetcher).not.toHaveBeenCalled();
  expect(prisma.personalVoice.create).not.toHaveBeenCalled();
});

it("hides failed attempts without counting them as previously assigned voices",async()=>{
  prisma.personalVoice.updateMany.mockResolvedValueOnce({count:0}).mockResolvedValueOnce({count:1});
  await removePersonal("alice",id);
  expect(prisma.personalVoice.updateMany.mock.calls[1][0]).toEqual({where:{userId:"alice",id,state:"failed",label:{not:""}},data:{label:""}});
  prisma.personalVoice.findMany.mockResolvedValue([]);
  expect(await personalList("alice",null)).toMatchObject({voices:[],reason:"disabled"});
  expect(prisma.personalVoice.findMany.mock.calls[0][0].where.label).toEqual({not:""});
});

it("prevents a concurrent signup crossing the limit and rejects a stale channel before uploading",async()=>{
  const {c,input}=await configured();
  await saveVoiceSettings(prisma,input);
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const audio=recording();audio.fill(6,44);
  const clip={key:"new-request",audio:audio.toString("base64")};
  prisma.personalVoice.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
  await expect(enrollVoice("alice",c,clip)).rejects.toThrow("PERSONAL_VOICE_FULL");
  prisma.modelProvider.findUnique.mockResolvedValueOnce({isActive:true,updatedAt:new Date(1)});
  await expect(enrollVoice("alice",c,clip)).rejects.toThrow("PERSONAL_VOICE_DISABLED");
  expect(prisma.personalVoice.create).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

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
