// AnimationRun is the durable queue. Always reselect the oldest eligible run
// after a settlement, so another project or a pause can take precedence.
import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma.js";
import { getCreationEnv, assertCreationAccess } from "../../creation/access.js";
import { stepAnimationSession } from "./animation-agent.js";
import { temporaryConnectionIssue } from "./animation-recovery.js";
import { autoResume } from "./auto-recovery.js";
import { liveVideoSteps, videoCapacity, videoLane, videoLimits } from "./animation-capacity.js";

const PAGE = 16;
const POLL_MS = 5000;

// Walk past saturated accounts and phases, even when they fill a whole page.
// The dispatcher reserves locally until the DB lease is visible. The real
// admission check is repeated inside the shared lock by stepAnimationSession.
async function readyBatch(active, stopping, limit = PAGE) {
  const now = new Date(), batch = [];
  let after, capacity;
  while (!stopping()) {
    const rows = await prisma.animationRun.findMany({
      where: {
        status:"running", updatedAt:{lte:now}, tokenUsage:{path:["background"],equals:true},
        OR:[{lockedUntil:null},{lockedUntil:{lte:now}}],
        AND:[
          {OR:[
            {tokenUsage:{path:["retryAt"],equals:Prisma.AnyNull}},
            {tokenUsage:{path:["retryAt"],lte:now.getTime()}},
          ]},
          ...(after ? [{OR:[{updatedAt:{gt:after.updatedAt}},{updatedAt:after.updatedAt,id:{gt:after.id}}]}] : []),
        ],
      },
      orderBy:[{updatedAt:"asc"},{id:"asc"}], take:PAGE,
      select:{ id:true, userId:true, sessionId:true, eventSequence:true, version:true,
        updatedAt:true, lockedUntil:true, tokenUsage:true, session:{select:{currentVersion:true,kind:true}} },
    });
    if (!rows.length || stopping()) break;
    const {config,overrides} = await videoLimits(prisma, rows.map(row => row.userId));
    if (!capacity) {
      const live = await liveVideoSteps(prisma);
      capacity = videoCapacity(config, [...live, ...active.values()]);
    }
    for (const {tokenUsage, ...run} of rows) {
      if (active.has(run.id) || tokenUsage?.awaitingShots) continue;
      const lane = videoLane(tokenUsage, run.session.kind);
      const step = {...run, lane};
      // Retiring a crashed lease or a superseded version never calls a model.
      if (run.lockedUntil || run.version !== run.session.currentVersion || capacity.take(step, overrides.get(run.userId))) {
        batch.push(step);
      }
      if (batch.length >= limit || capacity.full()) return batch;
    }
    if (rows.length < PAGE) break;
    after = rows.at(-1);
  }
  return batch;
}

export async function advanceAnimationQueue(candidate) {
  const run = candidate ?? (await readyBatch(new Map(), () => false, 1))[0];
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
    if (temporaryConnectionIssue(error) || ["P2028","P2034"].includes(error.code)) throw error;
    console.error("[ANIMATION_BACKGROUND_FAILED]", { runId: run.id, code: error.code });
    // Only a withdrawn permission waits for a person. Any other failure here
    // is the platform's own and is scheduled again after a growing delay.
    const withheld = ["CREATION_NOT_ENABLED", "ACCESS_DENIED"].includes(error.code) || [401, 403].includes(error.status);
    const current = withheld ? null
      : await prisma.animationRun.findFirst({ where: observed, select: { tokenUsage: true } });
    const resumed = current && autoResume(current.tokenUsage, "ANIMATION_INTERRUPTED");
    await prisma.animationRun.updateMany({
      where: observed,
      data: resumed ? { lockedUntil: null, errorCode: null, tokenUsage: resumed }
        : { status: "paused", pausedAt: new Date(), lockedUntil: null, errorCode: "ANIMATION_INTERRUPTED" },
    });
  }
}

export function startAnimationQueue() {
  const active = new Map();
  let timer, scanning, stopping = false, refill = false;
  function schedule(delay) {
    if (stopping) return;
    if (scanning) { refill = true; return; }
    clearTimeout(timer);
    timer = setTimeout(poll, delay);
  }
  function launch(run) {
    const pending = advanceAnimationQueue(run)
      .catch(() => console.error("[ANIMATION_POLL_FAILED]", {runId:run.id}))
      .then(committed => {
        active.delete(run.id);
        if (committed === true) schedule(0);
      });
    active.set(run.id, {id:run.id, userId:run.userId, lane:run.lane, pending});
  }
  function poll() {
    if (stopping) return;
    scanning = readyBatch(active, () => stopping)
      .then(batch => {
        if (stopping) return;
        for (const run of batch) launch(run);
      })
      .catch(() => console.error("[ANIMATION_POLL_FAILED]"))
      .finally(() => {
        scanning = null;
        schedule(refill ? 0 : POLL_MS);
        refill = false;
      });
  }
  poll();
  return async () => {
    stopping = true;
    clearTimeout(timer);
    await scanning;
    await Promise.all([...active.values()].map(item => item.pending));
  };
}
