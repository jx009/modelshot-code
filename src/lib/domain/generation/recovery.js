import { prisma } from "../../prisma.js";
import { recoverLeases } from "./execution.js";

export async function recoverWork(db = prisma, now = new Date()) {
  const generation = await recoverLeases(db);
  const payments = await db.paymentEvent.findMany({ where: { state: { in: ["pending", "error"] }, attempts: { lt: 20 } }, take: 100 });
  const refunds = await db.refundRequest.findMany({ where: { status: "pending" }, take: 100 });
  const subscriptions = await db.subscriptionChange.findMany({ where: { state: "pending" }, take: 100 });
  const events = [
    ...payments.map(row => ({ kind: "payment", entityId: row.id })),
    ...refunds.map(row => ({ kind: "refund", entityId: row.id })),
    ...subscriptions.map(row => ({ kind: "subscription", entityId: row.id })),
  ];
  if (events.length) await db.outboxEvent.createMany({ data: events.map(event => ({ ...event, businessKey: `recover:${event.kind}:${event.entityId}:${Math.floor(+now / 60_000)}` })), skipDuplicates: true });
  return { generation, stages: events.length };
}
