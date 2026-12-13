import { requireUser } from "@/lib/require-user";
import { assertCreationAccess, getCreationEnv } from "@/lib/creation/access";
import { errorResponse } from "@/lib/http";
import { speechPreview } from "@/lib/domain/studio/speech-preview";

export async function GET(request) {
  try {
    const user=await requireUser();
    assertCreationAccess(await getCreationEnv(user.id),{kind:"animation"});
    return await speechPreview(request,false,user.id);
  } catch(error) {return errorResponse(error);}
}
