import "dotenv/config";
import { installShutdown, waitForIdle } from "./shutdown.mjs";
import {animationWorkerId} from "../lib/domain/studio/animation-heartbeat.js";
import {videoLimits} from "../lib/domain/studio/animation-capacity.js";
import {effectiveVideoLimit} from "../lib/video/concurrency.js";
import { AGENT_PIPELINE_VERSION, AGENT_LANGUAGE_HEARTBEAT } from "../lib/creation/contracts/agent.js";
import { HTML_PIPELINE_VERSION, HTML_LANGUAGE_HEARTBEAT } from "../lib/creation/contracts/html-runtime.js";
import { Worker } from "bullmq";
import { prisma } from "../lib/prisma.js";
import { queueConnection, CREATION_LANGUAGE_QUEUE_NAME } from "../lib/infra/queue/index.js";
import { executeCreationLanguage } from "../lib/domain/creation/language-execution.js";
import { REFERENCE_READER_VERSION, REFERENCE_READER_HEARTBEAT } from "../lib/creation/reference-policy.js";
import { POSTER_IMAGE_PIPELINE_VERSION, POSTER_IMAGE_LANGUAGE_HEARTBEAT } from "../lib/creation/contracts/poster-runtime.js";

// Separate process and queue: long model calls never occupy the lightweight
// creation scheduler or the existing image/payment worker concurrency slots.
if (process.env.CREATION_OFFICE_REFERENCES_ENABLED === "true" && process.env.CREATION_REFERENCE_ISOLATED !== "true") throw new Error("Office reference support requires an isolated creation-language worker host");
if (process.env.CREATION_REFERENCE_ISOLATED === "true") import.meta.resolve("saxes");
const connection = queueConnection();
const configured = Number(process.env.CREATION_LANGUAGE_CONCURRENCY);
const concurrency = Number.isFinite(configured) ? Math.min(4, Math.max(1, Math.floor(configured))) : 2;
const worker = new Worker(CREATION_LANGUAGE_QUEUE_NAME, async job => {
  if (job.name !== "creation-language" || job.data.version !== 1 || typeof job.data.id !== "string") throw new Error("Unsupported language payload");
  await executeCreationLanguage(job.data.id);
}, { connection, concurrency });
worker.on("error", () => console.error(JSON.stringify({ code: "CREATION_LANGUAGE_WORKER_ERROR" })));
worker.on("failed", job => console.error(JSON.stringify({ code: "CREATION_LANGUAGE_RETRY", jobId: job?.data?.id })));
connection.on("error", () => console.error(JSON.stringify({ code: "CREATION_LANGUAGE_REDIS_UNAVAILABLE" })));
const stopAnimationQueue = process.env.ANIMATION_BACKGROUND_DISABLED === "true" ? null
  : (await import("../lib/domain/studio/animation-queue.js")).startAnimationQueue();
let stopping = false, beating = false;
async function heartbeat() {
  if (stopping || beating) return;
  beating = true;
  try {
    await prisma.serviceHeartbeat.upsert({ where: { id: HTML_LANGUAGE_HEARTBEAT }, create: { id: HTML_LANGUAGE_HEARTBEAT, details: { version: HTML_PIPELINE_VERSION } }, update: { updatedAt: new Date(), details: { version: HTML_PIPELINE_VERSION } } });
    await prisma.serviceHeartbeat.upsert({ where: { id: AGENT_LANGUAGE_HEARTBEAT }, create: { id: AGENT_LANGUAGE_HEARTBEAT, details: { version: AGENT_PIPELINE_VERSION } }, update: { updatedAt: new Date(), details: { version: AGENT_PIPELINE_VERSION } } });
      await prisma.serviceHeartbeat.upsert({ where: { id: POSTER_IMAGE_LANGUAGE_HEARTBEAT },
      create: { id: POSTER_IMAGE_LANGUAGE_HEARTBEAT, details: { version: POSTER_IMAGE_PIPELINE_VERSION } },
      update: { updatedAt: new Date(), details: { version: POSTER_IMAGE_PIPELINE_VERSION } } });
    if (stopAnimationQueue) {
      const {config} = await videoLimits(prisma);
      const details = {concurrency:effectiveVideoLimit(config), ...config};
      await prisma.serviceHeartbeat.upsert({where:{id:animationWorkerId},
        create:{id:animationWorkerId,details},update:{updatedAt:new Date(),details}});
    }
    await prisma.serviceHeartbeat.upsert({ where: { id: "creation-language-worker" },
      create: { id: "creation-language-worker", details: { queue: CREATION_LANGUAGE_QUEUE_NAME, concurrency } },
      update: { updatedAt: new Date(), details: { queue: CREATION_LANGUAGE_QUEUE_NAME, concurrency } } });
    // Office parsing is allowed only on an explicitly isolated deployment.
    // This is an operator assertion; container CPU/memory/disk/network limits
    // must be set by deployment. No heartbeat is advertised on an ordinary host.
    if (process.env.CREATION_REFERENCE_ISOLATED === "true") await prisma.serviceHeartbeat.upsert({ where: { id: REFERENCE_READER_HEARTBEAT },
      create: { id: REFERENCE_READER_HEARTBEAT, details: { version: REFERENCE_READER_VERSION, isolated: true } },
      update: { updatedAt: new Date(), details: { version: REFERENCE_READER_VERSION, isolated: true } } });
  } catch { console.error(JSON.stringify({ code: "CREATION_LANGUAGE_HEARTBEAT_FAILED" })); }
  finally { beating = false; }
}
const timer = setInterval(heartbeat, 30000);
installShutdown({
  name: "CREATION_LANGUAGE_WORKER", connection, prisma,
  stop() { stopping = true; clearInterval(timer); },
  // Both sources must stop claiming immediately. Give paid requests time to save.
  drain: {
    language: () => worker.close(),
    animation: () => stopAnimationQueue?.(),
    heartbeat: () => waitForIdle(() => beating),
  },
});
await heartbeat();
if (!stopping) console.log(JSON.stringify({ code: "CREATION_LANGUAGE_WORKER_READY", queue: CREATION_LANGUAGE_QUEUE_NAME, concurrency }));
