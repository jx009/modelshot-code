import { z } from "zod";
import { readJson, errorResponse } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { settleCommission } from "@/lib/invite-service";
import { inviteQuery, invitePage, inviteOverview } from "@/lib/invite-report";
import { adminInvitationReport, inviteStats } from "@/lib/invite-admin-report";
import { adminInviteSchema, manageInvitation } from "@/lib/domain/identity/invite-admin";

export async function GET(req) {
  try {
    const auth = await requireAdmin(req);
    if (auth.response) return auth.response;
    const params = new URL(req.url).searchParams;
    const agentId = params.get("agentId");
    const query = inviteQuery(params);
    let data;
    if (query.tab === "stats") data = await inviteStats(prisma);
    else if (agentId) data = query.tab === "overview" ? await inviteOverview(prisma, agentId, query.currency)
      : await invitePage(prisma, agentId, query, true);
    else data = { ...await adminInvitationReport(prisma, query, params.get("scope")), canConfigure:auth.user.role === "root" };
    return Response.json(data, { headers: { "Cache-Control":"private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req) {
  try {
    const auth = await requireAdmin(req);
    if (auth.response) return auth.response;
    const input = await readJson(req, adminInviteSchema);
    return Response.json(await manageInvitation(prisma, auth.user.id, req.headers.get("idempotency-key"), input));
  } catch (error) { return errorResponse(error); }
}

export async function POST(req) {
  try {
    const auth = await requireAdmin(req);
    if (auth.response) return auth.response;
    const {agentId, remark, currency, amountMinor} = await readJson(req, z.object({
      agentId:z.string().min(1).max(128), remark:z.string().trim().min(3).max(500),
      currency:z.enum(["cny","usd"]).default("usd"), amountMinor:z.number().int().positive().max(2147483647).optional(),
    }).strict());
    const result = await settleCommission(agentId, auth.user.id, remark, req.headers.get("idempotency-key"), prisma, currency, amountMinor);
    return Response.json({ ok:true, ...result });
  } catch (error) { return errorResponse(error); }
}
