// AnimationRun 本身是持久队列。前台优先，关闭页面或断线后由语言 Worker 接手。
import { prisma } from "../../prisma.js";
import { getCreationEnv, assertCreationAccess } from "../../creation/access.js";
import { stepAnimationSession } from "./animation-agent.js";

export async function advanceAnimationQueue() {
  const run = await prisma.animationRun.findFirst({
    where: { status: "running", updatedAt: { lt: new Date(Date.now() - 8000) },
      tokenUsage: { path: ["background"], equals: true }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }] },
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
    await stepAnimationSession(run.userId, { sessionId: run.sessionId, runId: run.id, steps: run.eventSequence,workerRevision:run.updatedAt.getTime() });
  } catch (error) {
    if (error.code === "ANIMATION_RUN_BUSY") return;
    console.error("[ANIMATION_BACKGROUND_FAILED]", { runId: run.id, code: error.code });
    await prisma.animationRun.updateMany({
      where: observed,
      data: { status: "paused", pausedAt: new Date(), lockedUntil: null, errorCode: "ANIMATION_INTERRUPTED" },
    });
  }
}

export function startAnimationQueue() {
  let active;
  const timer = setInterval(() => {
    if (!active) active = advanceAnimationQueue().catch(() => console.error("[ANIMATION_POLL_FAILED]")).finally(() => { active = null; });
  }, 5000);
  return async () => { clearInterval(timer); await active; };
}
