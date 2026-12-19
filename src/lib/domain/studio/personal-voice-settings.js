import {createHash,randomUUID} from "node:crypto";
import {AppError} from "../../http.js";
import {prisma} from "../../prisma.js";
import {selectedSpeech} from "../../studio/doubao-speech.js";
import {speechPublished} from "./speech-proof.js";
import {customPrefix,validSlot} from "./personal-voice-provider.js";

// Keep billing consent and prepaid inventory separate from TTS quotes. A
// channel switch must never transfer slots or opt another application in.
const settingsKey=(name,protocol)=>`video.voice.clone:${protocol}:${name}`;
const supported=options=>["volc","volc3"].includes(options?.protocol) && !options.appId;
const publicSlot=(options,id)=>options.voices?.some(voice=>voice.id===id);

function readSettings(value) {
  let cfg;
  try {cfg=JSON.parse(value);} catch {return null;}
  if (!["off","prepaid","postpaid"].includes(cfg?.mode) || !Array.isArray(cfg.slots) ||
      !cfg.slots.every(validSlot) || !Number.isInteger(cfg.limit) || cfg.limit<1 || cfg.limit>1000000 ||
      typeof cfg.revision!=="string" || !cfg.revision || cfg.revision.length>128) return null;
  return cfg;
}

export async function voiceSettings(name,options,db=prisma) {
  const off={mode:"off",slots:[],limit:1,revision:"",legacy:false};
  if (!name || !supported(options)) return off;
  const key=settingsKey(name,options.protocol);
  const row=await db.systemConfig.findUnique({where:{key},select:{value:true}});
  if (row) {
    // Never reactivate the legacy pool or break the public library on bad data.
    const cfg=readSettings(row.value);
    if (!cfg) return {...off,invalid:true};
    const slots=cfg.slots.filter(slot=>!publicSlot(options,slot));
    return {mode:cfg.mode,slots,limit:cfg.limit,revision:cfg.revision,legacy:false};
  }
  // Upgrade existing deployments in place on the first explicit admin save.
  const ids=name===process.env.PERSONAL_VOICE_PROVIDER?.trim() ? process.env.PERSONAL_VOICE_SLOTS || "" : "";
  const slots=[...new Set(ids.split(",").map(s=>s.trim()).filter(s=>validSlot(s) && !publicSlot(options,s)))];
  const revision=createHash("sha256").update(JSON.stringify([key,slots])).digest("hex");
  return {...off,mode:slots.length?"prepaid":"off",slots,revision,legacy:!!slots.length};
}

export async function lockVoiceReservations(tx) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('personal-voice:reserve',0))::text`;
}

export async function saveVoiceSettings(tx,input) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config',0))::text`;
  const row=await tx.modelProvider.findUnique({where:{id:input.id}});
  const config=JSON.parse(row?.config || "{}");
  const options=config.voiceOptions;
  if (!row?.isActive || !selectedSpeech(config) || !supported(options) || row.updatedAt.toISOString()!==input.channelRevision) {
    throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
  }
  if (input.mode!=="off" && (!config.apiKeyEnc || !speechPublished(row.kind,config) || options.rollout===0 ||
      (await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false)) {
    throw new AppError("VOICE_NOT_CONFIGURED",409);
  }
  await lockVoiceReservations(tx);
  const current=await voiceSettings(row.name,options,tx);
  if (current.invalid || input.revision!==current.revision) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
  if (input.mode==="postpaid" && !input.confirmCharges) throw new AppError("PERSONAL_VOICE_CONFIRM",422);
  if (input.slots.some(id=>!validSlot(id) || publicSlot(options,id)) || (input.mode!=="prepaid" && input.slots.length)) {
    throw new AppError("PERSONAL_VOICE_SLOTS_INVALID",422);
  }
  const slots=[...new Set([...current.slots,...input.slots])];
  if (input.mode==="prepaid" && !slots.length) throw new AppError("PERSONAL_VOICE_SLOTS_INVALID",422);
  const key=settingsKey(row.name,options.protocol);
  const limit=input.mode==="postpaid" ? input.limit : current.limit;
  const value=JSON.stringify({revision:randomUUID(),mode:input.mode,slots,limit});
  await tx.systemConfig.upsert({where:{key},create:{key,value},update:{value}});
  return {audit:{id:row.id,protocol:options.protocol,mode:input.mode,previous:current.mode,limit,slots:slots.length}};
}

export function customUsage(db,name,protocol) {
  return db.personalVoice.count({where:{provider:name,protocol,speaker:{startsWith:customPrefix},state:{not:"failed"}}});
}

// Only counts and the edit revision cross the admin API boundary.
export async function personalVoiceStatus(name,options) {
  const settings=await voiceSettings(name,options);
  const {mode,slots,limit,revision,legacy}=settings;
  const status={mode,limit,revision,imported:legacy,invalid:!!settings.invalid,legacyAuth:!!options?.appId,prepaid:slots.length,
    total:mode==="postpaid"?limit:slots.length,free:null};
  if (mode==="off") return status;
  try {
    const reserved=mode==="postpaid" ? await customUsage(prisma,name,options.protocol)
      : await prisma.personalVoice.count({where:{speaker:{in:slots}}});
    status.free=Math.max(0,status.total-reserved);
  } catch {
    // A pending personal-voice migration must not block the regular library.
    return status;
  }
  return status;
}
