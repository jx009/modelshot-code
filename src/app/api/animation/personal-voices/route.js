import {z} from "zod";
import {requireUser} from "@/lib/require-user";
import {AppError,errorResponse,readJson,sameOrigin} from "@/lib/http";
import {assertCreationAccess,getCreationEnv} from "@/lib/creation/access";
import {rateLimit} from "@/lib/domain/identity/rate-limit";
import {personalChannel} from "@/lib/domain/studio/animation-sound";
import {personalList,enrollVoice,inspectPersonal,removePersonal} from "@/lib/domain/studio/personal-voices";
import {cosySettings} from "@/lib/domain/studio/cosyvoice-settings";
import {ownedCosyVoice,enrollCosy,removeCosy,inspectCosy} from "@/lib/domain/studio/cosyvoice-personal";
import {COSY_CONSENT} from "@/lib/studio/cosyvoice";
import {prisma} from "@/lib/prisma";

const id=z.string().regex(/^pv:[a-f0-9]{40}$/);
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("enroll"),key:z.string().regex(/^[a-zA-Z0-9_-]{16,128}$/),
    label:z.string().trim().min(1).max(28).regex(/^[^\p{C}]+$/u),consent:z.enum(["self-v1",COSY_CONSENT]),revision:z.string().max(64).optional(),
    language:z.union([z.literal(0),z.literal(1)]),audio:z.string().min(426720).max(940000)}).strict(),
  z.object({action:z.literal("check"),id}).strict(),
  z.object({action:z.literal("remove"),id}).strict(),
]);
async function list(userId) {
  const config=await cosySettings();
  const enabled=(await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled!==false;
  const channel=enabled?await personalChannel(userId):null;
  return Response.json(await personalList(userId,channel,config,enabled),{headers:{"Cache-Control":"private, no-store"}});
}

export async function GET(request) {
  try {
    sameOrigin(request);
    const user=await requireUser();
    await rateLimit("personal-voice-list",user.id,90,600);
    const sample=new URL(request.url).searchParams.get("sample");
    if (sample!==null) {
      if (!id.safeParse(sample).success) throw new AppError("INVALID_INPUT",400);
      assertCreationAccess(await getCreationEnv(user.id),{kind:"animation",runs:false});
      await rateLimit("personal-voice-demo",user.id,40,600);
      const row=await ownedCosyVoice(user.id,sample);
      return row?await inspectCosy(row,true):await inspectPersonal(user.id,await personalChannel(user.id),sample,true);
    }
    return await list(user.id);
  } catch(error) {return errorResponse(error);}
}

export async function POST(request) {
  try {
    const user=await requireUser();
    await rateLimit("personal-voice-manage",user.id,100,600);
    const data=await readJson(request,input,960000);
    if (data.action==="remove") {
      const row=await ownedCosyVoice(user.id,data.id);
      if (row) await removeCosy(row);
      else await removePersonal(user.id,data.id);
      return Response.json({removed:true});
    }
    const enroll=data.action==="enroll";
    assertCreationAccess(await getCreationEnv(user.id),{kind:"animation",runs:enroll});
    if (enroll) {
      const config=await cosySettings();
      if (config.mode==="paused" || (config.mode==="aliyun")!==(data.consent===COSY_CONSENT)) throw new AppError("PERSONAL_VOICE_CHANGED",409);
      await rateLimit("personal-voice-enroll",user.id,config.mode==="aliyun"?config.daily:3,86400);
      if (config.mode==="aliyun") await enrollCosy(user.id,data);
      else await enrollVoice(user.id,await personalChannel(user.id),data);
    } else {
      const row=await ownedCosyVoice(user.id,data.id);
      if (row) await inspectCosy(row);
      else await inspectPersonal(user.id,await personalChannel(user.id),data.id);
    }
    return await list(user.id);
  } catch(error) {return errorResponse(error);}
}
