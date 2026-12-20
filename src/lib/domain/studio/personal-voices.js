import {randomUUID} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {privateDemo,customPrefix,customSpeaker,newSpeaker,voiceRequest,checkRecording} from "./personal-voice-provider.js";
import {voiceSettings,lockVoiceReservations,customUsage} from "./personal-voice-settings.js";
import {lockUser} from "../billing/ledger.js";
import {debitAnimation} from "./animation-debit.js";
import {SLOT_CONSENT} from "../../studio/voice-plans.js";
import {voicePlans,slotQuote,referenceEnabled,voiceIdFor} from "./voice-plans.js";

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

export async function personalList(userId,channel,toolEnabled=true) {
  const config=await voicePlans();
  const settings=channel?await voiceSettings(channel.name,channel.voiceOptions):{mode:"off"};
  const items=await prisma.personalVoice.findMany({
    where:{userId,state:{not:"removed"},label:{not:""}},select:{...publicFields,speaker:true,provider:true,protocol:true,consentVersion:true},orderBy:{createdAt:"desc"},
  });
  const enabled=settings.mode!=="off";
  const reference=toolEnabled && referenceEnabled(config);
  const voices=items.map(({id,label,state,speaker,provider,protocol,consentVersion})=>{
    if (protocol==="cosyvoice") return {id,label,cloudRemoval:true,state:state==="deleting"?state:"inactive"};
    if (protocol==="seed-audio") return {id,label,reference:true,state:reference?state:"inactive"};
    if (state==="failed") return {id,label,state,refunded:consentVersion===SLOT_CONSENT};
    const matches=enabled && channel.name===provider && channel.voiceOptions.protocol===protocol &&
      (settings.slots.includes(speaker) || (settings.mode==="postpaid" && customSpeaker(speaker)));
    return {id,label,state:matches?state:"inactive",...(!matches && pending.includes(state)?{pending:true}:{})};
  });
  const slot=slotQuote(config,channel,settings);
  const slotReason=!enabled || !slot?"disabled":voices.some(v=>pending.includes(v.state))?"busy":
    await availableSpeaker(prisma,channel,settings)?null:"full";
  const refFull=reference && voices.filter(v=>v.reference && v.state==="ready").length>=config.perUser;
  const plans={slot:slotReason?null:slot,reference:reference && !refFull?
    {rate:config.minuteCredits,revision:config.revision}:null};
  return {voices,plans,reason:refFull?"personalLimit":plans.slot || plans.reference?null:slotReason};
}

// The debit and slot claim share one transaction. On a definitive failure,
// reverse its exact credit lots in the same state transition as the refund.
async function settleSlot(row,state,release=false) {
  const {userId,id,slotPayment}=row;
  const where={id,userId,state:row.state};
  if (!slotPayment || state!=="failed") {
    await prisma.personalVoice.updateMany({where,data:{state}});
    return;
  }
  await prisma.$transaction(async tx=>{
    // A refund remains due even if this user has since been suspended.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const changed=await tx.personalVoice.updateMany({where,data:{state,...(release?{speaker:"retired:"+randomUUID()}:{} )}});
    if (!changed.count) return;
    const businessKey="voice-slot:"+id;
    const charge=await tx.creditTransaction.findUnique({where:{businessKey}});
    if (!charge || charge.userId!==userId || charge.amount!==-slotPayment.credits) throw new AppError("PERSONAL_VOICE_PROVIDER",502);
    for (const part of slotPayment.allocations) {
      await tx.creditLot.update({where:{id:part.lotId},data:{remaining:{increment:part.amount}}});
    }
    await tx.user.update({where:{id:userId},data:{credits:{increment:slotPayment.credits}}});
    await tx.creditTransaction.create({data:{userId,channel:"credits",type:"refund",amount:slotPayment.credits,
      businessKey:"refund:"+businessKey,sourceTransactionId:charge.id,reason:"voice-slot-failed"}});
  });
}

export async function enrollVoice(userId,channel,input) {
  if (!channel) throw new AppError("PERSONAL_VOICE_DISABLED",409);
  checkRecording(input.audio);
  const id=voiceIdFor(userId,input.key);
  // Serialize only the short local reservation, never the upstream request.
  const row=await prisma.$transaction(async tx=>{
    const user=await lockUser(tx,userId);
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config',0))::text`;
    await lockVoiceReservations(tx);
    const prior=await tx.personalVoice.findUnique({where:{id},select:{protocol:true}});
    if (prior) {
      if (prior.protocol==="seed-audio") throw new AppError("PERSONAL_VOICE_CHANGED",409);
      return null;
    }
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
    const price=slotQuote(await voicePlans(tx),channel,settings);
    if (!price || input.consent!==SLOT_CONSENT || input.revision!==price.quote || input.credits!==price.credits) {
      throw new AppError("PERSONAL_VOICE_CHANGED",409);
    }
    const allocations=await debitAnimation(tx,user,price.credits,"voice-slot:"+id,"voice-slot");
    return tx.personalVoice.create({data:{id,userId,provider:channel.name,protocol:channel.voiceOptions.protocol,
      slotPayment:{credits:price.credits,allocations},
      speaker,label:input.label,consentVersion:input.consent,state:"submitting"}});
  });
  if (!row) return;
  let release=false;
  try {
    // Prepaid slots exist upstream already. A fresh custom ID only comes
    // into existence on registration, so there is nothing to look up yet.
    if (!customSpeaker(row.speaker)) {
      const before=await voiceRequest(channel,row.speaker).catch(()=>{
        release=true;
        throw new AppError("PERSONAL_VOICE_PROVIDER",502);
      });
      if (!before.unused) throw new AppError("PERSONAL_VOICE_FULL",409);
    }
  } catch (error) {
    await settleSlot(row,"failed",release);
    throw error;
  }
  // Record a verified slot BEFORE dispatch. If the process dies just after
  // uploading, the worker can still reconcile that exact speaker safely.
  const claimed=await prisma.personalVoice.updateMany({where:{id,userId,state:"submitting"},data:{state:"training"}});
  if (!claimed.count) return;
  const result=await voiceRequest(channel,row.speaker,input).catch(()=>null);
  // A lost acknowledgement is not a rejection. Never upload the same clip again.
  if (result && result.state!=="training") await settleSlot({...row,state:"training"},result.state);
}

export async function inspectPersonal(userId,channel,id,sample=false) {
  if (!channel) throw missing();
  const settings=await voiceSettings(channel.name,channel.voiceOptions);
  const where={...scope(userId,channel,settings),id,state:sample?"ready":{in:pending}};
  const row=await prisma.personalVoice.findFirst({where});
  if (!row) throw missing();
  if (row.state==="submitting" && Date.now()-row.createdAt.getTime()<90000) return;
  if (row.state==="submitting") { // Never adopt an unconfirmed external speaker after a crash.
    await settleSlot(row,"failed");
    return;
  }
  const result=await voiceRequest(channel,row.speaker);
  if (sample) {
    if (result.state!=="ready") throw missing();
    return privateDemo(result.demo);
  }
  if (result.unused && Date.now()-row.createdAt.getTime()<90000) return;
  await settleSlot(row,result.state);
}

// Process a bounded number of paid registrations without a browser. Claim
// the next poll by timestamp, then do the network lookup outside the lock.
// Even after a restart only query an existing speaker, never replay a clone.
export async function reconcilePaidVoices(getChannel,shouldStop=()=>false) {
  const rows=await prisma.personalVoice.findMany({
    where:{consentVersion:SLOT_CONSENT,state:{in:pending},updatedAt:{lt:new Date(Date.now()-90000)}},
    select:{id:true,userId:true,state:true,updatedAt:true,createdAt:true,slotPayment:true},
    orderBy:{updatedAt:"asc"},take:5,
  });
  for (const row of rows) {
    if (shouldStop()) break;
    if (!row.slotPayment) continue;
    const {id,userId,state,updatedAt}=row;
    const claim=await prisma.personalVoice.updateMany({where:{id,userId,state,updatedAt},data:{updatedAt:new Date()}});
    if (!claim.count) continue;
    const expired=Date.now()-row.createdAt.getTime()>=86400000;
    try {
      await inspectPersonal(userId,await getChannel(userId),id);
    } catch {
      // A missing channel or a network error is inconclusive. Keep the
      // reservation until the next pass unless its grace period has elapsed.
      if (!expired) continue;
    }
    // A verified success or a previous refund already changed the state.
    if (expired) await settleSlot(row,"failed");
  }
}

export async function removePersonal(userId,id) {
  // Retire the slot locally. Releasing it immediately could expose an older
  // speaker to another account. Provider-side erasure is a separate operation.
  const result=await prisma.personalVoice.updateMany({where:{id,userId,state:"ready",protocol:{not:"cosyvoice"}},
    data:{state:"removed",label:"",referenceEnc:null}});
  if (result.count) return;
  // Dismissing a failed attempt must not turn it into a billable reservation.
  const failed=await prisma.personalVoice.updateMany({where:{id,userId,state:"failed",label:{not:""}},data:{label:""}});
  if (!failed.count) throw missing();
}
