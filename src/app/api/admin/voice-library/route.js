import {requireAdmin} from "@/lib/admin-auth";
import {prisma} from "@/lib/prisma";
import {errorResponse} from "@/lib/http";
import {isDoubaoChannel} from "@/lib/studio/doubao-speech";
import {currentProofs,proofUrl,speechPublished,visibleVoices} from "@/lib/domain/studio/speech-proof";

// Publication uses the provider transaction and audit trail, not a second
// settings key. This read-only overview never calls the supplier.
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
    return Response.json({enabled:tool?.isEnabled!==false,channels},{headers:{"Cache-Control":"private,no-store"}});
  } catch(error) {return errorResponse(error);}
}
