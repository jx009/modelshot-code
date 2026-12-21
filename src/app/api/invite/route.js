import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { prisma } from "@/lib/prisma";
import { readJson, errorResponse } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { changeInviteCode } from "@/lib/domain/identity/invite-codes";
import { inviteQuery, invitePage, inviteOverview } from "@/lib/invite-report";

export async function GET(request) {
  try {
    const { id } = await requireUser();
    const query = inviteQuery(new URL(request.url).searchParams);
    const data = query.tab === "overview" ? await inviteOverview(prisma, id, query.currency) : await invitePage(prisma, id, query);
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

const code = z.string().trim().regex(/^[a-zA-Z0-9]{4,20}$/);
const mutation = z.discriminatedUnion("action", [
  z.object({ action:z.literal("primary"), code }).strict(),
  z.object({ action:z.literal("add"), code }).strict(),
  z.object({ action:z.literal("toggle"), code, active:z.boolean() }).strict(),
]);

export async function POST(request) {
  try {
    const { id } = await requireUser();
    const input = await readJson(request, mutation);
    await rateLimit("invite-code", id, 20, 3600);
    return Response.json(await changeInviteCode(prisma, id, input));
  } catch (error) { return errorResponse(error); }
}
