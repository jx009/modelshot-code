import {SPEC_FILE,OLD_TIMELINE,editorPlan} from "../../video/film-spec.js";
import {createHash} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {speechWarnings,narrationMissing} from "../../video/clip-sources.js";
import {debitAnimation} from "./animation-debit.js";
import {lockUser} from "../billing/ledger.js";
import {rendererEnabled} from "./animation-render.js";

// Admin-only pricing entry. Keep it out of the image-generation tool catalog.
export const mp4Tool={id:"animation-mp4",zh:"视频导出 MP4",en:"Export MP4",dependency:"export",cost:1};
export async function exportQuote(db=prisma) {
  const config=await db.studioToolConfig.findUnique({where:{toolId:mp4Tool.id},select:{isEnabled:true,creditCost:true}});
  return {enabled:config?.isEnabled ?? true,price:config?.creditCost ?? mp4Tool.cost};
}

export const exportKey=(userId,id,attempt)=>`${userId}/animation-exports/${id}-${attempt}.mp4`;
export const queueHeartbeat="animation-mp4-worker-v6";
const fields={id:true,runId:true,status:true,credits:true,billingRate:true,shot:true,progress:true,resultBytes:true,expiresAt:true,errorCode:true,createdAt:true,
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
export async function enqueueExport(userId,{sessionId,runId,steps,price},key) {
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
    // Only a recording the author supplied still has to be heard first.
    if (speechWarnings(plan,run.tokenUsage).some(warning=>warning.manual)) throw new AppError("ANIMATION_LISTEN_REQUIRED",422);
    if (narrationMissing(plan,run.tokenUsage)) throw new AppError("ANIMATION_VOICE_MISSING",422);
    const where={stage:"export",progress:{not:null},status:pending};
    const active=await tx.videoOperation.findFirst({where:{...where,runId},select:fields});
    if (active) return publicExport(active);
    // Completed runs are immutable. Reuse the object even if pricing changed
    // or the renderer is currently offline.
    const saved=await tx.videoOperation.findFirst({where:{stage:"export",runId,status:"succeeded",saved:true,expiresAt:{gt:new Date()}},
      orderBy:{expiresAt:"desc"},select:fields});
    if (saved) return publicExport(saved);
    const quote=await exportQuote(tx);
    if (!quote.enabled) throw new AppError("ANIMATION_EXPORT_DISABLED",403);
    if (price!==quote.price) throw new AppError("ANIMATION_EXPORT_PRICE_CHANGED",409);
    if (!online) throw new AppError("ANIMATION_RENDER_UNAVAILABLE",503);
    if (await tx.videoOperation.count({where:{...where,run:{userId}}})>=2 || await tx.videoOperation.count({where})>=24) throw new AppError("ANIMATION_RENDER_BUSY",429);
    if (price>0) {
      // Preflight only. Do not create holds which could outlive a deleted project.
      const user=await lockUser(tx,userId);
      const held=await tx.creditLot.aggregate({where:{userId},_sum:{reserved:true}});
      const frozen=await tx.creditLot.aggregate({where:{userId,frozen:true},_sum:{remaining:true,reserved:true}});
      const unavailable=(held._sum.reserved || 0)+(frozen._sum.remaining || 0)-(frozen._sum.reserved || 0);
      if (user.credits-unavailable<price) throw new AppError("INSUFFICIENT_CREDITS",402);
    }
    return publicExport(await tx.videoOperation.create({data:{id,runId,stage:"export",progress:0,status:"queued",
      billingRate:price,billingUnit:"export",units:1,credits:0},select:fields}));
  });
}
// Publish and charge together after a complete upload. Cancellation, lease
// takeover and duplicate completions all fail the same conditional update.
export async function publishExport(tx,job,size,hash) {
  const {id,attempt,runId,run:{userId}}=job;
  // Legacy jobs and explicit admin recovery jobs were admitted for free.
  const credits=job.billingRate ?? 0;
  const user=credits>0 ? await lockUser(tx,userId) : null;
  const done=await tx.videoOperation.updateMany({
    where:{id,attempt,runId,status:"running",stage:"export",billingRate:job.billingRate,run:{userId,status:"completed"}},
    data:{status:"succeeded",saved:true,resultBytes:size,resultHash:hash,progress:100,credits,
      expiresAt:new Date(Date.now()+7*86400000),endedAt:new Date(),leaseUntil:null,errorCode:null}
  });
  if (done.count && credits) await debitAnimation(tx,user,credits,`animation:mp4:${id}`,`animation:mp4:${runId}`);
  return done.count;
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
