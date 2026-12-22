import { randomUUID } from "node:crypto";
import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { assetUrl } from "../assets/service.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { settleReservation } from "../billing/ledger.js";
import { ACTIVE, TERMINAL, LIMITS } from "./contracts.js";
import { IMAGE_REQUEST_TIMEOUT_MS } from "../../ai/image-request.js";
import { enqueueRun } from "../creation/events.js";

export function safeProviderError(error, fallback) {
  if (error instanceof AppError) return error.code;
  const status = error?.status || error?.statusCode || error?.response?.status;
  const providerCode = error?.code || error?.error?.code || error?.cause?.code;
  const message = error?.error?.message || error?.message;
  const detail = [status && `HTTP ${status}`, providerCode && providerCode !== "Error" && providerCode, message]
    .filter(Boolean)
    .join(": ")
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
  return detail ? `${fallback}: ${detail}` : fallback;
}

async function lockOutput(tx, id) {
  const row = await tx.tryOn.findUnique({ where: { id }, select: { userId: true } });
  if (!row) return null;
  // All balance mutations take locks in user -> output order, including workers.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${row.userId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "TryOn" WHERE id = ${id} FOR UPDATE`;
  return tx.tryOn.findUnique({ where: { id } });
}

export async function claimOutput(id, db = prisma, now = new Date()) {
  return db.$transaction(async tx => {
    const output = await lockOutput(tx, id);
    if (!output || TERMINAL.includes(output.status) || output.leaseUntil && output.leaseUntil > now || output.nextAttemptAt && output.nextAttemptAt > now) return null;
    const previous = await tx.generationAttempt.findFirst({ where: { tryOnId: id }, orderBy: { fence: "desc" } });
    const reconcile = output.status !== "queued";
    const fence = output.fence + 1;
    const attempt = await tx.generationAttempt.create({ data: { tryOnId: id, fence, provider: output.provider, requestId: reconcile ? previous?.requestId : null, state: reconcile ? "reconciling" : "claimed" } });
    const updated = await tx.tryOn.update({ where: { id }, data: {
      fence, status: reconcile ? "reconciling" : "running", leaseUntil: new Date(+now + LIMITS.leaseMs), heartbeatAt: now, nextAttemptAt: null,
      ...(reconcile && !output.reconcileUntil ? { reconcileUntil: new Date(+now + LIMITS.reconcileMs) } : {}),
    } });
    return { output: updated, attempt, reconcile };
  });
}

export async function finishOutput(id, fence, { asset, resultData, errorCode, cancelled = false, costUsd, durationMs }, db = prisma) {
  return db.$transaction(async tx => {
    const output = await lockOutput(tx, id);
    if (!output || output.fence !== fence || TERMINAL.includes(output.status)) {
      if (asset && output && TERMINAL.includes(output.status) && output.originalAssetId !== asset.id) await tx.asset.updateMany({ where: { id: asset.id }, data: { status: "quarantined" } });
      return false;
    }
    const success = Boolean(asset || resultData);
    const status = success ? "succeeded" : cancelled ? "cancelled" : "failed";
    if (asset) {
      const stored = await tx.asset.findFirst({ where: { id: asset.id, userId: output.userId, status: "active" } });
      if (!stored) throw new Error("Deliverable asset unavailable");
      await tx.assetReference.upsert({ where: { assetId_entityId_kind: { assetId: asset.id, entityId: id, kind: "generation_output" } }, create: { assetId: asset.id, entityId: id, kind: "generation_output" }, update: {} });
    }
    await settleReservation(tx, output, success ? "capture" : "release");
    await tx.tryOn.update({ where: { id }, data: {
      status, leaseUntil: null, errorCode: errorCode || null,
      ...(resultData ? { resultData } : {}),
      ...(Number.isFinite(costUsd) && costUsd >= 0 ? { costUsd } : {}),
      ...(Number.isSafeInteger(durationMs) ? { durationMs } : {}),
      ...(asset ? { originalAssetId: asset.id, resultImage: assetUrl(asset.id) } : {}),
      qaStatus: "skipped", exportStatus: "skipped",
    } });
    await tx.generationAttempt.updateMany({ where: { tryOnId: id, fence }, data: { state: status, errorCode, endedAt: new Date() } });
    if (output.snapshot?.creationRunId) await enqueueRun(tx, output.snapshot.creationRunId, `output:${id}:${fence}`);
    return true;
  });
}

export async function deferOutput(claim, errorCode, retry, db, pollIntervalMs = 15_000) {
  return db.$transaction(async tx => {
    const output = await lockOutput(tx, claim.output.id);
    if (!output || output.fence !== claim.output.fence || TERMINAL.includes(output.status)) return;
    const until = output.reconcileUntil || new Date(Date.now() + LIMITS.reconcileMs);
    const availableAt = new Date(Date.now() + (retry ? 5000 * output.fence : pollIntervalMs));
    await tx.tryOn.update({ where: { id: output.id }, data: {
      status: retry ? "queued" : "reconciling", errorCode, leaseUntil: null,
      reconcileUntil: retry ? null : until,
      nextAttemptAt: availableAt,
    } });
    await tx.generationAttempt.update({ where: { id: claim.attempt.id }, data: { state: retry ? "retryable" : "reconciling", errorCode } });
    const dispatchKind = output.executionQueue === "creation-language" ? "creation-language" : "generate";
    await tx.outboxEvent.upsert({ where: { businessKey: `${dispatchKind}:${output.id}:${output.fence}` },
      create: { businessKey: `${dispatchKind}:${output.id}:${output.fence}`, kind: dispatchKind, entityId: output.id, availableAt }, update: {} });
  });
}

export async function cancelOutput(userId, id, db = prisma) {
  const result = await db.$transaction(async tx => {
    const output = await lockOutput(tx, id);
    if (!output || output.userId !== userId) throw new AppError("JOB_NOT_FOUND", 404);
    if (TERMINAL.includes(output.status)) return { status: output.status, cancelled: output.status === "cancelled" };
    if (output.status === "queued") {
      await settleReservation(tx, output, "release");
      await tx.tryOn.update({ where: { id }, data: { status: "cancelled", cancelRequestedAt: new Date(), leaseUntil: null, fence: { increment: 1 }, qaStatus: "skipped", exportStatus: "skipped" } });
      if (output.snapshot?.creationRunId) await enqueueRun(tx, output.snapshot.creationRunId, `cancel-output:${id}`);
      return { status: "cancelled", cancelled: true };
    }
    await tx.tryOn.update({ where: { id }, data: { cancelRequestedAt: new Date() } });
    return { status: "cancel_requested", cancelled: false };
  });
  return result;
}

export async function executeOutput(id, { db = prisma, store = objectStorage(), timeoutMs = IMAGE_REQUEST_TIMEOUT_MS } = {}) {
  const kind = await db.tryOn.findUnique({ where: { id }, select: { snapshot: true, executionQueue: true } });
  // A legacy/replayed dispatch may reach the old queue. Redirect without
  // starting a language request in an image or payment worker slot.
  if (kind?.executionQueue === "creation-language") {
    await db.outboxEvent.upsert({ where: { businessKey: `creation-language:${id}:redirect` },
      create: { businessKey: `creation-language:${id}:redirect`, kind: "creation-language", entityId: id }, update: {} });
    return;
  }
  if (kind?.snapshot?.kind === "language") {
    const { recoverLanguageCall } = await import("../studio/language.js");
    return recoverLanguageCall(id, db);
  }
  if (kind?.snapshot?.kind === "studio") {
    const { executeStudio } = await import("../studio/execution.js");
    return executeStudio(id, { db, store, timeoutMs });
  }
  // The try-on workflow is gone. A leftover job still has to end, otherwise
  // its reserved credits would stay held forever.
  const claim = await claimOutput(id, db);
  if (claim) await finishOutput(id, claim.output.fence, { errorCode: "WORKFLOW_RETIRED", cancelled: Boolean(claim.output.cancelRequestedAt) }, db);
}

export async function recoverLeases(db = prisma) {
  const expired = await db.tryOn.findMany({ where: { status: { in: ACTIVE }, OR: [{ leaseUntil: { lt: new Date() } }, { leaseUntil: null }] }, select: { id: true, fence: true, executionQueue: true }, take: 200 });
  for (const row of expired) {
    // A new durable dispatch record also repairs Redis data loss after earlier delivery.
    const key = `recovery:${row.id}:${row.fence}:${Math.floor(Date.now() / 60_000)}`;
    await db.outboxEvent.createMany({ data: [{ id: randomUUID(), businessKey: key, kind: row.executionQueue === "creation-language" ? "creation-language" : "generate", entityId: row.id }], skipDuplicates: true });
  }
  return expired.length;
}
