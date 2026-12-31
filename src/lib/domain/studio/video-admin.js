import {randomBytes} from "node:crypto";
import {prisma} from "../../prisma.js";
import {AppError} from "../../http.js";
import {auditedOperation} from "../identity/admin-operation.js";
import {lockUser} from "../billing/ledger.js";
import {queueEnabled} from "./animation-exports.js";

export async function reverseAnimationCharge(tx,runId,id) {
  const charge=await tx.animationCharge.findFirst({where:{id,runId},include:{run:{select:{userId:true,status:true}}}});
  const conflict=()=>new AppError("ANIMATION_REFUND_UNAVAILABLE",409);
  if (!charge || charge.userId!==charge.run.userId || charge.run.status==="running" || !charge.creditsCharged || charge.refundedAt) throw conflict();
  const {userId,allocations,creditsCharged,idempotencyKey}=charge;
  if (!Array.isArray(allocations) || !allocations.length || allocations.some(a=>!a.lotId || !Number.isSafeInteger(a.amount) || a.amount<=0) ||
    new Set(allocations.map(a=>a.lotId)).size!==allocations.length || allocations.reduce((sum,a)=>sum+a.amount,0)!==creditsCharged) throw conflict();
  await lockUser(tx,userId);
  const debit=await tx.creditTransaction.findUnique({where:{businessKey:`animation:${idempotencyKey}`}});
  if (debit?.userId!==userId || debit.amount!==-creditsCharged || debit.type!=="consume" || debit.channel!=="credits") throw conflict();
  if (await tx.creditTransaction.findFirst({where:{sourceTransactionId:debit.id,type:"refund"},select:{id:true}})) throw conflict();
  const locked=await tx.animationCharge.updateMany({where:{id,userId,refundedAt:null},data:{refundedAt:new Date()}});
  if (!locked.count) throw conflict();
  for (const {lotId,amount} of allocations) {
    const lot=await tx.creditLot.updateMany({where:{userId,id:lotId},data:{remaining:{increment:amount}}});
    if (!lot.count) throw conflict();
  }
  await tx.user.update({where:{id:userId},data:{credits:{increment:creditsCharged}}});
  const refund=await tx.creditTransaction.create({data:{userId,amount:creditsCharged,type:"refund",channel:"credits",sourceTransactionId:debit.id,
    reason:`animation-refund:${runId}`,businessKey:`refund:animation:${idempotencyKey}`}});
  return {audit:{runId,chargeId:id,userId,transactionId:refund.id,amount:creditsCharged}};
}

export async function auditVideoAction(adminId,key,input) {
  const {action,runId,id}=input;
  if (action==="resume") {
    // The request is recorded before anything runs. The owner's control path
    // opens its own transactions and may settle a held step against the
    // owner's ledger, so it cannot run inside the audit transaction.
    const logged=await auditedOperation(adminId,key,"RESUME_VIDEO_RUN",input,async tx=>{
      const run=await tx.animationRun.findUnique({where:{id:runId},select:{userId:true,version:true,status:true,errorCode:true,session:{select:{currentVersion:true}}}});
      if (!run) throw new AppError("ANIMATION_RUN_NOT_FOUND",404);
      if (run.version!==run.session.currentVersion) throw new AppError("ANIMATION_REVISION_STALE",409);
      if (!["paused","failed"].includes(run.status)) throw new AppError("ANIMATION_RUN_BUSY",409);
      return {audit:{runId,userId:run.userId,version:run.version,status:run.status,errorCode:run.errorCode}};
    },prisma,"root");
    if (logged.replayed) return logged;
    try {
      // Loaded on demand: refunds and export retries do not need the director.
      const {recoverForOwner}=await import("./animation-agent.js");
      const {version,did}=await recoverForOwner(runId);
      return {ok:true,version,did};
    } catch (error) {
      await prisma.adminAuditLog.create({data:{adminId,action:"RESUME_VIDEO_RUN_REFUSED",businessKey:`operation:${adminId}:${key}:refused`,
        detail:JSON.stringify({runId,code:typeof error?.code==="string"?error.code:"UNKNOWN"})}}).catch(()=>{});
      throw error;
    }
  }
  if (action==="retryExport" && !await queueEnabled()) throw new AppError("ANIMATION_RENDER_UNAVAILABLE",503);
  return auditedOperation(adminId,key,action==="refund"?"REVERSE_ANIMATION_CHARGE":"RETRY_VIDEO_EXPORT",input,async tx=>{
    if (action==="refund") return reverseAnimationCharge(tx,runId,id);
    // An export retry never repeats a paid director or speech call.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('animation-export',0))::text`;
    const original=await tx.videoOperation.findFirst({where:{id,runId,stage:"export",status:"failed",run:{status:"completed"}}});
    if (!original) throw new AppError("ANIMATION_RUN_NOT_FOUND",404);
    const latest=await tx.videoOperation.findFirst({where:{runId,stage:"export"},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true}});
    if (latest?.id!==id) throw new AppError("ANIMATION_RUN_BUSY",409);
    const op=await tx.videoOperation.create({data:{id:randomBytes(16).toString("hex"),runId,stage:"export",status:"queued",progress:0,credits:0}});
    return {audit:{runId,original:id,jobId:op.id}};
  },prisma,"root");
}
