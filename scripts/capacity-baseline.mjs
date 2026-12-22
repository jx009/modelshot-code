import os from "node:os";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { domainFixture } from "../tests/support/domain-fixture.mjs";
import { saveDocument } from "../src/lib/domain/studio/documents.js";
import { submitStudioJob } from "../src/lib/domain/studio/jobs.js";
import { cancelOutput } from "../src/lib/domain/generation/execution.js";
import { reconcileLedger } from "../src/lib/domain/billing/reconciliation.js";
import { TOOLS } from "../src/lib/studio/tools.js";

const f = await domainFixture();
try {
  const user = await f.user(1800);
  const layer = { id: "selected", type: "image", name: "source", assetId: user.asset.id, x: 0, y: 0, width: 320, height: 480, pixelWidth: user.asset.width, pixelHeight: user.asset.height };
  const doc = await saveDocument(user.id, { name: "Capacity canvas", content: { schemaVersion: 1, layers: [layer], messages: [], jobs: [] } }, f.db);
  const input = { tool: "edit", documentId: doc.id, documentVersion: doc.version, targetId: "selected", assetId: user.asset.id, params: { prompt: "Preserve product" } };
  const deps = { config: { imageModel: "fixture" }, capabilities: { tools: TOOLS.map(tool => ({ ...tool, available: true })) } };
  const submit = key => submitStudioJob(user.id, input, key, f.db, deps);
  const started = performance.now(), repeated = randomUUID();
  const latencies = await Promise.all(Array.from({ length: 20 }, async () => { const start = performance.now(); const job = await submit(repeated); return { duration: performance.now() - start, id: job.id }; }));
  const values = latencies.map(row => row.duration).sort((a, b) => a - b);
  const stored = await f.db.tryOn.count({ where: { userId: user.id } });
  if (stored !== 1 || new Set(latencies.map(row => row.id)).size !== 1) throw new Error("Duplicate submission at capacity");
  await cancelOutput(user.id, latencies[0].id, f.db);
  const uniqueStarted = performance.now();
  const jobs = await Promise.all(Array.from({ length: 20 }, () => submit(randomUUID())));
  const uniqueElapsedMs = performance.now() - uniqueStarted;
  for (const job of jobs) await cancelOutput(user.id, job.id, f.db);
  if (!(await reconcileLedger(f.db)).ok) throw new Error("Ledger invariant failed");
  const report = { at: new Date().toISOString(), cpu: os.cpus()[0].model, logicalCores: os.cpus().length, memoryGiB: Math.round(os.totalmem() / 2 ** 30), node: process.version, concurrency: 20, duplicateSubmission: { stored, p50Ms: values[9], p95Ms: values[18], maxMs: values[19] }, uniqueSubmissions: { count: 20, elapsedMs: uniqueElapsedMs }, elapsedMs: performance.now() - started, scope: "Local PostgreSQL submission services; supplier throughput excluded" };
  await mkdir("test-results", { recursive: true }); await writeFile("test-results/capacity-baseline.json", JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
} finally { await f.cleanup(); }
