import { expect, it, vi } from "vitest";
import { executeOutput } from "../../src/lib/domain/generation/execution.js";

const settle = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../../src/lib/infra/storage/s3.js", () => ({ objectStorage: () => ({}) }));
vi.mock("../../src/lib/domain/billing/ledger.js", () => ({ settleReservation: settle }));

function database(output) {
  const attempts = [];
  const db = {
    $queryRaw: async () => [], $transaction: work => work(db),
    tryOn: { findUnique: async () => ({ ...output }), update: async ({ data }) => Object.assign(output, data) && { ...output } },
    generationAttempt: { findFirst: async () => null, create: async ({ data }) => { attempts.push(data); return { id: "attempt", ...data }; }, updateMany: async () => ({ count: 1 }) },
    outboxEvent: { upsert: vi.fn() },
  };
  return { db, output, attempts };
}

it("ends a leftover try-on job and releases its credits exactly once", async () => {
  const { db, output } = database({ id: "old", userId: "owner", status: "queued", fence: 0, provider: "openai", snapshot: { garment: { id: "garment" }, config: { garmentType: "top" } } });
  await executeOutput("old", { db, store: {} });
  expect(output).toMatchObject({ status: "failed", errorCode: "WORKFLOW_RETIRED", leaseUntil: null });
  expect(settle).toHaveBeenCalledExactlyOnceWith(db, expect.objectContaining({ id: "old" }), "release");
  await executeOutput("old", { db, store: {} });
  expect(settle).toHaveBeenCalledTimes(1);
  expect(db.outboxEvent.upsert).not.toHaveBeenCalled();
});
