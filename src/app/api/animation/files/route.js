import { requireUser } from "@/lib/require-user";
import { AppError, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { animationFile } from "@/lib/domain/studio/animation-agent";

/**
 * 读取动画工程当前版本的主文件及其预览文档。
 * GET /api/animation/files?sessionId=xxx
 *
 * 只以 JSON 返回：模型生成的 HTML 不能作为本站同源文档直接打开，预览由前端放进沙箱 iframe。
 */
export async function GET(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
    const query=new URL(request.url).searchParams;
    const sessionId=query.get("sessionId"),version=query.has("version") ? Number(query.get("version")) : undefined;
    if (version!==undefined && (!Number.isInteger(version) || version<1 || version>2147483647)) throw new AppError("INVALID_INPUT",422);
    if (!sessionId) throw new AppError("INVALID_INPUT", 400);
    return Response.json(await animationFile(user.id, sessionId, query.get("fileId"), version,query.get("compact")==="1"), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
