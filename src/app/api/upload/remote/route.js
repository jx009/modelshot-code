import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, errorResponse, readJson } from "@/lib/http";
import { assetUrl, createImage } from "@/lib/domain/assets/service";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { downloadArticleImage } from "@/lib/infra/storage/download";

// 用户导入的文档里引用了网络图片时，由服务器代为取回并存成用户自己的图片。
// 只走 HTTPS、只连公网地址、不跟随跳转。错误里不带原始链接、签名或图床响应。
export async function POST(request) {
  try {
    const user = await requireUser();
    const { url } = await readJson(request, z.object({ url: z.string().min(8).max(2048) }).strict());
    await rateLimit("upload-remote", user.id, 90, 600);
    const address = url.startsWith("//") ? "https:" + url : url.replace(/^http:/i, "https:");
    let bytes;
    try { bytes = await downloadArticleImage(address); }
    catch (error) {
      if (error instanceof AppError) throw error;
      if (["ABORT_ERR", "ETIMEDOUT"].includes(error?.code)) throw new AppError("IMAGE_DOWNLOAD_TIMEOUT", 504, true);
      throw new AppError("IMAGE_CONNECTION_FAILED", 502, true);
    }
    const asset = await createImage(user.id, bytes);
    return Response.json({ assetId: asset.id, url: assetUrl(asset.id), width: asset.width, height: asset.height }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
