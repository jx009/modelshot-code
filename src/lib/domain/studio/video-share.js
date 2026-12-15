import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { assertCreationAccess, getCreationEnv } from "../../creation/access.js";
import { issueFilmShare, ownerFilmShare, validFilmShare } from "./film-share.js";

const unavailable = () => new AppError("VIDEO_SHARE_UNAVAILABLE", 404);
const shareKey = entityId => ({ entityId, kind: "video-share" });

// A studio layer can point at an upload, so its client-supplied type is not
// evidence of a finished film. Require the successful job's output manifest.
async function finishedVideo(id, userId, db) {
  const asset = await db.asset.findFirst({
    where: { id, ...(userId ? { userId } : {}), status: "active", deletedAt: null, contentType: "video/mp4" },
    select: { userId: true, objectKey: true, bytes: true, width: true, height: true,
      references: { where: { kind: "generation_output" }, select: { entityId: true }, take: 1 } },
  });
  const jobId = asset?.references[0]?.entityId;
  if (!jobId) throw unavailable();
  const job = await db.tryOn.findFirst({
    where: { id: jobId, userId: asset.userId, status: "succeeded", archivedAt: null },
    select: { snapshot: true, resultData: true },
  });
  const tool = job?.snapshot?.tool;
  if (!["video", "motion-render"].includes(tool) || job.resultData?.assets?.[0]?.id !== id) throw unavailable();
  assertCreationAccess(await getCreationEnv(asset.userId, { db, publishedPlayback: !userId }), { kind: tool === "video" ? "video" : "motion" });
  return asset;
}

export async function manageVideoShare(userId, id, share, db = prisma) {
  if (!userId) throw unavailable();
  await finishedVideo(id, userId, db);
  const key = shareKey(id);
  const existing = await db.processingStep.findUnique({ where: { entityId_kind: key } });
  const current = ownerFilmShare(existing?.report, `mp4.${id}`);
  if (share === "status" || (share && current.expiresAt)) return current;
  if (!share) {
    if (existing) {
      const removed = await db.processingStep.deleteMany({ where: { id: existing.id, updatedAt: existing.updatedAt } });
      if (!removed.count) throw new AppError("VIDEO_SHARE_CHANGED", 409);
    }
    return { link: null, expiresAt: null };
  }
  const report = issueFilmShare();
  // Concurrent clicks must never replace a link another tab has just received.
  if (existing) {
    const changed = await db.processingStep.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data: { report } });
    if (!changed.count) throw new AppError("VIDEO_SHARE_CHANGED", 409);
  } else {
    const created = await db.processingStep.createMany({ data: [{ ...key, state: "complete", report }], skipDuplicates: true });
    if (!created.count) throw new AppError("VIDEO_SHARE_CHANGED", 409);
  }
  return ownerFilmShare(report, `mp4.${id}`);
}

export async function sharedVideo(id, token, db = prisma) {
  const row = await db.processingStep.findUnique({ where: { entityId_kind: shareKey(id) }, select: { report: true } });
  if (!validFilmShare(row?.report, token)) throw unavailable();
  return finishedVideo(id, undefined, db);
}
