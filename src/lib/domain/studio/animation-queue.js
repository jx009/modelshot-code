// AnimationRun is the durable queue. Always reselect the oldest eligible run
// after a settlement, so another project or a pause can take precedence.
import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma.js";
import { getCreationEnv, assertCreationAccess } from "../../creation/access.js";
import { stepAnimationSession } from "./animation-agent.js";
import { temporaryConnectionIssue } from "./animation-recovery.js";

export async function advanceAnimationQueue() {
  const run = await prisma.animationRun.findFirst({
    where: { status: "running",
      tokenUsage: { path: ["background"], equals: true }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
      // Keep other projects moving while an older run backs off. The key
      // can be absent or explicitly null on older runs.
      AND: [{OR:[
        {tokenUsage:{path:["retryAt"],equals:Prisma.AnyNull}},
        {tokenUsage:{path:["retryAt"],lte:Date.now()}},
      ]}] },
    orderBy: { updatedAt: "asc" }, select: { id: true, userId: true, sessionId: true, eventSequence: true, version: true, updatedAt: true, lockedUntil: true, session: { select: { currentVersion: true } } },
  });
  if (!run) return;
  // Access checks can fail after a worker crashed. Retire that stale lease too,
  // but never overwrite a user action or a new lease acquired since this read.
  const observed = { id: run.id, status: "running", eventSequence: run.eventSequence,
    updatedAt: run.updatedAt, lockedUntil: run.lockedUntil };
  if (run.version !== run.session.currentVersion) {
    // Legacy orphan runs must not starve the oldest-first queue.
    await prisma.animationRun.updateMany({ where: observed,
      data: { status: "cancelled", completedAt: new Date(), lockedUntil: null, errorCode: "ANIMATION_CANCELLED" } });
    return;
  }
  try {
    assertCreationAccess(await getCreationEnv(run.userId), { kind: "animation", runs: true });
    return await stepAnimationSession(run.userId, { sessionId: run.sessionId, runId: run.id, steps: run.eventSequence,workerRevision:run.updatedAt.getTime() });
  } catch (error) {
    if (error.code === "ANIMATION_RUN_BUSY") return;
    // A connection failure during access checks must never grant access or
    // turn a temporary DB outage into a permanent user-visible pause.
    if (temporaryConnectionIssue(error)) throw error;
    console.error("[ANIMATION_BACKGROUND_FAILED]", { runId: run.id, code: error.code });
    await prisma.animationRun.updateMany({
      where: observed,
      data: { status: "paused", pausedAt: new Date(), lockedUntil: null, errorCode: "ANIMATION_INTERRUPTED" },
    });
  }
}

export function startAnimationQueue() {
  let active, timer, stopping = false;
  function poll() {
    if (stopping) return;
    active = advanceAnimationQueue()
      .catch(() => console.error("[ANIMATION_POLL_FAILED]"))
      .then(committed => {
        // Only a committed step can trigger immediate dispatch. Empty queues,
        // busy leases, backoff and errors must never cause a hot polling loop.
        if (!stopping) timer = setTimeout(poll, committed === true ? 0 : 5000);
      });
  }
  poll();
  return async () => { stopping = true; clearTimeout(timer); await active; };
}
