import { requireUser } from "@/lib/require-user";
import { errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { prisma } from "@/lib/prisma";

/**
 * 获取动画工程文件内容
 * GET /api/animation/files?runId=xxx&path=index.html
 */
export async function GET(request) {
  try {
    const user = await requireUser();
    const env = await getCreationEnv(user.id);
    assertCreationAccess(env, { kind: "animation" });

    const url = new URL(request.url);
    const runId = url.searchParams.get("runId");
    const path = url.searchParams.get("path");

    if (!runId) throw new Error("MISSING_RUN_ID");

    const run = await prisma.animationRun.findUnique({
      where: { id: runId },
      include: {
        files: {
          where: path ? { path } : undefined,
          orderBy: { createdAt: "desc" }
        }
      }
    });

    if (!run || run.userId !== user.id) throw new Error("ANIMATION_RUN_NOT_FOUND");

    if (path) {
      // 返回单个文件最新版本
      const file = run.files.find(f => f.path === path);
      if (!file || file.content.length === 0) throw new Error("FILE_NOT_FOUND");

      return new Response(file.content, {
        headers: {
          "Content-Type": file.mimeType,
          "Cache-Control": "private, max-age=3600"
        }
      });
    }

    // 返回所有文件的最新版本
    const fileMap = new Map();
    for (const file of run.files) {
      if (!fileMap.has(file.path) && file.content.length > 0) {
        fileMap.set(file.path, {
          path: file.path,
          content: file.content,
          mimeType: file.mimeType,
          createdAt: file.createdAt
        });
      }
    }

    return Response.json({
      files: Array.from(fileMap.values())
    });

  } catch (error) {
    return errorResponse(error);
  }
}
