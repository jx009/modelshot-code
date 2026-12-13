import {isDoubaoChannel} from "@/lib/studio/doubao-speech";
import {sentenceTiming} from "@/lib/video/speech-timing";
import {withSpeechSlot,supplierCost} from "@/lib/domain/studio/speech-capacity";
import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {requireAdmin} from "@/lib/admin-auth";
import {AppError,readJson,errorResponse} from "@/lib/http";
import {decryptSecret} from "@/lib/crypto";
import {auditedOperation} from "@/lib/domain/identity/admin-operation";
import {rateLimit} from "@/lib/domain/identity/rate-limit";
import {objectStorage} from "@/lib/infra/storage/s3";
import {synthesizeSpeech} from "@/lib/domain/studio/voice";
import {validateNarration} from "@/lib/domain/studio/animation-voice";
import {currentProofs,speechFingerprint} from "@/lib/domain/studio/speech-proof";
import {speechPreview,readSpeechProof} from "@/lib/domain/studio/speech-preview";

const schema=z.object({id:z.string().min(1).max(128),voice:z.string().min(1).max(64),
  sample:z.string().uuid().optional(),reason:z.string().trim().min(3).max(500),revision:z.string().max(48)}).strict();
export async function GET(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    return await speechPreview(request,true);
  } catch(error) {return errorResponse(error);}
}

export async function POST(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const input=await readJson(request,schema), {id,voice,sample,revision}=input;
    const key=request.headers.get("Idempotency-Key");
    const changed=()=>new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
    const row=await prisma.modelProvider.findUnique({where:{id}});
    if (!row || row.isActive || row.updatedAt.toISOString()!==revision) throw changed();
    const config=JSON.parse(row.config || "{}");
    if (config.studioCapability!=="voice" || !isDoubaoChannel(config) || !config.voiceOptions.voices.some(v=>v.id===voice)) throw changed();
    const proofs=currentProofs(row.kind,config);
    let proof=proofs.find(p=>p.id===sample && p.voice===voice);
    if (sample && !proof) throw changed();
    if (!sample) {
      await rateLimit("speech-probe",auth.user.id,60,3600);
      // Reserve before the network call. A repeated click or lost response
      // must not trigger another paid probe, even on another Web instance.
      const reservation=await auditedOperation(auth.user.id,key,"SPEECH_PROBE",input,async ()=>({audit:{provider:row.name,voice}}),prisma,"root");
      if (reservation.replayed) return Response.json(reservation);
      const language=config.voiceOptions.language || "zh-CN";
      const text=/^(zh|cmn|yue)/.test(language) ? "公元一〇五〇年，北宋、辽和西夏同时存在。" : "One timeline can tell several stories. Listen to this short example.";
      const started=Date.now();
      const channel={...config,name:row.name,apiKey:decryptSecret(config.apiKeyEnc)};
      let profile,marks,requestId;
      const bytes=await withSpeechSlot(channel,text,()=>synthesizeSpeech(channel,{text,voice,onReceipt:id=>{requestId=id;},onMarks:data=>{marks=data;},signal:AbortSignal.timeout(60000)}));
      const duration=await validateNarration(bytes,20,undefined,info=>{profile=info;});
      proof={id:randomUUID(),voice,duration,requestId,costUsd:supplierCost(config.voiceOptions,text,duration),sha256:createHash("sha256").update(bytes).digest("hex"),sampleRate:profile.sampleRate,channels:profile.channels,activeSeconds:profile.activeSeconds,
        timing:sentenceTiming(text,duration,marks,profile.pauses)?.kind || "estimated",bytes:bytes.length,elapsedMs:Date.now()-started,characters:Array.from(text).length,
        fingerprint:speechFingerprint(row.kind,config,voice),approved:false,at:new Date().toISOString()};
      await objectStorage().put(`speech-samples/${proof.id}.mp3`,bytes,"audio/mpeg");
    } else {
      const bytes=await readSpeechProof(proof);
      if (!proof.sha256) {
        const seconds=await validateNarration(bytes,20);
        if (Math.abs(seconds-proof.duration)>.08) throw new AppError("ANIMATION_VOICE_INVALID",422);
      }
      proof={...proof,approved:true,sha256:createHash("sha256").update(bytes).digest("hex")};
    }
    const next={...config,speechProofs:[...proofs.filter(p=>p.voice!==voice),proof]};
    const result=await auditedOperation(auth.user.id,sample?key:`speech-${proof.id}`,sample?"SPEECH_APPROVE":"SPEECH_RESULT",input,async tx=>{
      const updated=await tx.modelProvider.updateMany({where:{id,updatedAt:row.updatedAt,isActive:false},data:{config:JSON.stringify(next)}});
      if (!updated.count) throw changed();
      return {audit:{provider:row.name,voice,sample:proof.id,requestId:proof.requestId || null,costUsd:proof.costUsd ?? null,duration:proof.duration,characters:proof.characters,bytes:proof.bytes,elapsedMs:proof.elapsedMs}};
    },prisma,"root");
    return Response.json(result);
  } catch(error) { return errorResponse(error); }
}
