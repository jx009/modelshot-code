import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {prisma as db} from "../../src/lib/prisma.js";
import {objectStorage} from "../../src/lib/infra/storage/s3.js";
import {COSY_MODELS,cosyProvider,COSY_CONSENT} from "../../src/lib/studio/cosyvoice.js";
import {chooseSpeech,offerTerms,DEFAULT_VOICE_SAMPLE} from "../../src/lib/video/speech-selection.js";
import {cosyChannel,cosyOffers,cosyStatus,saveCosySettings,probeCosy} from "../../src/lib/domain/studio/cosyvoice-settings.js";
import {enrollCosy,inspectCosy,removeCosy} from "../../src/lib/domain/studio/cosyvoice-personal.js";
import {queryCosyVoice,recoverCosyVoice} from "../../src/lib/domain/studio/cosyvoice-api.js";
import {cosyDelivery,displacedPause} from "../../src/lib/domain/studio/cosyvoice-prosody.js";
import {inspectMediaBytes} from "../../src/lib/domain/studio/media-inspect.js";
import {personalList} from "../../src/lib/domain/studio/personal-voices.js";
import {animationVoiceLibrary,speak} from "../../src/lib/domain/studio/animation-sound.js";
import {synthesizeSpeech} from "../../src/lib/domain/studio/voice.js";
import {videoCostReport} from "../../src/lib/domain/studio/video-costs.js";
import {PATCH} from "../../src/app/api/admin/voice-library/route.js";
import {requireAdmin} from "../../src/lib/admin-auth.js";

vi.mock("../../src/lib/admin-auth.js",()=>({requireAdmin:vi.fn()}));
vi.mock("../../src/lib/crypto.js",()=>({encryptSecret:key=>"vault:"+key,decryptSecret:s=>s.slice(6)}));
vi.mock("../../src/lib/infra/storage/s3.js",()=>({objectStorage:vi.fn()}));
vi.mock("../../src/lib/domain/studio/media-inspect.js",()=>({inspectMediaBytes:vi.fn(async()=>({duration:2,type:"audio",contentType:"audio/mpeg"}))}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:{
  $transaction:vi.fn(),$queryRaw:vi.fn(),systemConfig:{findUnique:vi.fn(),upsert:vi.fn()},
  user:{findUnique:vi.fn()},adminAuditLog:{findUnique:vi.fn(),create:vi.fn()},
  modelProvider:{findMany:vi.fn()},studioToolConfig:{findUnique:vi.fn()},
  personalVoice:{findMany:vi.fn(),findUnique:vi.fn(),findFirst:vi.fn(),count:vi.fn(),create:vi.fn(),updateMany:vi.fn(),deleteMany:vi.fn()},
  speechLease:{count:vi.fn(),deleteMany:vi.fn(),create:vi.fn()},speechCapacity:{findUnique:vi.fn(),upsert:vi.fn()},
}}));

const [plus,flash]=COSY_MODELS,id="pv:"+"a".repeat(40),userId="owner";
const speaker=plus+"-ltabcdef12-0123456789abcdef";
const row={userId,id,provider:cosyProvider(plus),protocol:"cosyvoice",speaker,label:"讲解",state:"ready",updatedAt:new Date(),createdAt:new Date()};
const opts={workspace:"llm-test",mode:"aliyun",apiKeyEnc:"vault:private-key",model:plus,credits:2,limit:1000,daily:3,perUser:1,revision:"v1"};
const event=(data,end=false)=>'data: '+JSON.stringify({request_id:"test-id",output:{audio:{data:Buffer.from(data).toString("base64")},
  ...(end?{finish_reason:"stop",sentence:{words:[{text:"你",begin_time:0,end_time:900},{text:"好",begin_time:950,end_time:2000}]}}:{})},
  ...(end?{usage:{characters:4}}:{})})+'\n\n';
const speech=()=>new Response(event("ID3")+event("sample",true));
const fetcher=vi.fn(),storage={getOptional:vi.fn(),put:vi.fn(),delete:vi.fn()};
let saved;
beforeEach(()=>{
  saved={...opts};
  vi.stubGlobal("fetch",fetcher);
  objectStorage.mockReturnValue(storage);
  db.$transaction.mockImplementation(fn=>Array.isArray(fn)?Promise.all(fn):fn(db));
  db.systemConfig.findUnique.mockImplementation(async()=>saved?{value:JSON.stringify(saved)}:null);
  db.systemConfig.upsert.mockImplementation(async({create})=>{saved=JSON.parse(create.value);});
  db.studioToolConfig.findUnique.mockResolvedValue({isEnabled:true});
  db.modelProvider.findMany.mockResolvedValue([]);
  db.personalVoice.findMany.mockResolvedValue([row]);
  db.personalVoice.findFirst.mockResolvedValue(row);
  db.personalVoice.count.mockResolvedValue(0);
  db.personalVoice.updateMany.mockResolvedValue({count:1});
  db.speechLease.count.mockResolvedValue(0);
  db.speechLease.deleteMany.mockResolvedValue({count:1});
  db.speechLease.create.mockResolvedValue({id:"lease"});
});
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

it("stores only encrypted credentials with redacted root audit data and refuses stale edits",async()=>{
  saved=null;
  const admin={id:"root",status:"active",role:"root"};
  const form={...(await cosyStatus()),workspace:opts.workspace,apiKey:"private-key",mode:"aliyun",reason:"enable clones"};
  delete form.configured;delete form.used;
  const request=()=>new Request("https://example.test/api/admin/voice-library",{method:"PATCH",
    headers:{"Content-Type":"application/json","Idempotency-Key":"admin-operation-1234"},body:JSON.stringify(form)});
  requireAdmin.mockResolvedValueOnce({response:new Response("",{status:403})}).mockResolvedValue({user:admin});
  db.user.findUnique.mockResolvedValue(admin);
  expect((await PATCH(request())).status).toBe(403);
  expect((await PATCH(request())).status).toBe(200);
  expect(saved.apiKeyEnc).toBe("vault:private-key");
  expect(saved).not.toHaveProperty("apiKey");
  const status=await cosyStatus();
  expect(status.configured).toBe(true);
  expect(JSON.stringify([status,db.adminAuditLog.create.mock.calls])).not.toContain("private-key");
  await expect(saveCosySettings(db,form)).rejects.toThrow("PROVIDER_CONFIGURATION_CHANGED");
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(Response.json({output:{voice_list:[{voice_id:speaker}]}}));
  expect(await probeCosy({...form,revision:status.revision,apiKey:""})).toEqual({count:1});
  expect(JSON.parse(fetcher.mock.calls[0][1].body).input.action).toBe("list_voice");
});

function clip() {
  const bytes=Buffer.alloc(320044,6);
  bytes.write("RIFF");bytes.writeUInt32LE(320036,4);bytes.write("WAVEfmt ",8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(320000,40);
  return {key:"fixture-recorder-id",consent:COSY_CONSENT,revision:"v1",label:"我的",language:0,audio:bytes.toString("base64")};
}

it("checks consent, reservations and target model before uploading a WAV once",async()=>{
  const input=clip();
  await expect(enrollCosy(userId,{...input,consent:"self-v1"})).rejects.toThrow("PERSONAL_VOICE_CHANGED");
  await expect(enrollCosy(userId,{...input,revision:"old"})).rejects.toThrow("PERSONAL_VOICE_CHANGED");
  db.personalVoice.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  await expect(enrollCosy(userId,input)).rejects.toThrow("PERSONAL_VOICE_FULL");
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockImplementationOnce(async(url,options)=>{
    const {input}=JSON.parse(options.body);
    return Response.json({output:{voice_id:plus+"-"+input.prefix+"-test"}});
  });
  await enrollCosy(userId,input);
  const [url,options]=fetcher.mock.calls[0];
  expect(url).toBe("https://llm-test.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization");
  expect(JSON.parse(options.body).input).toMatchObject({action:"create_voice",target_model:plus,audio:"data:audio/wav;base64,"+input.audio});
  expect(db.personalVoice.updateMany.mock.calls[0][0].data).toMatchObject({state:"training",speaker:expect.stringMatching(/^cosyvoice-v3\.5-plus-lt/)});
  expect(JSON.stringify(db.personalVoice.create.mock.calls)).not.toContain(input.audio);
  db.personalVoice.findUnique.mockResolvedValue(row);
  await enrollCosy(userId,input);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("recovers a lost acknowledgment using only the reserved prefix, never another speaker",async()=>{
  fetcher.mockRejectedValueOnce(new Error("network"));
  await enrollCosy(userId,clip());
  expect(db.personalVoice.updateMany.mock.calls[0][0].data.state).toBe("training");
  const config={apiKey:"test",workspace:"llm-test"};
  fetcher.mockResolvedValueOnce(Response.json({output:{voice_list:[{voice_id:"other"},{voice_id:speaker}]}}));
  expect(await recoverCosyVoice(config,plus,"ltabcdef12")).toBe(speaker);
  fetcher.mockResolvedValueOnce(Response.json({output:{target_model:flash,status:"OK"}}));
  await expect(queryCosyVoice(config,plus,speaker)).rejects.toThrow("PERSONAL_VOICE_PROVIDER");
});

it("releases only definitive rejections and surfaces the actual DashScope quota and audio errors",async()=>{
  for (const [code,expected] of [["Throttling.AllocationQuota","PERSONAL_VOICE_FULL"],["Audio.AudioSilentError","PERSONAL_VOICE_AUDIO"]]) {
    fetcher.mockResolvedValueOnce(Response.json({code},{status:400}));
    await expect(enrollCosy(userId,clip())).rejects.toThrow(expected);
  }
  expect(db.personalVoice.deleteMany).toHaveBeenCalledTimes(2);
  expect(db.personalVoice.deleteMany.mock.calls[0][0].where).toMatchObject({userId,state:"submitting"});
  fetcher.mockResolvedValueOnce(Response.json({code:"InternalError"},{status:503}));
  await enrollCosy(userId,clip());
  expect(db.personalVoice.deleteMany).toHaveBeenCalledTimes(2);
  expect(db.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("training");
});

it("protects bound workspaces and keeps existing voices available while enrollment is paused",async()=>{
  const {configured,used,...form}=await cosyStatus();
  db.personalVoice.count.mockResolvedValueOnce(1);
  await expect(saveCosySettings(db,{...form,workspace:"llm-other",apiKey:"new-key"})).rejects.toThrow("PERSONAL_VOICE_WORKSPACE_BOUND");
  await saveCosySettings(db,{...form,mode:"paused",apiKey:""});
  const list=await personalList(userId,null,saved);
  expect(list).toMatchObject({reason:"disabled",voices:[{id,label:row.label,state:"ready",cloudRemoval:true}]});
  expect(JSON.stringify(list)).not.toContain(speaker);
  expect((await cosyOffers(userId))[0].voices[0].id).toBe(id);
  await expect(enrollCosy(userId,clip())).rejects.toThrow("PERSONAL_VOICE_CHANGED");
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps existing voices on Plus after switching to Flash and rejects other accounts, changed prices and automatic use",async()=>{
  saved.model=flash;
  const library=await animationVoiceLibrary(userId);
  const [offer]=library;
  expect(offer.personalOnly).toBe(true);
  expect(JSON.stringify(library)).not.toContain(speaker);
  expect(chooseSpeech({mode:"auto"},library)).toEqual({mode:"auto"});
  expect(chooseSpeech({mode:"auto"},[...library,{managed:true,defaultVoice:"public"}])).toMatchObject({id:"public"});
  const choice={mode:"library",provider:offer.provider,id,...offerTerms(offer)};
  expect((await cosyChannel(choice,userId)).model).toBe(plus);
  db.personalVoice.findFirst.mockResolvedValueOnce(null);
  await expect(cosyChannel(choice,"other")).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  expect(db.personalVoice.findFirst.mock.calls.at(-1)[0].where).toMatchObject({userId:"other",id,provider:row.provider,state:"ready"});
  await expect(cosyChannel({...choice,cost:0},userId)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(speech());
  const dispatch=vi.fn();
  const take=await speak({duration:3,narration:"你。好。"},choice,30000,0,userId,dispatch);
  expect(dispatch).toHaveBeenCalledWith(row.provider,plus);
  expect(take).toMatchObject({model:plus,requestId:"test-id",fixedCost:2,billedCharacters:4,timing:{kind:"sentence"}});
  expect(take.bytes.toString()).toBe("ID3sample");
  const [url,request]=fetcher.mock.calls[0];
  expect(url).toContain("/api/v1/services/audio/tts/SpeechSynthesizer");
  expect(JSON.parse(request.body)).toMatchObject({model:plus,input:{text:"你。好。",voice:speaker,word_timestamp_enabled:true}});
  expect(videoCostReport([{id:"r",stage:"voice",model:plus,units:take.billedCharacters}]).rows.r.micros).toBe(600);
  expect(videoCostReport([{id:"r",stage:"voice",model:flash,units:4}]).rows.r.micros).toBe(320);
});

it("never accepts truncated audio and never falls through to another voice",async()=>{
  const [offer]=await cosyOffers(userId);
  const channel=await cosyChannel({...offerTerms(offer),provider:offer.provider,id},userId);
  fetcher.mockResolvedValueOnce(new Response(event("ID3partial")));
  await expect(synthesizeSpeech(channel,{voice:id,text:"你好"})).rejects.toThrow("VOICE_RESULT_INVALID");
  await expect(synthesizeSpeech(channel,{voice:"public",text:"你好"})).rejects.toThrow("VOICE_UNSUPPORTED");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

const tcpLine="客户端发起连接，服务器也回复了。TCP 为什么还要客户端再发一次？";
it("CosyVoice prosody sends the full shot unchanged at the selected rate in a single paid request",async()=>{
  const [offer]=await cosyOffers(userId);
  const voice={mode:"library",provider:offer.provider,id,...offerTerms(offer)};
  const words=[
    {text:"客户端发起连接，服务器也回复了。",begin_time:120,end_time:3352},
    {text:"TCP",begin_time:3370,end_time:3980},
    {text:"为什么还要客户端再发一次？",begin_time:4310,end_time:6624},
  ];
  const frame={request_id:"one-take",output:{sentence:{index:0,words},finish_reason:"stop",
    audio:{data:Buffer.from("ID3sample").toString("base64")}},usage:{characters:64}};
  fetcher.mockResolvedValueOnce(new Response("data: "+JSON.stringify(frame)+"\n\n"));
  inspectMediaBytes.mockResolvedValueOnce({duration:6.624,type:"audio",contentType:"audio/mpeg",pauses:[1.7,4.14]});
  const scene={duration:5.866,narration:tcpLine};
  const take=await speak(scene,voice,30000,2,userId,vi.fn());
  expect(fetcher).toHaveBeenCalledTimes(1);
  const {input}=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(input).toMatchObject({word_timestamp_enabled:true,language_hints:["zh"],voice:speaker,rate:1,text:tcpLine});
  expect(input.enable_ssml).toBeFalsy();
  expect(take).toMatchObject({pauseIssue:true,requestId:"one-take",billedCharacters:64,fixedCost:2,
    timing:{kind:"sentence",marks:[[16,3352/6624],[33,1]]}});
  expect(scene.narration).toBe(tcpLine);
});

it("CosyVoice prosody leaves punctuation and unpunctuated copy alone without enabling markup",()=>{
  for (const text of [tcpLine,tcpLine.replace("。","，"),tcpLine.replace("。",""),"我确认录音为本人声音",
      "先确认连接。然后收发数据！最后断开。","我确认，录音为本人声音；仅限自用。","内容。".repeat(105)+tcpLine,
      '先看 A&B。<break time="2s"/>请继续。API 怎么用？',"版本是 3.5，访问 api.example.com。",
      "这是一个例子 e.g. TCP 协议。","これは通信です。TCP を使う。","No breaks here. Just English."]) {
    const input=cosyDelivery(text);
    expect(input.text).toBe(text);
    expect(input.enable_ssml).toBeFalsy();
  }
  expect(cosyDelivery("TCP 为什么要确认？").language_hints).toEqual(["zh"]);
  expect(cosyDelivery("How does TCP work?")).not.toHaveProperty("language_hints");
});

it("CosyVoice prosody flags long unpunctuated gaps in any language only with matching audio evidence",()=>{
  for (const [a,b] of [["我确","认录音为本人声音"],["服务器回复了","为什么还要确认"],["服务器回复了","TCP为什么"],["Please","continue"]]) {
    const words=[{word:a,beginTime:0,endTime:1},{word:b,beginTime:1.62,endTime:3}];
    expect(displacedPause(a+b,words,3,[1.3])).toBe(true);
    expect(displacedPause(a+"。"+b,words,3,[1.3])).toBe(false);
    expect(displacedPause(a+"，"+b,words,3,[1.3])).toBe(false);
    expect(displacedPause(a+b,words,3,[.5])).toBe(false);
    expect(displacedPause(a+b,words,3,[])).toBe(false);
    expect(displacedPause(a+b+"额外文字",words,3,[1.3])).toBe(false);
  }
});

it("CosyVoice prosody ignores intentional pauses, incomplete words and ambiguous acoustic evidence",()=>{
  const words=[{word:"服务器回复了",beginTime:0,endTime:1},{word:"T",beginTime:1.01,endTime:1.2},
    {word:"CP",beginTime:1.21,endTime:1.55},{word:"为什么",beginTime:1.88,endTime:2.6}];
  const text="服务器回复了。TCP 为什么？";
  expect(displacedPause(text,words,2.7,[1.72])).toBe(true);
  expect(displacedPause(text,words,2.7,[1.02,1.72])).toBe(false);
  expect(displacedPause(text,words,2.7,[])).toBe(false);
  expect(displacedPause(text,words.slice(1),2.7,[1.72])).toBe(false);
  expect(displacedPause("服务器回复了。TCP，为什么？",words,2.7,[1.72])).toBe(false);
  expect(displacedPause(text,[{...words[0],endTime:.68},...words.slice(1)],2.7,[1.72])).toBe(false);
});

it("reads the final cumulative character count and preserves separate sentence time stamps from SSE",async()=>{
  const [offer]=await cosyOffers(userId);
  const channel=await cosyChannel({...offerTerms(offer),provider:offer.provider,id},userId);
  const packet=(output,characters)=>"event:result\r\ndata:"+JSON.stringify({request_id:"one-id",output,usage:{characters}})+"\r\n\r\n";
  const word=(index,text,end_time)=>({index,words:[{text,begin_index:0,begin_time:index*900,end_time}]});
  const segment=(index,text,bytes,end)=>packet({type:"sentence-begin",sentence:{index,words:[]},finish_reason:"null"})+
    packet({type:"sentence-synthesis",audio:{data:Buffer.from(bytes).toString("base64")},sentence:word(index,text,end),finish_reason:"null"})+
    packet({type:"sentence-end",sentence:word(index,text,end),finish_reason:"null"},3*(index+1));
  const body=segment(0,"你","ID3",900)+segment(1,"好","sample",1700)+packet({finish_reason:"stop",audio:{data:""}},6);
  fetcher.mockResolvedValueOnce(new Response(body));
  const onUsage=vi.fn(),onMarks=vi.fn();
  const bytes=await synthesizeSpeech(channel,{text:"你。好。",voice:id,speed:1.1,onUsage,onMarks});
  expect(JSON.parse(fetcher.mock.calls[0][1].body).input).toMatchObject({rate:1.1,format:"mp3",sample_rate:24000});
  expect(bytes.toString()).toBe("ID3sample");
  expect(onMarks).toHaveBeenCalledWith([[2,900],[4,1700]]);
  expect(onUsage).toHaveBeenCalledExactlyOnceWith(6);
});

it("creates the greeting once, serves only stored samples and releases capacity only after cloud deletion",async()=>{
  fetcher.mockResolvedValueOnce(Response.json({output:{target_model:plus,status:"OK"}})).mockResolvedValueOnce(speech());
  await inspectCosy({...row,state:"training"});
  expect(JSON.parse(fetcher.mock.calls[1][1].body).input.text).toBe(DEFAULT_VOICE_SAMPLE);
  expect(storage.put).toHaveBeenCalledTimes(1);
  storage.getOptional.mockResolvedValue(Buffer.from("ID3stored"));
  expect(await (await inspectCosy(row,true)).text()).toBe("ID3stored");
  expect(fetcher).toHaveBeenCalledTimes(2);
  fetcher.mockResolvedValueOnce(new Response("{}",{status:503}));
  await expect(removeCosy(row)).rejects.toThrow("PERSONAL_VOICE_PROVIDER");
  expect(db.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("deleting");
  fetcher.mockResolvedValueOnce(Response.json({output:{}}));
  await removeCosy({...row,state:"deleting"});
  expect(JSON.parse(fetcher.mock.calls.at(-1)[1].body).input).toEqual({action:"delete_voice",voice_id:speaker});
  expect(db.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("removed");
});

it("recovers an uploaded greeting after interrupted persistence without another paid call",async()=>{
  storage.getOptional.mockResolvedValue(Buffer.from("ID3stored"));
  fetcher.mockResolvedValueOnce(Response.json({output:{target_model:plus,status:"OK"}}));
  await inspectCosy({...row,state:"sampling",updatedAt:new Date(Date.now()-150000)});
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(storage.put).not.toHaveBeenCalled();
  expect(db.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("ready");
});

it("reconciles an unknown registration before removal and retries a lost delete response safely",async()=>{
  const pending={...row,state:"training",speaker:"pending:ltabcdef12"};
  fetcher.mockResolvedValueOnce(Response.json({output:{voice_list:[]}}));
  await expect(removeCosy(pending)).rejects.toThrow("PERSONAL_VOICE_BUSY");
  expect(db.personalVoice.updateMany).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(Response.json({output:{voice_list:[{voice_id:speaker,target_model:plus}]}}))
    .mockResolvedValueOnce(Response.json({code:"BadRequest.ResourceNotExist"},{status:400}));
  await removeCosy({...pending,state:"failed",createdAt:new Date(Date.now()-360000)});
  expect(db.personalVoice.updateMany.mock.calls[0][0].data).toMatchObject({state:"deleting",speaker});
  expect(JSON.parse(fetcher.mock.calls.at(-1)[1].body).input).toEqual({action:"delete_voice",voice_id:speaker});
  expect(db.personalVoice.updateMany.mock.calls.at(-1)[0].data.state).toBe("removed");
});
