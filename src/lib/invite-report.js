import { AppError } from "./http.js";
import { ensureInviteCode, commissionView } from "./invite-service.js";
import { inviteTerms, readInviteSettings } from "./domain/identity/invite-settings.js";
import { outstandingCreditRefund } from "./domain/billing/commissions.js";

const paid = { status: { in: ["paid", "partially_refunded"] }, amountMinor: { gt: 0 } };
const pageSize = 15;
export function inviteQuery(params) {
  const page = Number(params.get("page"));
  return { currency: params.get("currency") === "cny" ? "cny" : "usd",
    page: Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100000) : 1,
    q: (params.get("q") || "").trim().slice(0, 128), tab: params.get("tab") || "overview" };
}

export function cashBalance(pending, adjustments, payouts) {
  return {
    pendingCommission: ((pending?.amountMinor || 0) - (pending?.reversedMinor || 0) - (pending?.settledMinor || 0) + (adjustments?.amountMinor || 0)) / 100,
    settledCommission: (payouts?.amountMinor || 0) / 100,
    adjustment: (adjustments?.amountMinor || 0) / 100,
  };
}

export function creditTotals(sum) {
  const { granted = 0, reversed = 0, expired = 0 } = sum || {};
  return { granted: granted || 0, reversed: reversed || 0, expired: expired || 0,
    netCredits: (granted || 0) - (reversed || 0) - (expired || 0) };
}

export async function inviteOverview(db, inviterId, currency) {
  const user = await db.user.findUnique({ where: { id: inviterId }, select: {
    status:true, role:true, inviteCode:true, customInviteCode:true, multiInviteCodeEnabled:true, agentCommissionRate:true,
  } });
  if (user?.status !== "active") throw new AppError("ACCOUNT_UNAVAILABLE", 403);
  const inviteCode = user.inviteCode && (user.customInviteCode || /^[A-Z0-9]{6}$/.test(user.inviteCode))
    ? user.inviteCode : await ensureInviteCode(inviterId, db);
  const config = await readInviteSettings(db);
  const terms = inviteTerms(user, config);
  const [byCode, aliases, paidInviteeCount, paidOrders, credits, available, history] = await Promise.all([
    db.user.groupBy({ by: ["inviteCodeUsed"], where: { inviterId }, _count: { _all: true } }),
    db.inviteCodeAlias.findMany({ where: { userId: inviterId, ...(user.multiInviteCodeEnabled ? {} : { managed: false }) },
      select: { code:true, isActive:true, managed:true }, orderBy: { createdAt: "desc" } }),
    db.user.count({ where: { inviterId, orders: { some: paid } } }),
    db.order.groupBy({ by:["currency"], where: { ...paid, User: { inviterId } },
      _count:{_all:true}, _sum:{amountMinor:true, refundedMinor:true} }),
    db.inviteCreditReward.aggregate({ where: { inviterId }, _sum: { granted: true, reversed: true, expired: true } }),
    db.$queryRaw`SELECT COALESCE(sum(l.remaining - l.reserved), 0)::int AS credits
      FROM "InviteCreditReward" r JOIN "CreditLot" l ON r."lotId" = l.id
      WHERE r."inviterId" = ${inviterId} AND l."userId" = ${inviterId} AND NOT l.frozen
        AND (l."expiresAt" IS NULL OR l."expiresAt" > ${new Date()})`,
    !terms.cash ? db.inviteCommission.findFirst({ where: { inviterId }, select: { id:true } }) : null,
  ]);
  const showCash = terms.cash || !!history;
  const balances = {};
  if (showCash) {
    const [pending, adjustments, payouts] = await Promise.all([
      db.inviteCommission.groupBy({ by:["currency"], where:{ inviterId, status:"pending" }, _sum:{ amountMinor:true, reversedMinor:true, settledMinor:true } }),
      db.commissionAdjustment.groupBy({ by:["currency"], where:{ inviterId, settledAt:null }, _sum:{ amountMinor:true } }),
      db.agentCommissionSettlementLog.groupBy({ by:["currency"], where:{ agentId:inviterId }, _sum:{ amountMinor:true } }),
    ]);
    for (const unit of ["cny","usd"]) {
      const sum = rows => rows.find(row => row.currency === unit)?._sum;
      const orders = sum(paidOrders);
      balances[unit] = {
        ...cashBalance(sum(pending), sum(adjustments), sum(payouts)),
        ...(terms.cash && { totalOrderAmount: ((orders?.amountMinor || 0) - (orders?.refundedMinor || 0))/100 }),
      };
    }
  }
  const counts = new Map(byCode.map(row => [row.inviteCodeUsed, row._count._all]));
  const codes = [{ code: inviteCode, primary:true, isActive:true }, ...aliases].map(row => ({...row, count: counts.get(row.code) || 0}));
  return { terms, inviteCode, codes, multi: user.multiInviteCodeEnabled, showCash, balances,
    summary: { currency, inviteeCount: byCode.reduce((n, row) => n + row._count._all, 0), paidInviteeCount,
      orderCount:paidOrders.reduce((n,row) => n + row._count._all, 0), availableCredits:available[0].credits,
      ...creditTotals(credits._sum), ...balances[currency] } };
}

export async function invitePage(db, inviterId, { page, q, currency, tab }, admin = false) {
  const options = { skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ createdAt: "desc" }, { id: "desc" }] };
  const result = (rows, total) => ({ rows, total, page, pageSize });
  if (tab === "invitees") {
    const where = { inviterId, ...(q ? { OR: [
      { inviteCodeUsed: { contains: q.toUpperCase() } },
      ...(q.includes("@") ? [{ email: { equals: q, mode: "insensitive" } }] : []),
    ] } : {}) };
    const [users,total] = await Promise.all([
      db.user.findMany({ ...options, where, orderBy: [{ invitedAt:"desc" }, { id:"desc" }],
        select: { id:true, email:true, invitedAt:true, inviteCodeUsed:true, _count: { select: { orders: { where: paid } } } } }),
      db.user.count({ where }),
    ]);
    return result(users.map(({id,email,invitedAt,inviteCodeUsed,_count}) => ({
      id, emailMasked: admin ? email : email?.replace(/^(.).*(@.*)$/, "$1***$2") || "—",
      invitedAt, inviteCodeUsed, orderCount:_count.orders,
    })), total);
  }
  if (tab === "credits") {
    const where = { inviterId };
    const [rows,total] = await Promise.all([
      db.inviteCreditReward.findMany({ ...options, where, select: {
        id:true, createdAt:true, expiresAt:true, baseCredits:true, granted:true, expired:true, reversed:true,
        refundTarget:true, rateBps:true, ...(admin && { orderId:true }),
      } }), db.inviteCreditReward.count({ where }),
    ]);
    return result(rows.map(row => ({...row, outstanding: outstandingCreditRefund(row) })), total);
  }
  if (tab === "commissions") {
    const where = { inviterId, currency };
    const [rows,total] = await Promise.all([
      db.inviteCommission.findMany({ ...options, where, select: {
        id:true, createdAt:true, orderAmountMinor:true, rateBps:true, amountMinor:true, currency:true,
        status:true, settledAt:true, settledMinor:true, reversedMinor:true, ...(admin && { orderId:true }),
      } }), db.inviteCommission.count({ where }),
    ]);
    return result(rows.map(commissionView), total);
  }
  if (tab === "settlements") {
    const where = { agentId:inviterId, currency };
    const [rows,total] = await Promise.all([
      db.agentCommissionSettlementLog.findMany({ ...options, where, select: {
        id:true, createdAt:true, amountMinor:true, currency:true, settledRecordCount:true, pendingMinorAfter:true, ...(admin && { remark:true }),
      } }), db.agentCommissionSettlementLog.count({ where }),
    ]);
    return result(rows, total);
  }
  throw new AppError("INVALID_INPUT");
}
