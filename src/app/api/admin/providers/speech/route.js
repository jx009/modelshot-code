import {isDoubaoChannel} from "@/lib/studio/doubao-speech";
import {DEFAULT_VOICE_SAMPLE,VOICE_SAMPLE_MAX_SECONDS} from "@/lib/video/speech-selection";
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
  sample:z.string().uuid().optional(),replace:z.string().uuid().optional(),
  reason:z.string().trim().min(3).max(500),revision:z.string().max(48)}).strict();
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
    if (!row || row.updatedAt.toISOString()!==revision) throw changed();
    const config=JSON.parse(row.config || "{}");
    if (config.studioCapability!=="voice" || !isDoubaoChannel(config) || !config.voiceOptions.voices.some(v=>v.id===voice)) throw changed();
    const proofs=currentProofs(row.kind,config);
    const current=proofs.find(p=>p.voice===voice && p.approved);
    const draft=proofs.find(p=>p.voice===voice && !p.approved);
    // Live channels only permit replacing an outdated public clip. Bind the
    // paid action to the exact recording shown to the admin before synthesis.
    if (row.isActive) {
      if (!current || current.sampleText===DEFAULT_VOICE_SAMPLE ||
          !config.voiceOptions.voices.some(v=>v.id===voice && !v.hidden) ||
          (!sample && input.replace!==(draft || current).id)) throw changed();
    } else if (input.replace) throw changed();
    if (sample && (input.replace || draft?.id!==sample || draft.sampleText!==DEFAULT_VOICE_SAMPLE)) throw changed();
    let proof=draft;
    if (!sample) {
      await rateLimit("speech-probe",auth.user.id,60,3600);
      // Reserve before the network call. A repeated click or lost response
      // must not trigger another paid probe, even on another Web instance.
      const reservation=await auditedOperation(auth.user.id,key,"SPEECH_PROBE",input,async ()=>({audit:{provider:row.name,voice}}),prisma,"root");
      if (reservation.replayed) return Response.json(reservation);
      const text=DEFAULT_VOICE_SAMPLE;
      const started=Date.now();
      const channel={...config,name:row.name,apiKey:decryptSecret(config.apiKeyEnc)};
      let profile,marks,requestId;
      const bytes=await withSpeechSlot(channel,text,()=>synthesizeSpeech(channel,{text,voice,onReceipt:id=>{requestId=id;},onMarks:data=>{marks=data;},signal:AbortSignal.timeout(60000)}));
      const duration=await validateNarration(bytes,VOICE_SAMPLE_MAX_SECONDS,undefined,info=>{profile=info;});
      proof={id:randomUUID(),voice,sampleText:text,duration,requestId,costUsd:supplierCost(config.voiceOptions,text,duration),sha256:createHash("sha256").update(bytes).digest("hex"),sampleRate:profile.sampleRate,channels:profile.channels,activeSeconds:profile.activeSeconds,
        timing:sentenceTiming(text,duration,marks,profile.pauses)?.kind || "estimated",bytes:bytes.length,elapsedMs:Date.now()-started,characters:Array.from(text).length,
        fingerprint:speechFingerprint(row.kind,config,voice),approved:false,at:new Date().toISOString()};
      await objectStorage().put(`speech-samples/${proof.id}.mp3`,bytes,"audio/mpeg");
    } else {
      const bytes=await readSpeechProof(proof);
      if (!proof.sha256) {
        const seconds=await validateNarration(bytes,VOICE_SAMPLE_MAX_SECONDS);
        if (Math.abs(seconds-proof.duration)>.08) throw new AppError("ANIMATION_VOICE_INVALID",422);
      }
      proof={...proof,approved:true,sha256:createHash("sha256").update(bytes).digest("hex")};
    }
    // Only approved proofs are public. Keep the last approved recording until
    // its replacement is heard and approved in a separate, audited request.
    const keep=proofs.filter(p=>p.voice!==voice || (row.isActive && !sample && p.approved));
    const next={...config,speechProofs:[...keep,proof]};
    const result=await auditedOperation(auth.user.id,sample?key:`speech-${proof.id}`,sample?"SPEECH_APPROVE":"SPEECH_RESULT",input,async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('provider-config', 0))::text`;
      // Live quotes and queued jobs depend on updatedAt. A preview-only
      // replacement leaves that revision intact, so compare the config too.
      const updated=await tx.modelProvider.updateMany({
        where:{id,updatedAt:row.updatedAt,isActive:row.isActive,config:row.config},
        data:{config:JSON.stringify(next),...(row.isActive?{updatedAt:row.updatedAt}:{})},
      });
      if (!updated.count) throw changed();
      return {audit:{provider:row.name,voice,sample:proof.id,requestId:proof.requestId || null,costUsd:proof.costUsd ?? null,duration:proof.duration,characters:proof.characters,bytes:proof.bytes,elapsedMs:proof.elapsedMs}};
    },prisma,"root");
    return Response.json(result);
  } catch(error) { return errorResponse(error); }
}
