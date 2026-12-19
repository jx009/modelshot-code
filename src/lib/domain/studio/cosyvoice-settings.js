import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";
import {prisma} from "../../prisma.js";
import {decryptSecret,encryptSecret} from "../../crypto.js";
import {AppError} from "../../http.js";
import {COSY_MODELS,cosyModel,cosyProvider} from "../../studio/cosyvoice.js";
import {lockVoiceReservations} from "./personal-voice-settings.js";
import {listCosyVoices} from "./cosyvoice-api.js";

const key="video.voice.cosyvoice";
const defaults={mode:"volc",model:COSY_MODELS[0],workspace:"",revision:"",limit:1000,perUser:1,daily:3,credits:1};
const fields={
  mode:z.enum(["volc","aliyun","paused"]),model:z.enum(COSY_MODELS),
  workspace:z.union([z.literal(""),z.string().regex(/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/)]),
  revision:z.string().max(64),limit:z.number().int().min(1).max(1000),
  perUser:z.number().int().min(1).max(1000),daily:z.number().int().min(1).max(100),
  credits:z.number().int().min(0).max(1000000),
};
export const cosyInput=z.object({...fields,apiKey:z.string().trim().max(512).regex(/^[!-~]*$/)}).strict();
const stored=z.object({...fields,apiKeyEnc:z.string().optional()}).strict();
export const cosyActive={protocol:"cosyvoice",state:{not:"removed"}};

export async function cosySettings(db=prisma) {
  const row=await db.systemConfig.findUnique({where:{key}});
  if (!row) return defaults;
  try {return stored.parse(JSON.parse(row.value));}
  catch {return {...defaults,mode:"paused",invalid:true};}
}

export async function cosyStatus() {
  const {apiKeyEnc,...settings}=await cosySettings();
  const used=await prisma.personalVoice.count({where:cosyActive}).catch(()=>null);
  return {...settings,configured:!!apiKeyEnc,used};
}

export function cosyCredentials(config) {
  if (config.apiKeyEnc && config.workspace) {
    try {return {workspace:config.workspace,apiKey:decryptSecret(config.apiKeyEnc)};}
    catch { /* Do not expose vault details. */ }
  }
  throw new AppError("VOICE_NOT_CONFIGURED",503);
}

function checkRevision(current,input) {
  if (current.invalid || current.revision!==input.revision) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
  if (input.workspace!==current.workspace && !input.apiKey) throw new AppError("VOICE_NOT_CONFIGURED",422);
}

// An explicit admin probe only lists voices. Return counts, never voice IDs
// or private recordings. Configuration reads and catalog reads stay local.
export async function probeCosy(input) {
  const config=await cosySettings();
  checkRevision(config,input);
  if (!input.workspace) throw new AppError("VOICE_NOT_CONFIGURED",422);
  const credentials=input.apiKey?input:cosyCredentials(config);
  const ids=new Set();
  for (let page=0;page<10;page++) {
    const list=await listCosyVoices(credentials,"",page);
    for (const item of list) if (item.voice_id) ids.add(item.voice_id);
    if (list.length<100) break;
  }
  return {count:ids.size};
}

export async function saveCosySettings(tx,input) {
  await lockVoiceReservations(tx);
  const current=await cosySettings(tx);
  checkRevision(current,input);
  const {apiKey,...values}=cosyInput.strip().parse(input);
  if (current.workspace!==values.workspace && await tx.personalVoice.count({where:cosyActive})) {
    throw new AppError("PERSONAL_VOICE_WORKSPACE_BOUND",409);
  }
  const apiKeyEnc=apiKey?encryptSecret(apiKey):current.apiKeyEnc;
  if ((apiKeyEnc || values.mode==="aliyun") && !(values.workspace && apiKeyEnc)) throw new AppError("VOICE_NOT_CONFIGURED",422);
  if (values.mode==="aliyun" && (await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) {
    throw new AppError("VOICE_NOT_CONFIGURED",422);
  }
  const revision=randomUUID();
  const value=JSON.stringify({...values,revision,apiKeyEnc});
  await tx.systemConfig.upsert({where:{key},create:{key,value},update:{value}});
  return {audit:{...values,revision,keyUpdated:!!apiKey}};
}

function offer(config,model,voices) {
  const provider=cosyProvider(model);
  // New enrollment target changes must not invalidate older voices or
  // pending jobs. Bind billing terms to the actual model and workspace.
  const quote=createHash("sha256").update(JSON.stringify([provider,config.workspace,config.credits])).digest("hex");
  return {provider,quote,cost:config.credits,managed:true,personalOnly:true,label:"我的音色",
    speed:true,textLimit:400,language:"zh-CN",voices};
}

export async function cosyOffers(userId) {
  if (!userId) return [];
  const config=await cosySettings();
  if (!config.apiKeyEnc) return [];
  const rows=await prisma.personalVoice.findMany({where:{userId,protocol:"cosyvoice",state:"ready"},
    orderBy:{createdAt:"desc"},select:{id:true,label:true,provider:true}});
  return COSY_MODELS.flatMap(model=>{
    const voices=rows.filter(v=>v.provider===cosyProvider(model)).map(({id,label})=>({id,label,personal:true,
      sample:"/api/animation/personal-voices?sample="+encodeURIComponent(id)}));
    return voices.length?[offer(config,model,voices)]:[];
  });
}

export async function cosyChannel(voice,userId) {
  const model=cosyModel(voice.provider);
  const changed=()=>new AppError("ANIMATION_LIBRARY_CHANGED",409);
  if (!userId || !model || !voice.id?.startsWith("pv:") || voice.meter || voice.backup) throw changed();
  const config=await cosySettings();
  const terms=offer(config,model,[]);
  if (terms.cost!==voice.cost || terms.quote!==voice.quote ||
    (await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw changed();
  const personalVoice=await prisma.personalVoice.findFirst({
    where:{id:voice.id,userId,protocol:"cosyvoice",provider:voice.provider,state:"ready"},
    select:{id:true,speaker:true},
  });
  if (!personalVoice) throw changed();
  return {...cosyCredentials(config),personalVoice,name:voice.provider,model,creditCost:terms.cost,
    voiceOptions:{protocol:"cosyvoice",speed:true,textLimit:400}};
}
