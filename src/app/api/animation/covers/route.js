import { requireUser } from "@/lib/require-user";
import { errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { projectCovers } from "@/lib/domain/studio/project-covers";

export async function GET(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
    const ids = new URL(request.url).searchParams.getAll("id");
    const covers = await projectCovers(user.id, ids);
    return Response.json({ covers }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
