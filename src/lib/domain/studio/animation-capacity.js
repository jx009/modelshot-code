import { z } from "zod";
import { DEFAULT_VIDEO_LIMITS, MAX_VIDEO_CONCURRENCY, VIDEO_LANES } from "../../video/concurrency.js";

const key = "animation_concurrency";
const userKey = id => key + ":user:" + id;
const limit = z.number().int().min(1).max(MAX_VIDEO_CONCURRENCY);
const limits = z.object({ total:limit, script:limit, visual:limit, voice:limit, perUser:limit }).strict();
const reason = z.string().trim().min(3).max(500);
export const videoLimitUpdate = z.union([
  z.object({ config:limits, reason }).strict(),
  z.object({ id:z.string().min(1).max(128), videoConcurrency:limit.nullable(), reason }).strict(),
]);

// Keep these keys out of generic site settings. Read only the relevant
// accounts, without an in-process TTL that could let another host overbook.
export async function videoLimits(db, users = []) {
  const keys = new Map([...users].map(id => [userKey(id), id]));
  const rows = await db.systemConfig.findMany({
    where:{ key:{ in:[key,...keys.keys()] } }, select:{ key:true, value:true },
  });
  let config = DEFAULT_VIDEO_LIMITS;
  const overrides = new Map();
  for (const row of rows) {
    if (row.key === key) config = limits.parse(JSON.parse(row.value));
    else if (keys.has(row.key)) overrides.set(keys.get(row.key), limit.parse(JSON.parse(row.value)));
  }
  return { config, overrides };
}

export async function lockVideoAdmission(tx) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))::text`;
}

// Runs inside the same admission lock as step claims, with audit + role check.
export async function saveVideoLimits(tx, input) {
  const account = input.id !== undefined;
  const { config, overrides } = await videoLimits(tx, account ? [input.id] : []);
  const before = account ? overrides.get(input.id) ?? null : config;
  const after = account ? input.videoConcurrency : input.config;
  const where = { key:account ? userKey(input.id) : key };
  if (after === null) await tx.systemConfig.deleteMany({ where });
  else {
    const value = JSON.stringify(after);
    await tx.systemConfig.upsert({ where, create:{ ...where, value }, update:{ value } });
  }
  return { audit:{ ...(account ? { userId:input.id } : {}), before, after } };
}

// Planning includes the editorial review. The later frame review belongs
// with visuals. An approved board can be waiting on its very first drawing.
export function videoLane(usage, kind) {
  if (usage?.voicePending) return "voice";
  if (usage?.copyRequest || usage?.researchPending) return "script";
  if (["script","visual"].includes(usage?.nextLane)) return usage.nextLane;
  if (["look","plan","write","review","match","approval","board","rebuild"].includes(usage?.writingStage)) return "script";
  if (kind === "svg" || usage?.writingStage === "done" || usage?.boardApproved ||
      usage?.reviewPending || usage?.operation || usage?.onlyScene || usage?.written ||
      usage?.speechProgress?.requested || usage?.reusedShots?.length || usage?.visualRecovery) return "visual";
  return "script";
}

// Only project the lease identity and stage, never the draft, receipts or
// conversation. A paused run may still be awaiting a paid provider response.
export async function liveVideoSteps(db) {
  return db.$queryRaw`
    SELECT id, "userId", "tokenUsage"->>'leaseLane' AS lane
    FROM "AnimationRun"
    WHERE status IN ('running','paused') AND "lockedUntil" > ${new Date()}`;
}

export function videoCapacity(config, active) {
  const remaining = { ...config };
  const counts = new Map();
  const ids = new Set();
  function reserve({ id, userId, lane }) {
    if (ids.has(id)) return;
    ids.add(id);
    counts.set(userId, (counts.get(userId) || 0) + 1);
    // Leases granted before this upgrade have no stage. Keep one slot
    // reserved in each pool until the unknown call settles or expires.
    if (VIDEO_LANES.includes(lane)) remaining[lane]--;
    else for (const name of VIDEO_LANES) remaining[name]--;
  }
  for (const step of active) reserve(step);
  return {
    full: () => ids.size >= config.total || VIDEO_LANES.every(name => remaining[name] <= 0),
    take(step, override) {
      if (ids.size >= config.total || ids.has(step.id) || !(remaining[step.lane] > 0) ||
          (counts.get(step.userId) || 0) >= (override ?? config.perUser)) return false;
      reserve(step);
      return true;
    },
  };
}

// The candidate list is advisory. Serialize only the short read/check/CAS,
// including foreground fallback and other worker processes. Settlement still
// releases the original lease atomically with the charge and step cursor.
export async function claimVideoStep(db, userId, run, lane, where, lease) {
  return db.$transaction(async tx => {
    await lockVideoAdmission(tx);
    const { config, overrides } = await videoLimits(tx, [userId]);
    const active = await liveVideoSteps(tx);
    // A legacy run may only reveal the correct stage after loading its files.
    // Transfer its existing slot under the same lock, fenced by the exact
    // lease and cursor. A concurrent pause or replacement invalidates the CAS.
    const transferring = where.lockedUntil === lease;
    const capacity = videoCapacity(config, transferring ? active.filter(step => step.id !== run.id) : active);
    if (!capacity.take({id:run.id,userId,lane}, overrides.get(userId))) return "waiting";
    const tokenUsage = { ...run.tokenUsage, leaseLane:lane };
    delete tokenUsage.capacityWait;
    const result = await tx.animationRun.updateMany({
      where:{ ...where, userId, session:{currentVersion:run.version} },
      data:{ lockedUntil:lease, tokenUsage },
    });
    return result.count ? "claimed" : "busy";
  }, { isolationLevel:"ReadCommitted" });
}
