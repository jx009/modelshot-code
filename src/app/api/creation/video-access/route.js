import { videoEntryVisible } from "@/lib/creation/video-access";
import { errorResponse } from "@/lib/http";

export async function GET() {
  try {
    return Response.json({ visible: await videoEntryVisible() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
