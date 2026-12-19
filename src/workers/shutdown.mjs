import { writeSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// Each entrypoint owns its process. Only finish after jobs, leases, writes and
// connections have drained. A leftover SDK timer must not hold up a deploy.
export function installShutdown({
  name, stop, drain, queues = [], connection, prisma, warnMs = 10000,
  runtime = process, log = event => writeSync(1, JSON.stringify(event) + "\n"),
}) {
  let pending;
  async function shutdown() {
    const started = Date.now();
    const waiting = new Set();
    const report = (event, extra) => {
      try {
        log({ code: name + "_" + event, durationMs: Date.now() - started, ...extra });
      } catch {
        // A closed logging pipe must not prevent the worker from draining.
      }
    };
    const warning = setInterval(() => report("DRAINING", { waiting: [...waiting] }), warnMs);
    warning.unref();
    let failed = false;
    async function stage(tasks) {
      await Promise.all(Object.entries(tasks).map(async ([label, run]) => {
        waiting.add(label);
        const start = Date.now();
        try {
          await run();
          report("DRAINED", { stage: label, elapsedMs: Date.now() - start });
        } catch {
          failed = true;
          report("STOP_FAILED", { stage: label, elapsedMs: Date.now() - start });
        } finally {
          waiting.delete(label);
        }
      }));
    }
    report("STOPPING", { stage: "drain_active_jobs" });
    try { stop(); } catch {
      failed = true;
      report("STOP_FAILED", { stage: "stop_polling" });
    }
    await stage(drain);
    if (queues.length) await stage(Object.fromEntries(queues.map(q => [q.name, () => q.close()])));
    await stage({
      // All clients sharing this connection have finished. QUIT can queue
      // indefinitely during a Redis reconnect (maxRetriesPerRequest: null).
      redis: () => connection.disconnect(),
      database: () => prisma.$disconnect(),
    });
    clearInterval(warning);
    report("STOPPED", { failed });
    runtime.exit(failed ? 1 : (runtime.exitCode ?? 0));
  }
  const handler = () => (pending ??= shutdown());
  runtime.on("SIGTERM", handler);
  runtime.on("SIGINT", handler);
  return handler;
}

export async function waitForIdle(busy) {
  while (busy()) await delay(50);
}
