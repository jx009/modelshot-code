import {createHash} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {privateDemo,validSlot,voiceRequest,checkRecording} from "./personal-voice-provider.js";

const missing=()=>new AppError("PERSONAL_VOICE_MISSING",404);
const publicFields={id:true,label:true,state:true};
const pending=["training","submitting"];
const providerName=()=>process.env.PERSONAL_VOICE_PROVIDER?.trim();

export function personalPool(name,options) {
  if (!name || name!==providerName() || !["volc","volc3"].includes(options?.protocol) || options.appId) return [];
  const slots=(process.env.PERSONAL_VOICE_SLOTS || "").split(",").map(s=>s.trim()).filter(validSlot);
  return [...new Set(slots)].filter(s=>!options.voices.some(v=>v.id===s));
}

function scope(userId,channel) {
  return {userId,provider:channel.name,protocol:channel.voiceOptions.protocol,
    speaker:{in:personalPool(channel.name,channel.voiceOptions)}};
}

export async function includePersonalVoices(offer,userId,voiceOptions) {
  if (!userId || !personalPool(offer.provider,voiceOptions).length) return;
  const rows=await prisma.personalVoice.findMany({
    where:{...scope(userId,{name:offer.provider,voiceOptions}),state:"ready"},
    select:publicFields,orderBy:{createdAt:"desc"},
  });
  // Keep platform defaults intact, including for automatic language selection.
  offer.voices.push(...rows.map(({id,label})=>({id,label,personal:true,
    sample:"/api/animation/personal-voices?sample="+encodeURIComponent(id)})));
}

export async function bindPersonal(channel,userId,id) {
  if (!userId) throw missing();
  const personalVoice=await prisma.personalVoice.findFirst({
    where:{...scope(userId,channel),id,state:"ready"},select:{id:true,speaker:true},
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

export async function personalList(userId,channel) {
  const slots=channel?personalPool(channel.name,channel.voiceOptions):[];
  const items=await prisma.personalVoice.findMany({
    where:{userId,state:{not:"removed"}},select:{...publicFields,speaker:true,provider:true,protocol:true},orderBy:{createdAt:"desc"},
  });
  const voices=items.map(({id,label,state,speaker,provider,protocol})=>({id,label,state:
    slots.includes(speaker) && channel.name===provider && channel.voiceOptions.protocol===protocol?state:"inactive"}));
  const reason=!slots.length?"disabled":voices.some(v=>pending.includes(v.state))?"busy":
    await freeSlot(prisma,slots)?null:"full";
  return {voices,reason};
}

export async function enrollVoice(userId,channel,input) {
  if (!channel) throw new AppError("PERSONAL_VOICE_DISABLED",409);
  checkRecording(input.audio);
  const slots=personalPool(channel.name,channel.voiceOptions);
  const id="pv:"+createHash("sha256").update(JSON.stringify([userId,input.key])).digest("hex").slice(0,40);
  // Serialize only the short local reservation, never the upstream request.
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('personal-voice:reserve',0))::text`;
    if (await tx.personalVoice.findUnique({where:{id},select:{id:true}})) return null;
    if (await tx.personalVoice.count({where:{...scope(userId,channel),state:{in:pending}}})) throw new AppError("PERSONAL_VOICE_BUSY",409);
    const speaker=await freeSlot(tx,slots);
    if (!speaker) throw new AppError("PERSONAL_VOICE_FULL",409);
    return tx.personalVoice.create({data:{id,userId,provider:channel.name,protocol:channel.voiceOptions.protocol,
      speaker,label:input.label,consentVersion:input.consent,state:"submitting"}});
  });
  if (!row) return;
  let state="failed",submitted=false;
  try {
    // Refuse to overwrite any voice previously registered outside this app.
    const before=await voiceRequest(channel,row.speaker).catch(async()=>{
      // No audio was dispatched. A transient lookup failure is safe to retry.
      await prisma.personalVoice.deleteMany({where:{id,userId,state:"submitting"}});
      throw new AppError("PERSONAL_VOICE_PROVIDER",502);
    });
    if (!before.unused) throw new AppError("PERSONAL_VOICE_FULL",409);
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
  const where={...scope(userId,channel),id,state:sample?"ready":{in:pending}};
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
  const result=await prisma.personalVoice.updateMany({where:{id,userId,state:{not:"removed"}},data:{state:"removed",label:""}});
  if (!result.count) throw missing();
}
