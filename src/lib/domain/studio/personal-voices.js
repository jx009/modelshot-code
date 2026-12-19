import {createHash} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {privateDemo,customPrefix,customSpeaker,newSpeaker,voiceRequest,checkRecording} from "./personal-voice-provider.js";
import {voiceSettings,lockVoiceReservations,customUsage} from "./personal-voice-settings.js";
import {cosySettings} from "./cosyvoice-settings.js";
import {cosyAvailability} from "./cosyvoice-personal.js";

const missing=()=>new AppError("PERSONAL_VOICE_MISSING",404);
const publicFields={id:true,label:true,state:true};
const pending=["training","submitting"];
function scope(userId,channel,settings) {
  const {slots,mode}=settings;
  const prepaid={speaker:{in:mode==="off"?[]:slots}};
  const filter=mode==="postpaid" ? {OR:[prepaid,{speaker:{startsWith:customPrefix}}]} : prepaid;
  return {userId,provider:channel.name,protocol:channel.voiceOptions.protocol,...filter};
}

export async function includePersonalVoices(offer,userId,voiceOptions) {
  if (!userId) return;
  const settings=await voiceSettings(offer.provider,voiceOptions);
  if (settings.mode==="off") return;
  const rows=await prisma.personalVoice.findMany({
    where:{...scope(userId,{name:offer.provider,voiceOptions},settings),state:"ready"},
    select:publicFields,orderBy:{createdAt:"desc"},
  });
  // Keep platform defaults intact, including for automatic language selection.
  offer.voices.push(...rows.map(({id,label})=>({id,label,personal:true,
    sample:"/api/animation/personal-voices?sample="+encodeURIComponent(id)})));
}

export async function bindPersonal(channel,userId,id,options=channel.voiceOptions) {
  if (!userId) throw missing();
  const settings=await voiceSettings(channel.name,options);
  if (settings.mode==="off") throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  const personalVoice=await prisma.personalVoice.findFirst({
    where:{...scope(userId,channel,settings),id,state:"ready"},select:{id:true,speaker:true},
  });
  if (!personalVoice) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  return {...channel,personalVoice};
}

async function freeSlot(db,slots) {
  if (!slots.length) return null;
  const used=await db.personalVoice.findMany({where:{speaker:{in:slots}},select:{speaker:true}});
  const taken=new Set(used.map(v=>v.speaker));
  return slots.find(s=>!taken.has(s));
}

async function availableSpeaker(db,channel,settings,reserve=false) {
  if (settings.mode==="postpaid") {
    const used=await customUsage(db,channel.name,channel.voiceOptions.protocol);
    return used<settings.limit && (reserve ? newSpeaker() : true);
  }
  return settings.mode==="prepaid" ? freeSlot(db,settings.slots) : null;
}

export async function personalList(userId,channel,cosy,toolEnabled=true) {
  const settings=channel?await voiceSettings(channel.name,channel.voiceOptions):{mode:"off"};
  const items=await prisma.personalVoice.findMany({
    where:{userId,state:{not:"removed"},label:{not:""}},select:{...publicFields,speaker:true,provider:true,protocol:true},orderBy:{createdAt:"desc"},
  });
  const enabled=settings.mode!=="off";
  const voices=items.map(({id,label,state,speaker,provider,protocol})=>{
    if (protocol==="cosyvoice") return {id,label,cloudRemoval:true,
      state:!cosy?.apiKeyEnc || !toolEnabled?"inactive":state};
    const matches=enabled && channel.name===provider && channel.voiceOptions.protocol===protocol &&
      (settings.slots.includes(speaker) || (settings.mode==="postpaid" && customSpeaker(speaker)));
    return {id,label,state:matches?state:"inactive"};
  });
  if (cosy && cosy.mode!=="volc") {
    const reason=toolEnabled?await cosyAvailability(prisma,userId,cosy):"disabled";
    return {voices,reason,aliyun:cosy.mode==="aliyun",revision:cosy.revision};
  }
  const reason=!enabled?"disabled":voices.some(v=>pending.includes(v.state))?"busy":
    await availableSpeaker(prisma,channel,settings)?null:"full";
  return {voices,reason};
}

export async function enrollVoice(userId,channel,input) {
  if (!channel) throw new AppError("PERSONAL_VOICE_DISABLED",409);
  checkRecording(input.audio);
  const id="pv:"+createHash("sha256").update(JSON.stringify([userId,input.key])).digest("hex").slice(0,40);
  // Serialize only the short local reservation, never the upstream request.
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config',0))::text`;
    await lockVoiceReservations(tx);
    if ((await cosySettings(tx)).mode!=="volc") throw new AppError("PERSONAL_VOICE_CHANGED",409);
    if (await tx.personalVoice.findUnique({where:{id},select:{id:true}})) return null;
    const current=await tx.modelProvider.findUnique({where:{name:channel.name},select:{isActive:true,updatedAt:true}});
    if (!current?.isActive || !channel.updatedAt || current.updatedAt.getTime()!==channel.updatedAt.getTime() ||
        (await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) {
      throw new AppError("PERSONAL_VOICE_DISABLED",409);
    }
    const settings=await voiceSettings(channel.name,channel.voiceOptions,tx);
    if (settings.mode==="off") throw new AppError("PERSONAL_VOICE_DISABLED",409);
    if (await tx.personalVoice.count({where:{...scope(userId,channel,settings),state:{in:pending}}})) throw new AppError("PERSONAL_VOICE_BUSY",409);
    const speaker=await availableSpeaker(tx,channel,settings,true);
    if (!speaker) throw new AppError("PERSONAL_VOICE_FULL",409);
    if (input.consent!=="self-v1") throw new AppError("PERSONAL_VOICE_CHANGED",409);
    return tx.personalVoice.create({data:{id,userId,provider:channel.name,protocol:channel.voiceOptions.protocol,
      speaker,label:input.label,consentVersion:input.consent,state:"submitting"}});
  });
  if (!row) return;
  let state="failed",submitted=false;
  try {
    // Prepaid slots exist upstream already. A fresh custom ID only comes
    // into existence on registration, so there is nothing to look up yet.
    if (!customSpeaker(row.speaker)) {
      const before=await voiceRequest(channel,row.speaker).catch(async()=>{
        await prisma.personalVoice.deleteMany({where:{id,userId,state:"submitting"}});
        throw new AppError("PERSONAL_VOICE_PROVIDER",502);
      });
      if (!before.unused) throw new AppError("PERSONAL_VOICE_FULL",409);
    }
    // The owner may have withdrawn the request during the lookup.
    if (!await prisma.personalVoice.findFirst({where:{id,userId,state:"submitting"},select:{id:true}})) return;
    submitted=true;
    ({state}=await voiceRequest(channel,row.speaker,input));
  } catch (error) {
    // If submission timed out the vendor may still have accepted it. Only
    // reconcile by querying the same slot. Never submit the audio twice.
    if (submitted) state="training";
    else throw error;
  } finally {
    await prisma.personalVoice.updateMany({where:{id,userId,state:"submitting"},data:{state}});
  }
}

export async function inspectPersonal(userId,channel,id,sample=false) {
  if (!channel) throw missing();
  const settings=await voiceSettings(channel.name,channel.voiceOptions);
  const where={...scope(userId,channel,settings),id,state:sample?"ready":{in:pending}};
  const row=await prisma.personalVoice.findFirst({where});
  if (!row) throw missing();
  if (row.state==="submitting" && Date.now()-row.createdAt.getTime()<90000) return;
  if (row.state==="submitting") { // Never adopt an unconfirmed external speaker after a crash.
    await prisma.personalVoice.updateMany({where,data:{state:"failed"}});
    return;
  }
  const result=await voiceRequest(channel,row.speaker);
  if (sample) {
    if (result.state!=="ready") throw missing();
    return privateDemo(result.demo);
  }
  if (result.unused && Date.now()-row.createdAt.getTime()<90000) return;
  await prisma.personalVoice.updateMany({where,data:{state:result.state}});
}

export async function removePersonal(userId,id) {
  // Retire the slot locally. Releasing it immediately could expose an older
  // speaker to another account. Provider-side erasure is a separate operation.
  const result=await prisma.personalVoice.updateMany({where:{id,userId,state:{in:[...pending,"ready"]}},data:{state:"removed",label:""}});
  if (result.count) return;
  // Dismissing a failed attempt must not turn it into a billable reservation.
  const failed=await prisma.personalVoice.updateMany({where:{id,userId,state:"failed",label:{not:""}},data:{label:""}});
  if (!failed.count) throw missing();
}
