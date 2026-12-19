import { requireUser } from "@/lib/require-user";
import { errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { projectCovers } from "@/lib/domain/studio/project-covers";
import { projectProgress } from "@/lib/domain/studio/animation-progress";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
    const query = new URL(request.url).searchParams, ids = query.getAll("id");
    const result = query.get("progress") === "1"
      ? { projects:await projectProgress(prisma, user.id, ids, query.getAll("cursor")) }
      : { covers:await projectCovers(user.id, ids) };
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
