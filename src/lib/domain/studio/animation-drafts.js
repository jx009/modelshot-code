import {referencedIds} from "../../video/clip-sources.js";
import {randomUUID} from 'node:crypto';
import {prisma} from '../../prisma.js';
import {AppError} from '../../http.js';

// A separate row keeps autosaves away from billing, agent leases, revision
// timestamps, public sharing and version history. Empty rows are tombstones:
// an old tab with a null cursor cannot resurrect a discarded draft.
export async function filmDraft(userId,data,db=prisma) {
  const {sessionId,runId,revision,cursor,payload}=data;
  const conflict=()=>new AppError('ANIMATION_EDIT_CONFLICT',409);
  return db.$transaction(async tx=>{
    const run=await tx.animationRun.findFirst({where:{id:runId,sessionId,userId,session:{userId}},
      select:{version:true,status:true,eventSequence:true,updatedAt:true,session:{select:{currentVersion:true}},draft:{select:{cursor:true,updatedAt:true,payload:true}}}});
    if (!run) throw new AppError('ANIMATION_RUN_NOT_FOUND',404);
    if (run.session.currentVersion!==run.version || run.updatedAt.getTime()!==revision || !['waiting_input','completed'].includes(run.status)) throw conflict();
    const saved=run.draft;
    const script=run.status==='waiting_input';
    const current=saved?.payload?.value;
    // An agent can propose more than one script within the same run. Never
    // apply an old proposal or its clips to a later one with the same run ID.
    const applicable=current && current.script===script && (!script || saved.payload.step===run.eventSequence);
    if (payload===undefined) return {cursor:saved?.cursor ?? null,updatedAt:saved?.updatedAt,payload:applicable?current:null};
    if ((saved?.cursor ?? null)!==cursor) throw conflict();
    if (payload && (payload.script!==(run.status==='waiting_input') || (payload.script && payload.mix))) throw conflict();
    const assetIds=payload?.mix?referencedIds(payload.mix):[];
    if (assetIds.length>100) throw new AppError('ANIMATION_MEDIA_LIMIT',413);
    if (assetIds.length) {
      // Asset deletion serializes on this same owner lock. References in a
      // discarded draft never pin media in a later version of the project.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
      const count=await tx.asset.count({where:{userId,id:{in:assetIds},status:'active',deletedAt:null}});
      if (count!==assetIds.length) throw new AppError('INVALID_SOURCE',422);
    }
    // Serialize only the short write boundary. A new approval/version may
    // have committed while the optional media ownership lock was pending.
    const locked=await tx.$queryRaw`SELECT r.id FROM "AnimationRun" r JOIN "AnimationSession" s ON r."sessionId"=s.id
      WHERE r.id=${runId} AND r."userId"=${userId} AND s.id=${sessionId} AND s."userId"=${userId}
      AND r.version=s."currentVersion" AND r."updatedAt"=${run.updatedAt} AND r.status=${run.status}
      AND r."eventSequence"=${run.eventSequence} AND r."pendingEdit" IS NULL FOR SHARE OF r,s`;
    if (locked.length!==1) throw conflict();
    const change={cursor:randomUUID(),assetIds,payload:payload?{step:run.eventSequence,value:payload}:{}};
    if (saved) {
      const written=await tx.animationDraft.updateMany({where:{runId,cursor},data:change});
      if (written.count!==1) throw conflict();
    } else {
      const written=await tx.animationDraft.createMany({data:[{runId,...change}],skipDuplicates:true});
      if (written.count!==1) throw conflict();
    }
    return {cursor:change.cursor};
  });
}
