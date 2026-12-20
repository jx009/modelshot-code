// One row per production run, including historical or deleted projects.
// Only chargeStep writes animation:<run>:<step>. Other ledger entries keep
// their own identities, even when a refund refers to one of these steps.
function usagePage(db, userId, skip, take) {
  return db.$queryRaw`
    WITH entries AS (
      SELECT id, amount, "createdAt",
        CASE WHEN type = 'consume' AND channel = 'credits' AND amount < 0 AND "tryOnId" IS NULL
          AND "businessKey" ~ '^animation:[a-zA-Z0-9_-]+:[0-9]+$'
          AND split_part("businessKey", ':', 2) NOT IN ('mp4', 'sample')
          THEN split_part("businessKey", ':', 2) END AS "runId"
      FROM "CreditTransaction"
      WHERE "userId" = ${userId} AND amount <> 0
    ), visible AS (
      SELECT max(id) AS id, max("createdAt") AS "createdAt", sum(amount) AS amount,
        "runId", CASE WHEN "runId" IS NOT NULL THEN count(*)::int END AS "paidSteps"
      FROM entries
      GROUP BY "runId", CASE WHEN "runId" IS NULL THEN id END
      ORDER BY max("createdAt") DESC, max(id) DESC
      LIMIT ${take} OFFSET ${skip}
    )
    SELECT v.id, v."createdAt", v.amount, v."paidSteps", c.type, c.channel, c."tryOnId", c."businessKey",
      s.name AS "projectName", r.version, r."tokenUsage"->>'operation' IN ('revoice','nativeBackfill') AS "voiceOnly"
    FROM visible v
    JOIN "CreditTransaction" c ON c.id = v.id AND c."userId" = ${userId}
    LEFT JOIN "AnimationRun" r ON r.id = v."runId" AND r."userId" = c."userId"
    LEFT JOIN "AnimationSession" s ON s.id = r."sessionId" AND s."userId" = c."userId"
    ORDER BY v."createdAt" DESC, v.id DESC`;
}

// Fetch one extra row so pagination remains accurate after hiding zero entries.
// Raw ledger reasons can contain internal IDs and are never sent to this UI.
export async function accountRecords(userId, { page = 1, tab = "all" } = {}, db) {
  const orderSize = 20, usageSize = 30;
  const [orderRows, transactionRows] = await Promise.all([
    tab === "usage" ? [] : db.order.findMany({
      where: { userId, type: "credits" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: orderSize + 1, skip: (page - 1) * orderSize,
      select: { id: true, amountMinor: true, refundedMinor: true, currency: true, status: true, createdAt: true },
    }),
    tab === "orders" ? [] : usagePage(db, userId, (page - 1) * usageSize, usageSize + 1),
  ]);
  const orders = orderRows.slice(0, orderSize), transactions = transactionRows.slice(0, usageSize);
  const taskIds = [...new Set(transactions.map(row => row.tryOnId).filter(Boolean))];
  const [credits, tasks] = await Promise.all([
    orders.length ? db.creditTransaction.groupBy({
      by: ["reason"], where: { userId, channel: "credits", type: { in: ["purchase", "payment_refund"] }, reason: { in: orders.map(row => row.id) } },
      _sum: { amount: true },
    }) : [],
    taskIds.length ? db.tryOn.findMany({ where: { userId, id: { in: taskIds } }, select: { id: true, snapshot: true } }) : [],
  ]);
  const creditsByOrder = new Map(credits.map(row => [row.reason, row._sum.amount || 0]));
  const tasksById = new Map(tasks.map(row => [row.id, row]));
  return {
    orders: orders.map(row => ({ ...row, creditedCredits: ["paid", "refunded"].includes(row.status) ? Math.max(0, creditsByOrder.get(row.id) || 0) : 0 })),
    transactions: transactions.map(({ id, type, channel, amount, createdAt, tryOnId, businessKey, paidSteps, projectName, version, voiceOnly }) => {
      const task = tasksById.get(tryOnId), snapshot = task?.snapshot || {};
      // Production steps have no TryOn. The original and its reversal share
      // the same business key once the refund prefix has been removed.
      const key = businessKey?.replace(/^refund:/, "");
      const operation = key?.startsWith("animation:mp4:") ? "animation-mp4"
        : key?.startsWith("voice-slot:") ? "voice-slot"
        : key?.startsWith("animation:sample:") ? "animation-sample"
        : key?.startsWith("animation:") ? "animation-production"
        : snapshot.animationRunId ? (snapshot.tool === "tts" ? "animation-speech" : "animation-media")
        : task ? snapshot.tool || (snapshot.kind === "language" ? snapshot.purpose : !snapshot.kind ? "generate" : null) : null;
      // 图像按 1K/2K/4K 记，视频按 480p/720p/1080p/4K 记；两套都要能显示到扣费记录里。
      const resolution = ["1K", "2K", "4K", "480p", "720p", "1080p"].includes(snapshot.pricing?.resolution) ? snapshot.pricing.resolution : null;
      // PostgreSQL sums integer columns as bigint. Only return display fields,
      // never the run key, provider metadata, raw reason or a prompt.
      const production = paidSteps ? {
        steps: paidSteps, voiceOnly: !!voiceOnly, version: version ?? null,
        title: projectName?.replace(/\s+/g, " ").trim() || null,
      } : null;
      return { id, type, channel, amount: Number(amount), createdAt, operation, resolution, ...(production ? { production } : {}) };
    }),
    pagination: { orders: { hasMore: orderRows.length > orderSize }, usage: { hasMore: transactionRows.length > usageSize } },
    page,
  };
}
