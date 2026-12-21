import { z } from "zod";
import { AppError } from "../../http.js";
import { inviteSettingsSchema, readInviteSettings, settingsKey } from "./invite-settings.js";
import { auditedOperation } from "./admin-operation.js";
import { recordPaidCommission, reverseCommission } from "../billing/commissions.js";
import { mutateInviteCode } from "./invite-codes.js";

const reason = z.string().trim().min(3).max(500);
const agentId = z.string().min(1).max(128);
export const adminInviteSchema = z.discriminatedUnion("action", [
  z.object({ action:z.literal("settings"), settings:inviteSettingsSchema, reason }).strict(),
  z.object({ action:z.literal("account"), agentId, agentCommissionRate:z.number().min(0).max(1).nullable().optional(),
    agentNote:z.string().trim().max(500).optional(), multiInviteCodeEnabled:z.boolean().optional(), reason }).strict(),
  z.object({ action:z.literal("bind"), agentId, email:z.string().trim().toLowerCase().max(254).email(),
    backfill:z.boolean(), reason }).strict(),
  z.object({ action:z.literal("code"), agentId, code:z.string().trim().regex(/^[a-zA-Z0-9]{4,20}$/),
    active:z.boolean().optional(), reason }).strict(),
]);

async function bindOrBackfill(tx, input) {
  // Admin corrections are serialized. The buyer lock matches both payment processors.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('invite-admin-binding', 0))::text`;
  const address = await tx.user.findUnique({ where: { email:input.email }, select:{id:true} });
  if (!address) throw new AppError("INVITEE_NOT_FOUND", 404);
  if (address.id === input.agentId) throw new AppError("INVITE_CYCLE", 409);
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${address.id} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.agentId} FOR UPDATE`;
  const buyer = await tx.user.findUnique({ where:{id:address.id} });
  const inviter = await tx.user.findUnique({ where:{id:input.agentId} });
  for (const user of [buyer, inviter]) {
    if (user?.status !== "active" || !["user","agent"].includes(user.role)) throw new AppError("ADMIN_SCOPE_DENIED", 403);
  }
  if (!(await readInviteSettings(tx)).enabled) throw new AppError("INVITE_DISABLED", 409);
  if (buyer.inviterId && (buyer.inviterId !== inviter.id || !input.backfill)) throw new AppError("INVITEE_ALREADY_BOUND", 409);
  if (!buyer.inviterId) {
    const cycle = await tx.$queryRaw`WITH RECURSIVE chain AS (
      SELECT id, "inviterId" FROM "User" WHERE id = ${inviter.id}
      UNION SELECT u.id, u."inviterId" FROM "User" u JOIN chain c ON c."inviterId" = u.id
    ) SELECT id FROM chain WHERE id = ${buyer.id} LIMIT 1`;
    if (cycle.length) throw new AppError("INVITE_CYCLE", 409);
    const result = await tx.user.updateMany({ where:{ id:buyer.id, inviterId:null }, data:{
      inviterId:inviter.id, invitedAt:new Date(), inviteSource:"admin",
    } });
    if (!result.count) throw new AppError("INVITEE_ALREADY_BOUND", 409);
  }
  const rewarded = [];
  if (input.backfill) {
    // Only explicit, audited corrections can pay previously uncredited orders.
    const orders = await tx.$queryRaw`SELECT o.* FROM "Order" o
      WHERE o."userId" = ${buyer.id} AND o.status IN ('paid','partially_refunded')
        AND o."amountMinor" > o."refundedMinor" AND o."manualReview" = false
        AND (o.type = 'credits' OR ${inviter.role === "agent"})
        AND NOT EXISTS (SELECT 1 FROM "InviteCommission" c WHERE c."orderId" = o.id)
        AND NOT EXISTS (SELECT 1 FROM "InviteCreditReward" r WHERE r."orderId" = o.id)
      ORDER BY o."createdAt", o.id LIMIT 31`;
    for (const order of orders.slice(0,30)) {
      const reward = await recordPaidCommission(tx, order);
      if (!reward) continue;
      if (order.refundedMinor) await reverseCommission(tx, order, order.refundedMinor);
      rewarded.push(order.id);
    }
    if (orders.length > 30 && !rewarded.length) throw new AppError("NO_ELIGIBLE_REWARDS", 409);
    return { audit:{targetId:buyer.id, inviterId:inviter.id, newlyBound:!buyer.inviterId, rewarded},
      response:{count:rewarded.length, more:orders.length > 30} };
  }
  return { audit:{targetId:buyer.id, inviterId:inviter.id, newlyBound:true}, response:{count:0} };
}

export async function manageInvitation(db, adminId, key, input) {
  const minRole = input.action === "settings" ? "root" : "admin";
  return auditedOperation(adminId, key, "INVITE_" + input.action.toUpperCase(), input, async tx => {
    if (input.action === "settings") {
      const before = await readInviteSettings(tx);
      const value = JSON.stringify(input.settings);
      await tx.systemConfig.upsert({ where:{key:settingsKey}, create:{key:settingsKey, value}, update:{value} });
      return { audit: { before, after:input.settings } };
    }
    if (input.action === "bind") return bindOrBackfill(tx, input);
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.agentId} FOR UPDATE`;
    const target = await tx.user.findUnique({ where:{id:input.agentId} });
    if (!target || !["user","agent"].includes(target.role)) throw new AppError("ADMIN_SCOPE_DENIED", 403);
    if (input.action === "code") {
      await mutateInviteCode(tx, target.id, { ...input, action:input.active == null ? "add" : "toggle" });
      return { audit:{targetId:target.id, code:input.code, active:input.active ?? true} };
    }
    if (input.agentCommissionRate !== undefined && target.role !== "agent") throw new AppError("ADMIN_SCOPE_DENIED", 403);
    const { agentCommissionRate, agentNote, multiInviteCodeEnabled } = input;
    await tx.user.update({ where:{id:target.id}, data:{agentCommissionRate, agentNote, multiInviteCodeEnabled} });
    return { audit:{targetId:target.id, before:{rate:target.agentCommissionRate, note:target.agentNote, multi:target.multiInviteCodeEnabled}, after:input} };
  }, db, minRole);
}
