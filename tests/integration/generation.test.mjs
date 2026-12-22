import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import Redis from "ioredis";
import { Queue } from "bullmq";
import { domainFixture } from "../support/domain-fixture.mjs";
import { usageSummary, compensateOutput } from "../../src/lib/domain/billing/ledger.js";
import { executeOutput, claimOutput, finishOutput, deferOutput, cancelOutput } from "../../src/lib/domain/generation/execution.js";
import { createImage } from "../../src/lib/domain/assets/service.js";
import { dispatchOutbox } from "../../src/lib/infra/queue/index.js";

let f;
const row = id => f.db.tryOn.findUnique({ where: { id } });
beforeAll(async () => { f = await domainFixture(); });
afterAll(async () => { await f?.cleanup(); });

it("captures only the delivered output, once, and releases the failed one", async () => {
  const user = await f.user(36);
  const batch = await f.submit(user, { count: 2 });
  await f.deliver(batch.tryonIds[0]);
  const failing = await claimOutput(batch.tryonIds[1], f.db);
  await finishOutput(batch.tryonIds[1], failing.output.fence, { errorCode: "PROVIDER_REJECTED" }, f.db);
  expect(await claimOutput(batch.tryonIds[0], f.db)).toBeNull();
  const usage = await usageSummary(user.id, f.db);
  expect([usage.totalCredits, usage.reservedCredits, usage.credits]).toEqual([18, 0, 18]);
  expect(await f.db.creditTransaction.count({ where: { userId: user.id, type: "consume" } })).toBe(1);
  expect(await f.db.creditTransaction.count({ where: { userId: user.id, type: "release" } })).toBe(1);
});

it("cancels queued work and rejects cross-owner cancellation", async () => {
  const user = await f.user(18);
  const batch = await f.submit(user);
  await expect(cancelOutput("someone-else", batch.tryonId, f.db)).rejects.toThrow("JOB_NOT_FOUND");
  await cancelOutput(user.id, batch.tryonId, f.db);
  await cancelOutput(user.id, batch.tryonId, f.db);
  expect((await usageSummary(user.id, f.db)).credits).toBe(18);
  expect(await claimOutput(batch.tryonId, f.db)).toBeNull();
});

it("rejects an expired worker completion, recovers a saved original and confirms once", async () => {
  const user = await f.user(18);
  const batch = await f.submit(user);
  const first = await claimOutput(batch.tryonId, f.db);
  await f.db.tryOn.update({ where: { id: batch.tryonId }, data: { leaseUntil: new Date(0) } });
  const second = await claimOutput(batch.tryonId, f.db);
  const asset = await createImage(user.id, f.image, { id: `${batch.tryonId}_original`, kind: "original" }, f.db, f.store);
  expect(await finishOutput(batch.tryonId, first.output.fence, { asset }, f.db)).toBe(false);
  expect(await finishOutput(batch.tryonId, second.output.fence, { asset }, f.db)).toBe(true);
  expect(await finishOutput(batch.tryonId, first.output.fence, { errorCode: "late" }, f.db)).toBe(false);
  expect((await row(batch.tryonId)).status).toBe("succeeded");
  expect(await f.db.creditTransaction.count({ where: { userId: user.id, type: "consume" } })).toBe(1);
});

it("quarantines a result that arrives after the job was closed", async () => {
  const user = await f.user(18);
  const batch = await f.submit(user);
  const claim = await claimOutput(batch.tryonId, f.db);
  await finishOutput(batch.tryonId, claim.output.fence, { errorCode: "RECONCILIATION_EXPIRED" }, f.db);
  expect((await usageSummary(user.id, f.db)).credits).toBe(18);
  const asset = await createImage(user.id, f.image, { kind: "original" }, f.db, f.store);
  expect(await finishOutput(batch.tryonId, claim.output.fence, { asset }, f.db)).toBe(false);
  expect((await f.db.asset.findUnique({ where: { id: asset.id } })).status).toBe("quarantined");
});

it("bills a completed output despite a concurrent cancellation request", async () => {
  const user = await f.user(18);
  const batch = await f.submit(user);
  const claim = await claimOutput(batch.tryonId, f.db);
  expect(await cancelOutput(user.id, batch.tryonId, f.db)).toMatchObject({ status: "cancel_requested" });
  const asset = await createImage(user.id, f.image, { kind: "original" }, f.db, f.store);
  await finishOutput(batch.tryonId, claim.output.fence, { asset }, f.db);
  expect((await row(batch.tryonId)).status).toBe("succeeded");
  expect((await usageSummary(user.id, f.db)).credits).toBe(0);
});

it("retries after rate limiting without reserving credits twice", async () => {
  const user = await f.user(36);
  const batch = await f.submit(user);
  await deferOutput(await claimOutput(batch.tryonId, f.db), "PROVIDER_RATE_LIMITED", true, f.db);
  expect((await row(batch.tryonId)).status).toBe("queued");
  expect((await usageSummary(user.id, f.db)).reservedCredits).toBe(18);
  await f.db.tryOn.update({ where: { id: batch.tryonId }, data: { nextAttemptAt: null } });
  await f.deliver(batch.tryonId);
  expect((await usageSummary(user.id, f.db))).toMatchObject({ credits: 18, reservedCredits: 0 });
});

it("closes a leftover try-on job and returns its credits", async () => {
  const user = await f.user(18);
  const batch = await f.submit(user);
  await f.db.tryOn.update({ where: { id: batch.tryonId }, data: { snapshot: { garment: { id: user.asset.id }, config: { garmentType: "top" } } } });
  await executeOutput(batch.tryonId, { db: f.db, store: f.store });
  expect(await row(batch.tryonId)).toMatchObject({ status: "failed", errorCode: "WORKFLOW_RETIRED" });
  expect((await usageSummary(user.id, f.db))).toMatchObject({ credits: 18, reservedCredits: 0 });
});

it("refunds the original cycle once, without increasing a new billing cycle", async () => {
  const user = await f.user(0, 1);
  const batch = await f.submit(user, { channel: "subscription" });
  await f.deliver(batch.tryonId);
  const old = await f.db.billingCycle.findFirst({ where: { userId: user.id } });
  await f.db.billingCycle.update({ where: { id: old.id }, data: { endsAt: new Date(Date.now() - 1) } });
  const paidId = randomUUID();
  await f.db.billingCycle.create({ data: { id: paidId, userId: user.id, plan: "standard", quota: 300, startsAt: new Date(), endsAt: new Date(Date.now() + 86400_000) } });
  await Promise.all(Array.from({ length: 5 }, () => compensateOutput(user.id, batch.tryonId, "fixture refund", f.db)));
  expect((await f.db.billingCycle.findUnique({ where: { id: old.id } })).used).toBe(0);
  expect((await usageSummary(user.id, f.db)).remaining).toBe(300);
  expect(await f.db.creditTransaction.count({ where: { userId: user.id, type: "refund" } })).toBe(1);
});

it("retains committed outbox work across Redis outage and deduplicates redelivery", async () => {
  const user = await f.user(18);
  await f.submit(user);
  await expect(dispatchOutbox(f.db, { add: async () => { throw new Error("Redis offline"); } })).rejects.toThrow("Redis offline");
  expect(await f.db.outboxEvent.count({ where: { deliveredAt: null } })).toBeGreaterThan(0);
  const connection = new Redis(f.environment.redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(`outbox-${randomUUID()}`, { connection });
  try {
    await dispatchOutbox(f.db, queue, 1000);
    const before = await queue.count();
    await dispatchOutbox(f.db, queue, 1000);
    expect(await queue.count()).toBe(before);
  } finally { await queue.obliterate({ force: true }); await queue.close(); await connection.quit(); }
});
