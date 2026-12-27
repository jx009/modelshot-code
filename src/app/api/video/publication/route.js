import { requireUser } from "@/lib/require-user";
import { errorResponse, readJson, AppError } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { changePublication, filmId, filmInput, publicationStatus } from "@/lib/server/published-films";

const headers={"Cache-Control":"private, no-store"};
export async function GET(request) {
  try {
    const user=await requireUser();
    const id=new URL(request.url).searchParams.get("runId");
    if (!filmId.safeParse(id).success) throw new AppError("INVALID_INPUT");
    await rateLimit("publication-status",user.id,100,60);
    return Response.json(await publicationStatus(user.id,id),{headers});
  } catch (error) { return errorResponse(error); }
}
export async function POST(request) {
  try {
    const user=await requireUser();
    const input=await readJson(request,filmInput,40000);
    if(input.action==="submit") await rateLimit("publication-submit",user.id,12,3600);
    return Response.json(await changePublication(user.id,input),{headers});
  } catch (error) { return errorResponse(error); }
}
