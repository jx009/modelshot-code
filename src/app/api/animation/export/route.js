import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError,readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { exportAnimation } from "@/lib/domain/studio/animation-agent";
import { cancelExport,enqueueExport,exportHistory,exportKey,queueEnabled } from "@/lib/domain/studio/animation-exports";
import {prisma} from "@/lib/prisma";
import {objectStorage} from "@/lib/infra/storage/s3";
import {byteRange} from "@/lib/domain/assets/range";

const id = z.string().min(1).max(64);
const noStore={"Cache-Control":"private, no-store"};
async function authorize(runs=false) {
  const user=await requireUser();
  assertCreationAccess(await getCreationEnv(user.id),{kind:"animation",runs});
  return user.id;
}
export async function POST(request) {
  try {
    const userId=await authorize(true);
    const data = await readJson(request, z.object({ sessionId: id, runId: id, steps: z.number().int().nonnegative(),queue:z.boolean().optional() }).strict());
    await rateLimit("animation-render", userId, 6, 3600);
    if (data.queue) {
      const job=await enqueueExport(userId,data,request.headers.get("Idempotency-Key"));
      return Response.json(job,{headers:noStore,status:202});
    }
    // Backward compatible with a deployment that only has a synchronous renderer.
    const {body,size}=await exportAnimation(userId,data,request.signal);
    return new Response(body,{headers:{...noStore,"Content-Type":"video/mp4","Content-Length":String(size),"Content-Disposition":"attachment; filename=animation.mp4"}});
  } catch(error) {return errorResponse(error);}
}
export async function DELETE(request) {
  try {
    const userId=await authorize();
    const data=await readJson(request,z.object({id}).strict());
    await cancelExport(userId,data.id);
    return Response.json({ok:true},{headers:noStore});
  } catch(error) {return errorResponse(error);}
}
export async function GET(request) {
  try {
    const userId=await authorize(),query=new URL(request.url).searchParams;
    const download=query.get("download"),sessionId=query.get("sessionId");
    if (!download) {
      if (!sessionId || sessionId.length>64) throw new AppError("INVALID_INPUT",422);
      await rateLimit("animation-export-status",userId,120,60);
      return Response.json({online:await queueEnabled(),jobs:await exportHistory(userId,sessionId)},{headers:noStore});
    }
    if (!/^[a-f0-9]{32}$/.test(download)) throw new AppError("INVALID_INPUT",422);
    const job=await prisma.videoOperation.findFirst({where:{id:download,stage:"export",status:"succeeded",saved:true,expiresAt:{gt:new Date()},run:{userId,status:"completed"}},
      select:{attempt:true,resultBytes:true,run:{select:{version:true}}}});
    if (!job?.resultBytes) throw new AppError("ANIMATION_MEDIA_MISSING",404);
    const range=request.headers.get("range"),size=job.resultBytes;
    let start=0,end=size-1;
    if (range) {
      try {({start,end}=byteRange(range,size));}
      catch {return new Response(null,{status:416,headers:{...noStore,"Content-Range":`bytes */${size}`}});}
    }
    const content=await objectStorage().stream(exportKey(userId,download,job.attempt),range?`bytes=${start}-${end}`:undefined,request.signal);
    return new Response(content,{status:range?206:200,headers:{...noStore,"Content-Type":"video/mp4","Content-Length":String(end-start+1),
      "Content-Disposition":`attachment; filename=film-v${job.run.version}.mp4`,"Accept-Ranges":"bytes","X-Content-Type-Options":"nosniff",
      ...(range?{"Content-Range":`bytes ${start}-${end}/${size}`}:{})}});
  } catch(error) {return errorResponse(error);}
}
