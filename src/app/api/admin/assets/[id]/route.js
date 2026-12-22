import { prisma } from "../../../../../lib/prisma.js";
import { requireAdmin } from "../../../../../lib/admin-auth.js";
import { AppError, errorResponse } from "../../../../../lib/http.js";
import { objectStorage } from "../../../../../lib/infra/storage/s3.js";
import { assetDeliveryUrl } from "../../../../../lib/domain/assets/cos-delivery.js";
import { byteRange } from "../../../../../lib/domain/assets/range.js";

// A player reads one film with many Range requests. Keep a single audit entry per
// administrator, file and hour, whichever range is requested first.
async function streamVideo(request, asset, adminId) {
  const businessKey = `read-asset:${adminId}:${asset.id}:${Math.floor(Date.now() / 3600000)}`;
  await prisma.adminAuditLog.createMany({ data: [{ adminId, action: "READ_ASSET", businessKey, targetUserId: asset.userId, detail: JSON.stringify({ assetId: asset.id, reason: "generation_audit" }) }], skipDuplicates: true });
  const headers = { "Content-Type": asset.contentType, "Content-Length": String(asset.bytes), "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const range = request.headers.get("range");
  if (!range) return new Response(await objectStorage().stream(asset.objectKey, undefined, request.signal), { headers });
  let slice;
  try { slice = byteRange(range, asset.bytes); }
  catch { return new Response(null, { status: 416, headers: { "Cache-Control": "private, no-store", "Content-Range": `bytes */${asset.bytes}` } }); }
  const { start, end } = slice;
  return new Response(await objectStorage().stream(asset.objectKey, `bytes=${start}-${end}`, request.signal), { status: 206,
    headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${asset.bytes}` } });
}

export async function GET(request, context) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;
    const { id } = await context.params;
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset || asset.status !== "active") throw new AppError("ASSET_NOT_FOUND", 404);
    if (asset.contentType.startsWith("video/")) return await streamVideo(request, asset, auth.user.id);
    await prisma.adminAuditLog.create({ data: { adminId: auth.user.id, action: "READ_ASSET", targetUserId: asset.userId, detail: JSON.stringify({ assetId: id, reason: "generation_audit" }) } });
    if (new URL(request.url).searchParams.get("delivery") !== "proxy") {
      const url = await assetDeliveryUrl(asset, 0).catch(() => null);
      if (url) return new Response(null, { status: 307, headers: { Location: url, "Cache-Control": "private, no-store", "X-Asset-Delivery": "cdn" } });
    }
    return new Response(await objectStorage().get(asset.objectKey), { headers: { "Content-Type": asset.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return errorResponse(error); }
}
