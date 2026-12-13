import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { previewKey } from "./preview.js";
import { scheduleCosRemoval } from "./cos-delivery.js";

export async function deleteAsset(userId, id, db = prisma) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const asset = await tx.asset.findFirst({ where: { id, userId, status: "active" }, include: { _count: { select: { references: true } } } });
    if (!asset) throw new AppError("ASSET_NOT_FOUND", 404);
    if (asset._count.references) throw new AppError("ASSET_IN_USE", 409);
    const drafts=await tx.animationDraft.findMany({where:{assetIds:{has:id},run:{userId,status:{in:["completed","waiting_input"]}}},
      select:{run:{select:{version:true,session:{select:{currentVersion:true}}}}}});
    if (drafts.some(({run})=>run.version===run.session.currentVersion)) throw new AppError("ASSET_IN_USE",409);
    await tx.asset.update({ where: { id }, data: { status: "deleted", deletedAt: new Date() } });
    return { ok: true };
  });
}

export async function cleanupStorage({ db = prisma, store = objectStorage(), now = new Date() } = {}) {
  const expiredItems = await db.libraryItem.findMany({ where: { deletedAt: { lt: new Date(+now - 30 * 86400_000) } }, take: 100 });
  for (const item of expiredItems) await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${item.userId} FOR UPDATE`;
    const removed = await tx.libraryItem.deleteMany({ where: { id: item.id, deletedAt: { lt: new Date(+now - 30 * 86400_000) } } });
    if (!removed.count) return;
    await tx.assetReference.deleteMany({ where: { entityId: item.id, kind: "library" } });
    if (!await tx.assetReference.count({ where: { assetId: item.assetId } })) await tx.asset.updateMany({ where: { id: item.assetId, status: "active" }, data: { status: "deleted", deletedAt: now } });
  });
  const assets = await db.asset.findMany({ where: { status: "deleted", deletedAt: { lt: new Date(+now - 7 * 86400_000) }, references: { none: {} } }, take: 100 });
  for (const asset of assets) {
    // COS deletes run in the mirror queue; an overseas outage must not stall
    // the scheduler that dispatches model generation work.
    await scheduleCosRemoval(asset, { db });
    if (asset.contentType.startsWith("image/")) for (const size of [320, 640, 1280]) await store.delete(previewKey(asset, size));
    await store.delete(asset.objectKey);
    if (asset.contentType.startsWith("video/")) await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${asset.userId} FOR UPDATE`;
      const posters = await tx.assetReference.findMany({ where: { entityId: asset.id, kind: "video_poster" }, select: { assetId: true } });
      await tx.assetReference.deleteMany({ where: { entityId: asset.id, kind: "video_poster" } });
      for (const poster of posters) if (!await tx.assetReference.count({ where: { assetId: poster.assetId } })) await tx.asset.updateMany({ where: { id: poster.assetId, userId: asset.userId, status: "active" }, data: { status: "deleted", deletedAt: now } });
      await tx.processingStep.deleteMany({ where: { entityId: asset.id, kind: { in: ["video-media", "video-share"] } } });
    });
    await db.asset.update({ where: { id: asset.id }, data: { status: "purged" } });
  }
  const exports = await db.exportJob.findMany({ where: { OR: [{ expiresAt: { lt: now }, objectKey: { not: null } }, { status: { in: ["failed", "cancelled"] }, updatedAt: { lt: new Date(+now - 86400_000) } }] }, take: 100 });
  for (const job of exports) {
    if (job.objectKey) await store.delete(job.objectKey);
    await db.$transaction(async tx => { await tx.exportJob.update({ where: { id: job.id }, data: { objectKey: null, status: "expired" } }); await tx.assetReference.deleteMany({ where: { entityId: job.id, kind: "export" } }); });
  }
  await db.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.verificationCode.deleteMany({ where: { expiresAt: { lt: new Date(+now - 86400_000) } } });
  return { assets: assets.length, exports: exports.length };
}

export async function cleanupOrphans({ db = prisma, store = objectStorage(), now = new Date() } = {}) {
  let cursor, scanned = 0, removed = 0;
  do {
    const page = await store.list(cursor);
    for (const object of page.Contents || []) {
      scanned++;
      if (!object.LastModified || +now - object.LastModified < 86400_000) continue;
      if (await db.asset.findUnique({ where: { objectKey: object.Key } }) || await db.exportJob.findFirst({ where: { objectKey: object.Key } })) continue;
      const parts = object.Key.split("/");
      if (parts.length !== 3 || !["upload", "original", "delivery", "exports"].includes(parts[1])) continue;
      // A stable original key may be awaiting database recovery; keep every active job's objects.
      const outputId = parts[2].split("_original")[0].split("_delivery_")[0];
      if (await db.tryOn.findFirst({ where: { id: outputId, status: { notIn: ["succeeded", "failed", "cancelled"] } } })) continue;
      await store.delete(object.Key); removed++;
    }
    cursor = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (cursor);
  return { scanned, removed };
}
