import {createHash,randomInt} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {objectStorage} from "../../infra/storage/s3.js";
import {cosyModel,cosyProvider,COSY_CONSENT} from "../../studio/cosyvoice.js";
import {DEFAULT_VOICE_SAMPLE} from "../../video/speech-selection.js";
import {checkRecording} from "./personal-voice-provider.js";
import {lockVoiceReservations} from "./personal-voice-settings.js";
import {cosyActive,cosyCredentials,cosySettings} from "./cosyvoice-settings.js";
import {createCosyVoice,deleteCosyVoice,queryCosyVoice,recoverCosyVoice,cosySpeech} from "./cosyvoice-api.js";
import {withSpeechSlot} from "./speech-capacity.js";

const missing=()=>new AppError("PERSONAL_VOICE_MISSING",404);
const busy=()=>new AppError("PERSONAL_VOICE_BUSY",409);
const pending=["submitting","training","sampling"];
const sampleKey=row=>"personal-samples/"+row.id.slice(3)+".mp3";
const owner=(userId,id)=>({userId,id,protocol:"cosyvoice",state:{not:"removed"}});

export async function cosyAvailability(db,userId,config) {
  if (!config.apiKeyEnc || config.mode!=="aliyun") return "disabled";
  if (await db.personalVoice.count({where:{userId,protocol:"cosyvoice",state:{in:pending}}})) return "busy";
  if (await db.personalVoice.count({where:{...cosyActive,userId}})>=config.perUser) return "personalLimit";
  return await db.personalVoice.count({where:cosyActive})>=config.limit?"full":null;
}

export async function enrollCosy(userId,input) {
  if (input.consent!==COSY_CONSENT) throw new AppError("PERSONAL_VOICE_CHANGED",409);
  checkRecording(input.audio);
  const id="pv:"+createHash("sha256").update(JSON.stringify([userId,input.key])).digest("hex").slice(0,40);
  const claim=await prisma.$transaction(async tx=>{
    await lockVoiceReservations(tx);
    if (await tx.personalVoice.findUnique({where:{id},select:{id:true}})) return null;
    const config=await cosySettings(tx);
    if (config.mode!=="aliyun" || config.revision!==input.revision) throw new AppError("PERSONAL_VOICE_CHANGED",409);
    if ((await tx.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw new AppError("PERSONAL_VOICE_DISABLED",409);
    const reason=await cosyAvailability(tx,userId,config);
    if (reason==="busy") throw busy();
    if (reason) throw new AppError("PERSONAL_VOICE_FULL",409);
    // Persist a unique lookup prefix before network I/O. Never use the user's
    // name or recording as a lookup key at the supplier.
    const prefix="lt"+randomInt(36**8).toString(36).padStart(8,"0");
    await tx.personalVoice.create({data:{id,userId,provider:cosyProvider(config.model),protocol:"cosyvoice",
      speaker:"pending:"+prefix,label:input.label,consentVersion:input.consent,state:"submitting"}});
    return {prefix,config:{...cosyCredentials(config),model:config.model}};
  });
  if (!claim) return;
  const where={id,userId,state:"submitting"};
  let speaker;
  try {speaker=await createCosyVoice(claim.config,claim.prefix,input);}
  catch (error) {
    if (error.refused) {
      // A definite rejection never created a cloud voice. Allow a corrected
      // submission without leaving a phantom voice on the account.
      await prisma.personalVoice.deleteMany({where});
      throw error;
    }
    await prisma.personalVoice.updateMany({where,data:{state:"training"}});
    return;
  }
  await prisma.personalVoice.updateMany({where,data:{speaker,state:"training"}});
}

export async function ownedCosyVoice(userId,id) {
  return prisma.personalVoice.findFirst({where:owner(userId,id)});
}

async function resolveSpeaker(row,config) {
  const model=cosyModel(row.provider);
  if (!model) throw missing();
  if (!row.speaker.startsWith("pending:")) {
    if (!row.speaker.startsWith(model+"-")) throw missing();
    return row.speaker;
  }
  if (row.state==="submitting" && Date.now()-row.createdAt.getTime()<90000) return null;
  return recoverCosyVoice(config,model,row.speaker.slice(8));
}

export async function inspectCosy(row,sample=false) {
  if ((await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw missing();
  if (sample) {
    if (row.state!=="ready") throw missing();
    const bytes=await objectStorage().getOptional(sampleKey(row));
    if (!bytes?.length) throw missing();
    return new Response(bytes,{headers:{"Content-Type":"audio/mpeg","Cache-Control":"private,no-store"}});
  }
  if (!pending.includes(row.state)) return;
  const where={id:row.id,userId:row.userId,state:row.state,updatedAt:row.updatedAt};
  const config=cosyCredentials(await cosySettings());
  const model=cosyModel(row.provider);
  const speaker=await resolveSpeaker(row,config);
  if (!speaker) {
    if (Date.now()-row.createdAt.getTime()>300000) await prisma.personalVoice.updateMany({where,data:{state:"failed"}});
    return;
  }
  if (speaker!==row.speaker) {
    await prisma.personalVoice.updateMany({where,data:{speaker,state:"training"}});
    return;
  }
  if (row.state==="sampling" && Date.now()-row.updatedAt.getTime()<120000) return;
  const state=await queryCosyVoice(config,model,speaker).catch(error=>{
    if (error.missing) return Date.now()-row.createdAt.getTime()>300000?"failed":"training";
    throw error;
  });
  if (state!=="ready") {
    if (row.state!==state) await prisma.personalVoice.updateMany({where,data:{state}});
    return;
  }
  // Only the winning checker generates a greeting. Playback is read-only.
  const claim={id:row.id,userId:row.userId,state:"sampling",updatedAt:new Date()};
  const claimed=await prisma.personalVoice.updateMany({where,data:{state:"sampling",updatedAt:claim.updatedAt}});
  if (!claimed.count) return;
  const channel={...config,name:row.provider,model,personalVoice:{id:row.id,speaker},voiceOptions:{protocol:"cosyvoice"}};
  try {
    // A previous checker may have uploaded the MP3 just before losing its
    // database connection. Reuse it instead of paying for the same greeting.
    const storage=objectStorage(),key=sampleKey(row);
    if (!(await storage.getOptional(key))?.length) {
      const bytes=await withSpeechSlot(channel,DEFAULT_VOICE_SAMPLE,()=>cosySpeech(channel,{
        voice:row.id,text:DEFAULT_VOICE_SAMPLE,signal:AbortSignal.timeout(30000),
      }));
      await storage.put(key,bytes,"audio/mpeg");
    }
    await prisma.personalVoice.updateMany({where:claim,data:{state:"ready"}});
  } catch {
    await prisma.personalVoice.updateMany({where:claim,data:{state:"training"}});
    throw new AppError("PERSONAL_VOICE_SAMPLE",502);
  }
}

export async function removeCosy(row) {
  const where={id:row.id,userId:row.userId,state:row.state,updatedAt:row.updatedAt};
  if (row.state==="sampling" && Date.now()-row.updatedAt.getTime()<120000) throw busy();
  const config=cosyCredentials(await cosySettings());
  const speaker=await resolveSpeaker(row,config);
  // A timed-out registration may become visible later. Require a successful
  // prefix lookup after the grace period before releasing an empty claim.
  if (!speaker && Date.now()-row.createdAt.getTime()<=300000) throw busy();
  // Block further synthesis before deleting. A failed deletion stays visible
  // and occupies quota until the owner retries and the provider confirms.
  const claimed=await prisma.personalVoice.updateMany({where,data:{state:"deleting",...(speaker?{speaker}:{})}});
  if (!claimed.count) throw busy();
  await objectStorage().delete(sampleKey(row));
  if (speaker) await deleteCosyVoice(config,speaker);
  await prisma.personalVoice.updateMany({where:{id:row.id,userId:row.userId,state:"deleting"},data:{state:"removed",label:""}});
}
