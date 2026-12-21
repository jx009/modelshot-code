import { prisma } from "./prisma.js";
import { Prisma } from "@prisma/client";
import { AppError } from "./http.js";
import { allocateInviteCode } from "./domain/identity/invite-codes.js";
export { generateInviteCode } from "./domain/identity/invite-codes.js";

export async function ensureInviteCode(userId, db = prisma) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { inviteCode: true, customInviteCode: true } });
    if (!user) throw new AppError("ACCOUNT_UNAVAILABLE", 404);
    if ((user.customInviteCode && user.inviteCode) || /^[A-Z0-9]{6}$/.test(user.inviteCode || "")) return user.inviteCode;
    const code = await allocateInviteCode(tx);
    if (user.inviteCode) await tx.inviteCodeAlias.upsert({ where: { code: user.inviteCode }, create: { code: user.inviteCode, userId }, update: {} });
    await tx.user.update({ where: { id: userId }, data: { inviteCode: code } });
    return code;
  });
}

export async function settleCommission(agentId, operatorId, remark, key, db = prisma, currency = "usd", requestedMinor = null) {
  if (!["cny", "usd"].includes(currency)) throw new AppError("INVALID_CURRENCY");
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED");
  if (typeof remark !== "string" || remark.trim().length < 3 || remark.length > 500) throw new AppError("SETTLEMENT_REASON_REQUIRED");
  if (requestedMinor !== null && (!Number.isSafeInteger(requestedMinor) || requestedMinor <= 0)) throw new AppError("INVALID_PAYOUT");
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`commission:${agentId}`}, 0))::text`;
    const actor = await tx.user.findUnique({ where: { id: operatorId } });
    const agent = await tx.user.findUnique({ where: { id: agentId } });
    if (actor?.status !== "active" || !["admin", "root"].includes(actor.role) || agent?.status !== "active" || !["agent", "user"].includes(agent.role)) throw new AppError("ADMIN_SCOPE_DENIED", 403);
    const businessKey = `settlement:${operatorId}:${key}`;
    const old = await tx.agentCommissionSettlementLog.findUnique({ where: { businessKey } });
    if (old) {
      if (old.agentId !== agentId || old.remark !== remark || old.currency !== currency || old.requestedMinor !== requestedMinor) throw new AppError("IDEMPOTENCY_CONFLICT", 409);
      return { amount: old.amountMinor / 100, count: old.settledRecordCount, pendingAfter: old.pendingMinorAfter / 100 };
    }
    const where = { inviterId: agentId, status: "pending", currency };
    const pending = await tx.inviteCommission.findMany({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, amountMinor: true, settledMinor: true, reversedMinor: true } });
    const adjustments = await tx.commissionAdjustment.aggregate({ where: { inviterId: agentId, currency, settledAt: null }, _sum: { amountMinor: true } });
    const adjustment = adjustments._sum.amountMinor || 0;
    const available = pending.reduce((sum, row) => sum + row.amountMinor - row.reversedMinor - row.settledMinor, adjustment);
    if (available <= 0) throw new AppError("NO_PAYABLE_COMMISSION", 409);
    const amountMinor = requestedMinor ?? available;
    if (amountMinor > available || amountMinor > 2147483647) throw new AppError("INVALID_PAYOUT", 409);
    const pendingMinorAfter = available - amountMinor;
    // Cover previously refunded payouts before any new cash is disbursed.
    let remaining = amountMinor - adjustment, count = 0;
    const settledAt = new Date(), full = [];
    for (const row of pending) {
      if (remaining <= 0) break;
      const due = row.amountMinor - row.reversedMinor - row.settledMinor;
      if (due <= 0) continue;
      const applied = Math.min(due, remaining);
      if (applied === due) full.push(row.id);
      else await tx.inviteCommission.update({ where: { id: row.id }, data: { settledMinor: { increment: applied } } });
      remaining -= applied;
      count++;
    }
    if (full.length) await tx.$executeRaw`UPDATE "InviteCommission" SET "settledMinor" = "amountMinor" - "reversedMinor",
      "status" = 'settled', "settledAt" = ${settledAt} WHERE "id" IN (${Prisma.join(full)}) AND "status" = 'pending'`;
    await tx.commissionAdjustment.updateMany({ where: { inviterId: agentId, currency, settledAt: null }, data: { settledAt } });
    await tx.agentCommissionSettlementLog.create({ data: { agentId, agentEmail: agent.email || "", agentName: agent.name,
      operatorId, remark, amountMinor, requestedMinor, currency, pendingMinorAfter, settledRecordCount: count, businessKey } });
    await tx.adminAuditLog.create({ data: { adminId: operatorId, action: "SETTLE_COMMISSION", targetUserId: agentId,
      detail: JSON.stringify({ amountMinor, currency, reason: remark, key }) } });
    return { amount: amountMinor / 100, count, pendingAfter: pendingMinorAfter / 100 };
  });
}

export function commissionView(row) {
  return { ...row, orderAmount: row.orderAmountMinor / 100, commissionRate: row.rateBps / 10000,
    commissionAmount: (row.amountMinor - row.reversedMinor) / 100,
    pendingAmount: Math.max(0, row.amountMinor - row.reversedMinor - row.settledMinor) / 100 };
}
