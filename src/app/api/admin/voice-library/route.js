import {requireAdmin} from "@/lib/admin-auth";
import {prisma} from "@/lib/prisma";
import {z} from "zod";
import {errorResponse,readJson} from "@/lib/http";
import {auditedOperation} from "@/lib/domain/identity/admin-operation";
import {isDoubaoChannel} from "@/lib/studio/doubao-speech";
import {currentProofs,proofUrl,speechPublished,visibleVoices} from "@/lib/domain/studio/speech-proof";
import {personalVoiceStatus,saveVoiceSettings} from "@/lib/domain/studio/personal-voice-settings";
import {cosyInput,cosyStatus,probeCosy,saveCosySettings} from "@/lib/domain/studio/cosyvoice-settings";

// The overview reads local reservations only. It never calls the supplier.
export async function GET(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const tool=await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}});
    const rows=await prisma.modelProvider.findMany({where:{kind:{in:["openai","gptbest"]}},orderBy:{priority:"asc"},
      select:{id:true,name:true,displayName:true,kind:true,config:true,isActive:true,updatedAt:true,creditCost:true}});
    const channels=rows.flatMap(row=>{
      const cfg=JSON.parse(row.config || "{}");
      if (cfg.studioCapability!=="voice" || !isDoubaoChannel(cfg)) return [];
      const options=cfg.voiceOptions, visible=visibleVoices(options), proofs=currentProofs(row.kind,cfg);
      const primary=options.defaultVoice || visible[0]?.id;
      return [{id:row.id,name:row.displayName,revision:row.updatedAt,protocol:options.protocol,
        selected:row.isActive && !!cfg.studioDefault,ready:!!cfg.apiKeyEnc && speechPublished(row.kind,cfg),
        cost:row.creditCost,meter:options.meter,rollout:options.rollout ?? 100,
        voices:visible.map(v=>{
          const proof=proofs.find(p=>p.approved && p.voice===v.id);
          return {name:v.label,primary:v.id===primary,english:v.id===options.englishVoice,
            sample:proof?proofUrl(row.name,proof,true):null};
        })}];
    });
    const current=channels.find(channel=>channel.selected);
    const row=current && rows.find(item=>item.id===current.id);
    const cloning=row ? await personalVoiceStatus(row.name,JSON.parse(row.config).voiceOptions) : null;
    return Response.json({enabled:tool?.isEnabled!==false,channels,cloning,cosy:await cosyStatus()},{headers:{"Cache-Control":"private,no-store"}});
  } catch(error) {return errorResponse(error);}
}

const settingsInput=z.object({
  id:z.string().min(1).max(128),channelRevision:z.string().datetime(),revision:z.string().min(1).max(128),
  mode:z.enum(["off","prepaid","postpaid"]),slots:z.array(z.string().max(64)).max(1000),
  limit:z.number().int().positive().max(1000000),confirmCharges:z.boolean(),reason:z.string().trim().min(3).max(500),
}).strict();

export async function PATCH(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const input=await readJson(request,z.union([settingsInput,cosyInput.extend({reason:z.string().trim().min(3).max(500)})]),80*1024);
    if ("workspace" in input) {
      const result=await auditedOperation(auth.user.id,request.headers.get("idempotency-key"),"UPDATE_COSYVOICE",
        input,tx=>saveCosySettings(tx,input),prisma,"root");
      return Response.json(result,{headers:{"Cache-Control":"private,no-store"}});
    }
    const result=await auditedOperation(auth.user.id,request.headers.get("idempotency-key"),"UPDATE_VOICE_CLONING",
      input,tx=>saveVoiceSettings(tx,input),prisma,"root");
    return Response.json(result,{headers:{"Cache-Control":"private,no-store"}});
  } catch(error) {return errorResponse(error);}
}

export async function POST(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const input=await readJson(request,cosyInput);
    return Response.json(await probeCosy(input),{headers:{"Cache-Control":"private,no-store"}});
  } catch(error) {return errorResponse(error);}
}
