import {createHash,randomUUID} from "node:crypto";
import {z} from "zod";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {encryptSecret,decryptSecret} from "../../crypto.js";
import {REFERENCE_PROVIDER,SEED_AUDIO_MODEL,REFERENCE_CONSENT} from "../../studio/voice-plans.js";
import {checkRecording} from "./personal-voice-provider.js";
import {lockVoiceReservations} from "./personal-voice-settings.js";

const key="video.voice.plans";
const defaults={revision:"",slotCredits:null,referenceEnabled:false,minuteCredits:10,perUser:3};
const fields={
  revision:z.string().max(64),slotCredits:z.number().int().min(1).max(1000000).nullable(),
  referenceEnabled:z.boolean(),minuteCredits:z.number().int().min(1).max(100000),
  perUser:z.number().int().min(1).max(100),
};
const stored=z.object({...fields,apiKeyEnc:z.string().optional()}).strict();
export const plansInput=z.object({...fields,apiKey:z.string().trim().max(512).regex(/^[!-~]*$/)}).strict();
const changed=()=>new AppError("PERSONAL_VOICE_CHANGED",409);
const active={protocol:"seed-audio",provider:REFERENCE_PROVIDER,state:"ready"};
export const voiceIdFor=(userId,requestKey)=>"pv:"+createHash("sha256").update(JSON.stringify([userId,requestKey])).digest("hex").slice(0,40);

export async function voicePlans(db=prisma) {
  const row=await db.systemConfig.findUnique({where:{key}});
  if (!row) return defaults;
  try {return stored.parse(JSON.parse(row.value));}
  catch {return {...defaults,invalid:true};}
}
export async function plansStatus() {
  const {apiKeyEnc,...settings}=await voicePlans();
  return {...settings,configured:!!apiKeyEnc};
}
export async function savePlans(tx,input) {
  await lockVoiceReservations(tx);
  const current=await voicePlans(tx);
  if (current.invalid || input.revision!==current.revision) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
  const {apiKey,...values}=plansInput.strip().parse(input);
  const apiKeyEnc=apiKey?encryptSecret(apiKey):current.apiKeyEnc;
  if (values.referenceEnabled && (!apiKeyEnc ||
    (await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false)) throw new AppError("VOICE_NOT_CONFIGURED",422);
  const revision=randomUUID();
  const value=JSON.stringify({...values,revision,apiKeyEnc});
  await tx.systemConfig.upsert({where:{key},create:{key,value},update:{value}});
  return {audit:{...values,revision,keyUpdated:!!apiKey}};
}

export function slotQuote(config,channel,settings) {
  if (!channel || !config.slotCredits || settings.mode==="off") return null;
  const quote=createHash("sha256").update(JSON.stringify([config.revision,config.slotCredits,
    channel.name,channel.updatedAt,settings.revision])).digest("hex");
  return {quote,credits:config.slotCredits,cost:channel.creditCost,meter:channel.voiceOptions.meter,
    postpaid:settings.mode==="postpaid"};
}
export function referenceEnabled(config) {
  return !!(config.referenceEnabled && config.apiKeyEnc);
}

export async function saveReference(userId,input) {
  checkRecording(input.audio);
  const id=voiceIdFor(userId,input.key);
  const referenceEnc=encryptSecret(JSON.stringify({userId,id,audio:input.audio}));
  await prisma.$transaction(async tx=>{
    await lockVoiceReservations(tx);
    const config=await voicePlans(tx);
    if (!referenceEnabled(config) || config.revision!==input.revision || input.consent!==REFERENCE_CONSENT ||
        (await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw changed();
    const old=await tx.personalVoice.findUnique({where:{id},select:{protocol:true}});
    if (old) {
      if (old.protocol!=="seed-audio") throw changed();
      return;
    }
    if (await tx.personalVoice.count({where:{userId,...active}})>=config.perUser) throw new AppError("PERSONAL_VOICE_LIMIT",409);
    await tx.personalVoice.create({data:{...active,userId,id,speaker:"reference:"+id,label:input.label,
      referenceEnc,consentVersion:input.consent},select:{id:true}});
  });
}

async function readReference(userId,id) {
  const row=await prisma.personalVoice.findFirst({where:{...active,userId,id},select:{referenceEnc:true}});
  if (!row?.referenceEnc) throw new AppError("PERSONAL_VOICE_MISSING",404);
  try {
    const clip=JSON.parse(decryptSecret(row.referenceEnc));
    if (clip.userId===userId && clip.id===id && clip.audio) return clip.audio;
  } catch { /* Do not include recording details in an error. */ }
  throw new AppError("PERSONAL_VOICE_MISSING",404);
}
export async function referenceSample(userId,id) {
  const bytes=Buffer.from(await readReference(userId,id),"base64");
  return new Response(bytes,{headers:{"Content-Type":"audio/wav","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}

function terms(config) {
  const rate=config.minuteCredits;
  const quote=createHash("sha256").update(JSON.stringify([SEED_AUDIO_MODEL,rate])).digest("hex");
  return {provider:REFERENCE_PROVIDER,quote,cost:rate*6,meter:{unit:"minutes",rate}};
}
export async function referenceOffers(userId) {
  if (!userId) return [];
  const config=await voicePlans();
  if (!referenceEnabled(config)) return [];
  const rows=await prisma.personalVoice.findMany({where:{...active,userId},select:{id:true,label:true},orderBy:{createdAt:"desc"}});
  if (!rows.length) return [];
  return [{...terms(config),managed:true,personalOnly:true,label:"按分钟配音",speed:true,textLimit:400,language:"zh-CN",
    voices:rows.map(({id,label})=>({id,label,personal:true,sample:"/api/animation/personal-voices?sample="+encodeURIComponent(id)}))}];
}

export async function referenceChannel(voice,userId) {
  const config=await voicePlans(),offer=terms(config);
  if (!userId || !referenceEnabled(config) || !voice.id?.startsWith("pv:") || voice.provider!==offer.provider ||
      voice.quote!==offer.quote || voice.cost!==offer.cost || voice.meter?.unit!=="minutes" ||
      voice.meter.rate!==offer.meter.rate || voice.backup ||
      (await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false ||
      !await prisma.personalVoice.findFirst({where:{...active,id:voice.id,userId},select:{id:true}})) {
    throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  }
  return {name:offer.provider,model:SEED_AUDIO_MODEL,apiKey:decryptSecret(config.apiKeyEnc),
    voiceOptions:{protocol:"seed-audio",textLimit:400,speed:true,timeout:135},
    personalVoice:{id:voice.id,recording:()=>readReference(userId,voice.id)}};
}
