import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { installShutdown, waitForIdle } from "../../src/workers/shutdown.mjs";

function fixture(options = {}) {
  const calls = [], events = [];
  const runtime = new EventEmitter();
  runtime.exit = code => calls.push("exit:" + code);
  const close = installShutdown({
    name: "TEST_WORKER", runtime, log: event => events.push(event),
    stop: () => calls.push("stop"),
    drain: { jobs: () => calls.push("jobs") },
    queues: [{ name: "outbox", close: () => calls.push("queue") }],
    connection: { disconnect: () => calls.push("redis") },
    prisma: { $disconnect: () => calls.push("database") },
    ...options,
  });
  return { calls, events, close, runtime };
}

test("idle worker exits after cleanup even when other handles are open", async () => {
  const { calls, events, runtime, close } = fixture();
  runtime.emit("SIGTERM");
  await close();
  assert.deepEqual(calls, ["stop", "jobs", "queue", "redis", "database", "exit:0"]);
  assert.equal(events.at(-1).code, "TEST_WORKER_STOPPED");
  assert.equal(events.at(-1).failed, false);
  assert.ok(events.every(e => e.durationMs >= 0));
});

test("repeated signals drain both consumers once and preserve a paid request until saved", async () => {
  const saved = Promise.withResolvers();
  const { calls, runtime, close, events } = fixture({
    warnMs: 5,
    drain: {
      language: async () => { calls.push("language"); await saved.promise; calls.push("saved"); },
      animation: () => calls.push("animation"),
    },
  });
  runtime.emit("SIGINT");
  runtime.emit("SIGTERM");
  assert.equal(close(), close());
  await delay(25);
  assert.deepEqual(calls, ["stop", "language", "animation"]);
  assert.deepEqual(events.find(e => e.code === "TEST_WORKER_DRAINING")?.waiting, ["language"]);
  saved.resolve();
  await close();
  assert.deepEqual(calls, ["stop", "language", "animation", "saved", "queue", "redis", "database", "exit:0"]);
});

test("recovery and maintenance finish before any shared clients disconnect", async () => {
  let busy = true;
  const { calls, close } = fixture({ drain: { cleanup: () => waitForIdle(() => busy) } });
  const result = close();
  await delay(1);
  assert.deepEqual(calls, ["stop"]);
  busy = false;
  await result;
  assert.deepEqual(calls, ["stop", "queue", "redis", "database", "exit:0"]);
});

test("cleanup failure still drains the other tasks and does not print error contents", async () => {
  const { calls, close, events } = fixture({
    drain: { jobs: async () => { throw new Error("private-api-token"); }, film: () => calls.push("film") },
  });
  await close();
  assert.deepEqual(calls, ["stop", "film", "queue", "redis", "database", "exit:1"]);
  assert.equal(events.find(e => e.code === "TEST_WORKER_STOP_FAILED").stage, "jobs");
  assert.equal(events.at(-1).failed, true);
  assert.doesNotMatch(JSON.stringify(events), /private-api-token/);
});

test("closed log stream cannot hang shutdown or reset an existing failure code", async () => {
  const { calls, runtime, close } = fixture({ log: () => { throw new Error("EPIPE"); } });
  runtime.exitCode = 2;
  await close();
  assert.equal(calls.at(-1), "exit:2");
});
