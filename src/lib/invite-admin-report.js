import { Prisma } from "@prisma/client";
import { cashBalance, creditTotals } from "./invite-report.js";
import { readInviteSettings } from "./domain/identity/invite-settings.js";

export async function adminInvitationReport(db, { page, currency, q }, scope) {
  const pageSize = 20;
  const filter = scope === "ordinary"
    ? Prisma.sql`u.role = 'user' AND (EXISTS(SELECT 1 FROM "User" i WHERE i."inviterId" = u.id)
      OR EXISTS(SELECT 1 FROM "InviteCommission" c WHERE c."inviterId" = u.id))`
    : scope === "all" ? Prisma.sql`u.role IN ('agent', 'user')` : Prisma.sql`u.role = 'agent'`;
  const pattern = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
  const search = q ? Prisma.sql`AND (u.email ILIKE ${pattern} OR u.name ILIKE ${pattern} OR u."agentNote" ILIKE ${pattern}
    OR u."inviteCode" ILIKE ${pattern} OR EXISTS(SELECT 1 FROM "InviteCodeAlias" a WHERE a."userId" = u.id AND a.code ILIKE ${pattern}))` : Prisma.empty;
  const [accounts, count, settings] = await Promise.all([
    db.$queryRaw`SELECT u.id,u.email,u.name,u.role,u.status,u."agentCommissionRate",u."agentNote",u."multiInviteCodeEnabled",u."inviteCode",
      u."inviterId",u."inviteSource",u."inviteCodeUsed",u."invitedAt",parent.email AS "inviterEmail",
      (SELECT count(*)::int FROM "User" i WHERE i."inviterId" = u.id) AS "inviteeCount"
      FROM "User" u LEFT JOIN "User" parent ON parent.id = u."inviterId"
      WHERE ${filter} ${search} ORDER BY u."createdAt" DESC,u.id DESC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`,
    db.$queryRaw`SELECT count(*)::int AS total FROM "User" u WHERE ${filter} ${search}`,
    readInviteSettings(db),
  ]);
  const ids = accounts.map(row => row.id);
  const where = { inviterId:{ in:ids }, currency };
  const [pending, adjustments, settled, credits] = await Promise.all([
    db.inviteCommission.groupBy({ by:["inviterId"], where:{ ...where, status:"pending" }, _sum:{ amountMinor:true, reversedMinor:true, settledMinor:true } }),
    db.commissionAdjustment.groupBy({ by:["inviterId"], where:{ ...where, settledAt:null }, _sum:{amountMinor:true} }),
    db.agentCommissionSettlementLog.groupBy({ by:["agentId"], where:{agentId:{in:ids},currency}, _sum:{amountMinor:true} }),
    db.inviteCreditReward.groupBy({ by:["inviterId"], where:{inviterId:{in:ids}}, _sum:{granted:true,reversed:true,expired:true} }),
  ]);
  const agents = accounts.map(user => {
    const sum = rows => rows.find(r => (r.agentId || r.inviterId) === user.id)?._sum;
    return { ...user, ...cashBalance(sum(pending), sum(adjustments), sum(settled)), ...creditTotals(sum(credits)) };
  });
  return { agents, total:count[0].total, page, pageSize, settings };
}

export async function inviteStats(db) {
  const [people, rewards] = await Promise.all([
    db.$queryRaw`SELECT count(DISTINCT u.id)::int AS inviters, count(*)::int AS invitees,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Order" o WHERE o."userId" = i.id AND o."amountMinor" > 0 AND o.status IN ('paid','partially_refunded')))::int AS paying
      FROM "User" i JOIN "User" u ON i."inviterId" = u.id WHERE u.role = 'user'`,
    db.inviteCreditReward.aggregate({ _sum:{granted:true,reversed:true,expired:true} }),
  ]);
  return { ...people[0], ...creditTotals(rewards._sum) };
}
