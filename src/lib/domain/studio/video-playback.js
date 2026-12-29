import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { savedAnimation } from "./animation-agent.js";

// Finished films only. A plan has no footage, and drafts stay in the owner's studio.
async function finishedJob(id, db) {
  const job = await db.tryOn.findFirst({
    where: { id, OR: ["video", "motion-render"].map(tool => ({ snapshot: { path: ["tool"], equals: tool } })) },
    select: { userId: true, status: true, resultData: true },
  });
  if (!job) throw new AppError("VIDEO_RECORD_NOT_FOUND", 404);
  if (job.status !== "succeeded") throw new AppError("VIDEO_RECORD_UNFINISHED", 409);
  const assetId = job.resultData?.assets?.[0]?.id;
  const asset = assetId && await db.asset.findFirst({
    where: { id: assetId, userId: job.userId, status: "active", contentType: { startsWith: "video/" } },
    select: { id: true, width: true, height: true },
  });
  if (!asset) throw new AppError("VIDEO_FILE_MISSING", 404);
  return { owner: job.userId, film: { kind: "mp4", src: `/api/admin/assets/${encodeURIComponent(asset.id)}`, width: asset.width, height: asset.height } };
}

// Opens the film behind one row of the admin video records. The caller has
// already checked the administrator role. Every opening is written to the audit
// log before any content is returned, and a failed write blocks playback.
export async function recordedFilm(adminId, id, options, db = prisma) {
  const run = await db.animationRun.findUnique({ where: { id }, select: { userId: true, status: true } });
  if (run && run.status !== "completed") throw new AppError("VIDEO_RECORD_UNFINISHED", 409);
  if(options?.picture!=null) {
    if(!run) throw new AppError("VIDEO_RECORD_NOT_FOUND",404);
    const businessKey=`read-film-art:${adminId}:${id}:${Math.floor(Date.now()/3600000)}`;
    await db.adminAuditLog.createMany({data:[{adminId,businessKey,action:"READ_VIDEO",targetUserId:run.userId,
      detail:JSON.stringify({recordId:id,reason:"generation_audit",pictures:true})}],skipDuplicates:true});
    return savedAnimation(id,options);
  }
  const { owner, film } = run ? { owner: run.userId, film: await savedAnimation(id, options) } : await finishedJob(id, db);
  await db.adminAuditLog.create({ data: { adminId, action: "READ_VIDEO", targetUserId: owner, detail: JSON.stringify({ recordId: id, reason: "generation_audit" }) } });
  return film;
}
