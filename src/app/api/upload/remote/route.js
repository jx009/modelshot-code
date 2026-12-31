import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, errorResponse, readJson } from "@/lib/http";
import { assetUrl, createImage } from "@/lib/domain/assets/service";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { downloadProviderImage } from "@/lib/infra/storage/download";

// 用户导入的文档里引用了网络图片时，由服务器代为取回并存成用户自己的图片。
// 只走 https、只连公网地址、不跟随跳转（由 downloadProviderImage 保证）；取不到就如实报错，由用户补传。
export async function POST(request) {
  try {
    const user = await requireUser();
    const { url } = await readJson(request, z.object({ url: z.string().min(8).max(2048) }).strict());
    await rateLimit("upload-remote", user.id, 90, 600);
    const address = url.startsWith("//") ? "https:" + url : url.replace(/^http:/i, "https:");
    let bytes;
    try { bytes = await downloadProviderImage(address); }
    catch (error) { throw error instanceof AppError ? error : new AppError("IMAGE_DOWNLOAD_REJECTED"); }
    const asset = await createImage(user.id, bytes);
    return Response.json({ assetId: asset.id, url: assetUrl(asset.id), width: asset.width, height: asset.height }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
