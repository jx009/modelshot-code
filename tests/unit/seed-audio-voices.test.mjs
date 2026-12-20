import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {prisma as db} from "../../src/lib/prisma.js";
import {saveReference,referenceSample,referenceChannel,plansStatus,savePlans} from "../../src/lib/domain/studio/voice-plans.js";
import {personalList,removePersonal} from "../../src/lib/domain/studio/personal-voices.js";
import {SEED_AUDIO_MODEL} from "../../src/lib/studio/voice-plans.js";
import {animationVoiceLibrary,speak} from "../../src/lib/domain/studio/animation-sound.js";
import {chooseSpeech,minuteCharge,speechCredits,offerTerms,rateLabel,speechTotal,speechQuote} from "../../src/lib/video/speech-selection.js";
import {videoCostCalls,videoCostReport} from "../../src/lib/domain/studio/video-costs.js";
import {requireAdmin} from "../../src/lib/admin-auth.js";
import {PATCH} from "../../src/app/api/admin/voice-library/route.js";
import {seedSpeech} from "../../src/lib/domain/studio/seed-audio.js";

vi.mock("../../src/lib/admin-auth.js",()=>({requireAdmin:vi.fn()}));
vi.mock("../../src/lib/domain/studio/media-inspect.js",()=>({inspectMediaBytes:vi.fn(async()=>({duration:5,type:"audio",contentType:"audio/mpeg"}))}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:{
  $transaction:vi.fn(),$queryRaw:vi.fn(),systemConfig:{findUnique:vi.fn(),upsert:vi.fn()},
  user:{findUnique:vi.fn()},adminAuditLog:{findUnique:vi.fn(),create:vi.fn()},
  modelProvider:{findMany:vi.fn()},studioToolConfig:{findUnique:vi.fn()},
  personalVoice:{findMany:vi.fn(),findUnique:vi.fn(),findFirst:vi.fn(),count:vi.fn(),create:vi.fn(),updateMany:vi.fn()},
  speechLease:{count:vi.fn(),deleteMany:vi.fn(),create:vi.fn()},speechCapacity:{findUnique:vi.fn(),upsert:vi.fn()},
}}));
const owner="alice",fetcher=vi.fn();
const config={slotCredits:1230,minuteCredits:10,perUser:2,referenceEnabled:true,revision:"",apiKey:"mock-ark-key"};
function recording() {
  const b=Buffer.alloc(320044,7);
  b.write("RIFF");b.writeUInt32LE(320036,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write("data",36);b.writeUInt32LE(320000,40);
  return b.toString("base64");
}
const audio=recording();
let saved,row;
beforeEach(()=>{
  saved=null;row=null;
  vi.stubEnv("ENCRYPTION_KEY_VERSION","1");
  vi.stubEnv("ENCRYPTION_KEY_1","9".repeat(64));
  vi.stubGlobal("fetch",fetcher);
  db.$transaction.mockImplementation(fn=>Array.isArray(fn)?Promise.all(fn):fn(db));
  db.systemConfig.findUnique.mockImplementation(async()=>saved);
  db.systemConfig.upsert.mockImplementation(async({create})=>{saved=create;});
  db.studioToolConfig.findUnique.mockResolvedValue({isEnabled:true});
  db.modelProvider.findMany.mockResolvedValue([]);
  db.personalVoice.findFirst.mockImplementation(async({where})=>where.userId===owner && where.id===row?.id && row?.state==="ready"?row:null);
  db.personalVoice.findUnique.mockImplementation(async()=>row);
  db.personalVoice.findMany.mockImplementation(async()=>row?[row]:[]);
  db.personalVoice.create.mockImplementation(async({data})=>{row=data;return {id:data.id};});
  db.personalVoice.count.mockResolvedValue(0);
  db.personalVoice.updateMany.mockResolvedValue({count:1});
  db.speechLease.count.mockResolvedValue(0);
  db.speechLease.deleteMany.mockResolvedValue({count:1});
  db.speechLease.create.mockResolvedValue({id:"lease"});
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetAllMocks();});
async function setup(){
  await savePlans(db,config);
  const {revision}=await plansStatus();
  const clip={audio,label:"讲解",key:"record-once-001",consent:"reference-v1",revision,credits:0};
  await saveReference(owner,clip);
  const [offer]=await animationVoiceLibrary(owner);
  return {offer,clip,voice:{mode:"library",id:row.id,provider:offer.provider,...offerTerms(offer)}};
}
it("saves voice prices only as root, encrypts the key and rejects stale terms",async()=>{
  const admin={id:"root",status:"active",role:"root"};
  const request=()=>new Request("https://example.test/api/admin/voice-library",{method:"PATCH",
    headers:{"Content-Type":"application/json","Idempotency-Key":"admin-operation-1234"},
    body:JSON.stringify({...config,reason:"enable plans"})});
  requireAdmin.mockResolvedValueOnce({response:new Response("",{status:403})}).mockResolvedValue({user:admin});
  db.user.findUnique.mockResolvedValue(admin);
  expect((await PATCH(request())).status).toBe(403);
  await expect(savePlans(db,{...config,apiKey:""})).rejects.toThrow("VOICE_NOT_CONFIGURED");
  expect((await PATCH(request())).status).toBe(200);
  const state=await plansStatus();
  expect(state).toMatchObject({slotCredits:1230,minuteCredits:10,configured:true});
  expect(JSON.stringify([saved,state,db.adminAuditLog.create.mock.calls])).not.toContain(config.apiKey);
  await expect(savePlans(db,config)).rejects.toThrow("PROVIDER_CONFIGURATION_CHANGED");
  expect(fetcher).not.toHaveBeenCalled();
});
it("stores the owner's private voice free without a vendor call and deletes its encrypted recording",async()=>{
  const {offer,voice,clip}=await setup();
  await saveReference(owner,clip);
  expect(db.personalVoice.create).toHaveBeenCalledTimes(1);
  expect(row.referenceEnc.startsWith("vault:")).toBe(true);
  expect(row.referenceEnc).not.toContain(audio.slice(0,40));
  expect(chooseSpeech({mode:"auto"},[offer])).toEqual({mode:"auto"});
  const list=await personalList(owner,null);
  expect(list.plans.reference.rate).toBe(10);
  expect(JSON.stringify([list,offer])).not.toMatch(/vault:|mock-ark-key|referenceEnc/);
  const sample=await referenceSample(owner,row.id);
  expect(sample.headers.get("Content-Type")).toBe("audio/wav");
  expect(Buffer.from(await sample.arrayBuffer()).toString("base64")).toBe(audio);
  await expect(referenceSample("other",row.id)).rejects.toThrow("PERSONAL_VOICE_MISSING");
  await expect(referenceChannel(voice,"other")).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  await expect(referenceChannel({...voice,meter:{unit:"minutes",rate:1}},owner)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  await expect(saveReference(owner,{...clip,revision:"old"})).rejects.toThrow("PERSONAL_VOICE_CHANGED");
  await removePersonal(owner,row.id);
  expect(db.personalVoice.updateMany.mock.calls[0][0]).toMatchObject({where:{userId:owner},data:{state:"removed",referenceEnc:null}});
  expect(fetcher).not.toHaveBeenCalled();
});
const url="https://ark-acg-cn-beijing.tos-cn-beijing.volces.com/test.mp3?private=signed";
const result={id:"cg-mock",output_format:"mp3",content:{audios:[{url}]},usage:{duration_ms:6250,final_duration_ms:5000}};
it("sends one voice reference and narration, settles original time and uses playback duration for synchronization",async()=>{
  const {voice}=await setup();
  fetcher.mockResolvedValueOnce(Response.json(result)).mockResolvedValueOnce(new Response("ID3sample"));
  const narration="发出第三次握手的 ACK。服务器的 SYN 占用了序号 500。";
  const take=await speak({narration,duration:5},{...voice,speed:1.25},30000,2,owner,vi.fn());
  expect(take).toMatchObject({duration:5,billedMs:6250,fixedCost:2,model:SEED_AUDIO_MODEL,requestId:"cg-mock"});
  expect(fetcher).toHaveBeenCalledTimes(2);
  const [endpoint,req]=fetcher.mock.calls[0];
  expect(endpoint).toBe("https://ark.cn-beijing.volces.com/api/v3/contents/generations");
  expect(req.headers.Authorization).toBe("Bearer "+config.apiKey);
  const body=JSON.parse(req.body);
  expect(body.audio_config.speech_rate).toBe(25);
  expect(body.content).toEqual([{type:"text",text:expect.stringContaining(narration)},
    {type:"audio_url",role:"reference_audio",audio_url:{url:"data:audio/wav;base64,"+audio}}]);
  expect(fetcher.mock.calls[1][1]).not.toHaveProperty("headers");
  expect(JSON.stringify(take)).not.toContain("private=signed");
});
it("rejects missing usage, foreign download URLs and disabled reference voices without a fallback",async()=>{
  const {voice}=await setup();
  const channel=await referenceChannel(voice,owner);
  for (const data of [{...result,usage:{}},{...result,content:{audios:[{url:"https://other.example/a.mp3"}]}}]) {
    fetcher.mockResolvedValueOnce(Response.json(data));
    await expect(seedSpeech(channel,{text:"你好",voice:voice.id})).rejects.toThrow("VOICE_RESULT_INVALID");
  }
  await savePlans(db,{...config,apiKey:"",referenceEnabled:false,revision:(await plansStatus()).revision});
  expect(await animationVoiceLibrary(owner)).toEqual([]);
  await expect(referenceChannel(voice,owner)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("keeps reference voice quotes valid across unrelated slot edits, but rejects a rate change",async()=>{
  const {voice}=await setup();
  await savePlans(db,{...config,apiKey:"",slotCredits:450,revision:(await plansStatus()).revision});
  expect((await referenceChannel(voice,owner)).model).toBe(SEED_AUDIO_MODEL);
  await savePlans(db,{...config,apiKey:"",minuteCredits:30,revision:(await plansStatus()).revision});
  await expect(referenceChannel(voice,owner)).rejects.toThrow("ANIMATION_LIBRARY_CHANGED");
  expect(fetcher).not.toHaveBeenCalled();
});
it("rounds minutes across shots once per run and reports raw supplier cost independently",()=>{
  const voice={cost:60,meter:{unit:"minutes",rate:10}},text="这是一段测试配音。".repeat(20);
  let prior,credits=0;
  for(let i=0;i<8;i++) {
    const charge=minuteCharge(voice,7500,prior,"r");
    prior=charge.meter;credits+=charge.credits;
  }
  expect(credits).toBe(10);
  expect(minuteCharge(voice,100,prior,"r").credits).toBe(1);
  expect(minuteCharge(voice,7500,prior,"r2").credits).toBe(2);
  const first=minuteCharge(voice,1000,null,"r");
  expect(speechCredits(voice,"你好",undefined,first.meter,"r")).toBe(0);
  expect(speechCredits(voice,"你好",undefined,first.meter,"r2")).toBe(1);
  expect(speechCredits(voice,"你好",90)).toBe(15);
  expect(speechTotal(voice,[{narration:"你好"},{narration:"你好"},{narration:""}])).toBe(1);
  expect(speechQuote(voice,1,true)).toBe("预计 1 积分");
  expect(speechQuote({cost:2},2,true)).toBe("最多 2 积分");
  expect(speechCredits(voice,text,90)).toBe(15);
  expect(rateLabel(voice,true)).toBe("10 积分 / 分钟");
  const calls=videoCostCalls([{id:"e",stage:"voice",model:SEED_AUDIO_MODEL,audioMs:90000,units:30}],[],[]);
  expect(videoCostReport(calls).micros).toBe(1500000);
});
