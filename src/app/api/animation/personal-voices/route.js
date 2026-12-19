import {z} from "zod";
import {requireUser} from "@/lib/require-user";
import {AppError,errorResponse,readJson,sameOrigin} from "@/lib/http";
import {assertCreationAccess,getCreationEnv} from "@/lib/creation/access";
import {rateLimit} from "@/lib/domain/identity/rate-limit";
import {personalChannel} from "@/lib/domain/studio/animation-sound";
import {personalList,enrollVoice,inspectPersonal,removePersonal} from "@/lib/domain/studio/personal-voices";

const id=z.string().regex(/^pv:[a-f0-9]{40}$/);
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("enroll"),key:z.string().regex(/^[a-zA-Z0-9_-]{16,128}$/),
    label:z.string().trim().min(1).max(28).regex(/^[^\p{C}]+$/u),consent:z.literal("self-v1"),
    language:z.union([z.literal(0),z.literal(1)]),audio:z.string().min(426720).max(940000)}).strict(),
  z.object({action:z.literal("check"),id}).strict(),
  z.object({action:z.literal("remove"),id}).strict(),
]);
const list=async(userId,channel)=>Response.json(await personalList(userId,channel),{headers:{"Cache-Control":"private, no-store"}});

export async function GET(request) {
  try {
    sameOrigin(request);
    const user=await requireUser();
    await rateLimit("personal-voice-list",user.id,90,600);
    const sample=new URL(request.url).searchParams.get("sample");
    const channel=await personalChannel(user.id);
    if (sample!==null) {
      if (!id.safeParse(sample).success) throw new AppError("INVALID_INPUT",400);
      assertCreationAccess(await getCreationEnv(user.id),{kind:"animation",runs:false});
      await rateLimit("personal-voice-demo",user.id,40,600);
      return await inspectPersonal(user.id,channel,sample,true);
    }
    return await list(user.id,channel);
  } catch(error) {return errorResponse(error);}
}

export async function POST(request) {
  try {
    const user=await requireUser();
    await rateLimit("personal-voice-manage",user.id,100,600);
    const data=await readJson(request,input,960000);
    if (data.action==="remove") {
      await removePersonal(user.id,data.id);
      return Response.json({removed:true});
    }
    const enroll=data.action==="enroll";
    assertCreationAccess(await getCreationEnv(user.id),{kind:"animation",runs:enroll});
    const channel=await personalChannel(user.id);
    if (enroll) {
      await rateLimit("personal-voice-enroll",user.id,3,86400);
      await enrollVoice(user.id,channel,data);
    } else await inspectPersonal(user.id,channel,data.id);
    return await list(user.id,channel);
  } catch(error) {return errorResponse(error);}
}
