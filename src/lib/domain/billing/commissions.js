import { proportionalMinor } from "./catalog.js";
import { inviteTerms, readInviteSettings } from "../identity/invite-settings.js";

async function lockRewards(tx, inviterId) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${inviterId} FOR UPDATE`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`commission:${inviterId}`}, 0))::text`;
}

// The payment processors hold the buyer lock and call this inside the same
// transaction that credits the purchase. Manual backfills use the same order.
export async function recordPaidCommission(tx, order) {
  if (!["paid", "partially_refunded"].includes(order.status) || !["usd", "cny"].includes(order.currency) ||
      !Number.isSafeInteger(order.amountMinor) || order.amountMinor <= (order.refundedMinor || 0)) return;
  const buyer = await tx.user.findUnique({ where: { id: order.userId }, select: { inviterId: true } });
  if (!buyer?.inviterId || buyer.inviterId === order.userId) return;
  await lockRewards(tx, buyer.inviterId);
  const inviter = await tx.user.findUnique({ where: { id: buyer.inviterId } });
  if (inviter?.status !== "active") return;
  const where = { orderId: order.id };
  // A different role on a replay cannot turn one purchase into two rewards.
  if (await tx.inviteCommission.findUnique({ where }) || await tx.inviteCreditReward.findUnique({ where })) return;
  const { enabled, cash, rateBps, validityDays } = inviteTerms(inviter, await readInviteSettings(tx));
  if (!enabled || rateBps <= 0) return;
  const common = { inviterId: inviter.id, inviteeId: order.userId, orderId: order.id, rateBps };
  if (cash) {
    const amountMinor = proportionalMinor(order.amountMinor, rateBps, 10000);
    if (!amountMinor) return;
    await tx.inviteCommission.create({ data: { ...common, orderAmountMinor: order.amountMinor, amountMinor, currency: order.currency } });
    return { type: "commission", amountMinor, currency: order.currency };
  }
  if (order.type !== "credits") return;
  const snapshot = JSON.parse(order.metadata || "{}");
  const baseCredits = snapshot.baseCredits ?? snapshot.credits;
  if (!Number.isSafeInteger(snapshot.credits) || !Number.isSafeInteger(baseCredits) || baseCredits <= 0 || baseCredits > snapshot.credits) return;
  const granted = Math.floor(baseCredits * rateBps / 10000);
  if (!granted) return;
  const expiresAt = validityDays ? new Date(Date.now() + validityDays * 86400000) : null;
  const lot = await tx.creditLot.create({ data: { userId: inviter.id, remaining: granted, expiresAt } });
  await tx.inviteCreditReward.create({ data: { ...common, lotId: lot.id, baseCredits, granted, expiresAt } });
  await tx.user.update({ where: { id: inviter.id }, data: { credits: { increment: granted } } });
  await tx.creditTransaction.create({ data: { userId: inviter.id, type: "invite_reward", channel: "credits",
    amount: granted, businessKey: `invite-reward:${order.id}`, reason: order.id } });
  return { type: "credits", granted };
}

export function outstandingCreditRefund(row) {
  return Math.max(0, row.refundTarget - row.reversed - row.expired);
}

// Only the original reward lot is reclaimable. Never take a user's own
// purchases or reduce an amount already held by a generation task.
async function reconcileReward(tx, reward, refundTarget, now) {
  const lot = await tx.creditLot.findUnique({ where: { id: reward.lotId } });
  if (!lot || lot.userId !== reward.inviterId) throw new Error("Missing invitation credit lot");
  const available = lot.remaining - lot.reserved;
  const needed = outstandingCreditRefund({ ...reward, refundTarget });
  const reclaim = Math.min(available, needed);
  const expire = reward.expiresAt && reward.expiresAt <= now ? available - reclaim : 0;
  const debit = reclaim + expire;
  const reversed = reward.reversed + reclaim, expired = reward.expired + expire;
  const frozen = needed > reclaim;
  if (debit || frozen !== lot.frozen) {
    await tx.creditLot.update({ where: { id: lot.id }, data: { remaining: { decrement: debit }, frozen } });
  }
  if (debit || refundTarget !== reward.refundTarget) {
    await tx.inviteCreditReward.update({ where: { id: reward.id }, data: { refundTarget, reversed, expired } });
  }
  if (!debit) return;
  await tx.user.update({ where: { id: reward.inviterId }, data: { credits: { decrement: debit } } });
  for (const [type, amount, total] of [["invite_reversal", reclaim, reversed], ["invite_expiry", expire, expired]]) {
    if (amount) await tx.creditTransaction.create({ data: { userId: reward.inviterId, channel: "credits", type,
      amount: -amount, reason: reward.orderId, businessKey: `${type}:${reward.id}:${total}` } });
  }
}

export async function reverseCommission(tx, order, refundedMinor) {
  const where = { orderId: order.id };
  const commission = await tx.inviteCommission.findUnique({ where });
  if (!commission) {
    const reward = await tx.inviteCreditReward.findUnique({ where });
    if (!reward) return;
    await lockRewards(tx, reward.inviterId);
    const current = await tx.inviteCreditReward.findUnique({ where });
    const target = Math.min(current.granted, proportionalMinor(current.granted, refundedMinor, order.amountMinor));
    await reconcileReward(tx, current, Math.max(target, current.refundTarget), new Date());
    return;
  }
  await lockRewards(tx, commission.inviterId);
  const current = await tx.inviteCommission.findUnique({ where });
  const target = Math.min(current.amountMinor, proportionalMinor(current.amountMinor, refundedMinor, order.amountMinor));
  if (target <= current.reversedMinor) return;
  const net = current.amountMinor - target;
  // Reduce pending funds first. Only a newly overpaid amount creates a debt.
  const overpaid = Math.max(0, current.settledMinor - net);
  const previous = Math.max(0, current.settledMinor - (current.amountMinor - current.reversedMinor));
  const status = net > current.settledMinor ? "pending" : current.settledMinor ? "settled" : "cancelled";
  await tx.inviteCommission.update({ where: { id: current.id }, data: { reversedMinor: target, status,
    ...(status === "settled" && !current.settledAt ? { settledAt: new Date() } : {}) } });
  if (overpaid > previous) await tx.commissionAdjustment.create({ data: { inviterId: current.inviterId, commissionId: current.id,
    businessKey: `commission-refund:${current.id}:${target}`, amountMinor: previous - overpaid, currency: current.currency, reason: "payment_refund" } });
}

// Bounded batches also catch expired or refunded credits returned later by a
// cancelled reservation. Read again after locking to handle multiple workers.
export async function maintainInviteRewards(db, now = new Date()) {
  await db.pendingGoogleInvite.deleteMany({ where: { expiresAt: { lte: now } } });
  const due = await db.$queryRaw`
    SELECT r."inviterId", r.id FROM "CreditLot" l
    JOIN "InviteCreditReward" r ON r."lotId" = l.id
    WHERE (l."expiresAt" <= ${now} OR l.frozen) AND l.remaining > l.reserved
    ORDER BY l."expiresAt" ASC NULLS LAST LIMIT 25`;
  for (const row of due) await db.$transaction(async tx => {
    await lockRewards(tx, row.inviterId);
    const current = await tx.inviteCreditReward.findUnique({ where: { id: row.id } });
    if (current) await reconcileReward(tx, current, current.refundTarget, now);
  });
}
