import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { errorResponse, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { manageVideoShare } from "@/lib/domain/studio/video-share";

const schema = z.object({ assetId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/), share: z.union([z.boolean(), z.literal("status")]) }).strict();

export async function POST(request) {
  try {
    const { assetId, share } = await readJson(request, schema, 512);
    const user = await requireUser();
    await rateLimit("video-share-manage", user.id, 100, 3600);
    return Response.json(await manageVideoShare(user.id, assetId, share), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
