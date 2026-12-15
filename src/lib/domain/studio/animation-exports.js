import {SPEC_FILE,OLD_TIMELINE,editorPlan} from "../../video/film-spec.js";
import {createHash} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {speechWarnings,narrationMissing} from "../../video/clip-sources.js";
import {rendererEnabled} from "./animation-render.js";

export const exportKey=(userId,id,attempt)=>`${userId}/animation-exports/${id}-${attempt}.mp4`;
export const queueHeartbeat="animation-mp4-worker-v5";
const fields={id:true,runId:true,status:true,progress:true,resultBytes:true,expiresAt:true,errorCode:true,createdAt:true,
  run:{select:{version:true,sessionId:true}}};
const pending={in:["queued","running"]};
export function publicExport(row) {
  if (!row) return null;
  const {run,...job}=row;
  const expired=job.status==="succeeded" && job.expiresAt && job.expiresAt<=new Date();
  return {...job,status:expired?"expired":job.status,version:run.version,sessionId:run.sessionId};
}
export async function queueEnabled() {
  if (!rendererEnabled()) return false;
  const beat=await prisma.serviceHeartbeat.findUnique({where:{id:queueHeartbeat},select:{updatedAt:true}});
  return !!beat && Date.now()-beat.updatedAt.getTime()<90000;
}
export async function enqueueExport(userId,{sessionId,runId,steps},key) {
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key||"")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED",400);
  const id=createHash("sha256").update(JSON.stringify(["video-mp4",userId,key])).digest("hex").slice(0,32);
  const online=await queueEnabled();
  return prisma.$transaction(async tx=>{
    // Serialize admissions only. Neither the renderer nor object storage runs here.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('animation-export',0))::text`;
    const prior=await tx.videoOperation.findUnique({where:{id},select:fields});
    if (prior) {
      if (prior.runId!==runId || prior.run.sessionId!==sessionId) throw new AppError("IDEMPOTENCY_CONFLICT",409);
      return publicExport(prior);
    }
    const run=await tx.animationRun.findFirst({where:{id:runId,sessionId,userId,status:"completed",eventSequence:steps},select:{id:true,tokenUsage:true,
      files:{where:{path:{in:[SPEC_FILE,OLD_TIMELINE]}},orderBy:[{path:"asc"},{createdAt:"desc"},{id:"desc"}],take:1,select:{content:true}}}});
    if (!run) throw new AppError("ANIMATION_RUN_NOT_FOUND",404);
    const plan=run.files?.[0]?.content && editorPlan(JSON.parse(run.files[0].content));
    if (speechWarnings(plan,run.tokenUsage).length) throw new AppError("ANIMATION_LISTEN_REQUIRED",422);
    if (narrationMissing(plan,run.tokenUsage)) throw new AppError("ANIMATION_VOICE_MISSING",422);
    const where={stage:"export",progress:{not:null},status:pending};
    const active=await tx.videoOperation.findFirst({where:{...where,runId},select:fields});
    if (active) return publicExport(active);
    if (!online) throw new AppError("ANIMATION_RENDER_UNAVAILABLE",503);
    if (await tx.videoOperation.count({where:{...where,run:{userId}}})>=2 || await tx.videoOperation.count({where})>=24) throw new AppError("ANIMATION_RENDER_BUSY",429);
    return publicExport(await tx.videoOperation.create({data:{id,runId,stage:"export",progress:0,status:"queued",credits:0},select:fields}));
  });
}
export async function exportHistory(userId,sessionId) {
  const where={stage:"export",progress:{not:null},run:{userId,sessionId}};
  // Recently retried older exports must stay visible, even in projects with
  // more than a page of newer exports. Fetch both lists from one snapshot.
  const list=status=>prisma.videoOperation.findMany({where:{...where,status},orderBy:[{createdAt:"desc"},{id:"desc"}],select:fields,take:30});
  const [active,history]=await prisma.$transaction([list(pending),list({notIn:pending.in})],{isolationLevel:"RepeatableRead"});
  return [...active,...history].map(publicExport);
}
export async function cancelExport(userId,id) {
  const result=await prisma.videoOperation.updateMany({where:{id,stage:"export",progress:{not:null},status:pending,run:{userId}},data:{status:"cancelled",endedAt:new Date(),leaseUntil:null}});
  if (!result.count) throw new AppError("ANIMATION_RUN_BUSY",409);
}
