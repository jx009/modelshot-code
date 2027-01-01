import { Prisma } from "@prisma/client";
import { AppError } from "../../http.js";
import { editorPlan, SPEC_FILE, OLD_TIMELINE } from "../../video/film-spec.js";
import { pendingVisuals } from "../../video/production-revision.js";
import { captionMode } from "../../video/animation-director.js";
import { planSeconds } from "../../video/shot-plan.js";

// Only the current manifest and the presence of the latest revision of each
// drawing are needed. Never fetch scene HTML, audio or the operation history.
function boardColumns() {
  return Prisma.sql`
    (SELECT f.content FROM "AnimationFile" f
      WHERE f."runId"=r.id AND f.path IN (${SPEC_FILE},${OLD_TIMELINE})
      ORDER BY (f.path=${SPEC_FILE}) DESC, f."createdAt" DESC, f.id DESC LIMIT 1) AS manifest,
    ARRAY(SELECT path FROM (
      SELECT DISTINCT ON (f.path) f.path, octet_length(f.content)>0 AS saved
      FROM "AnimationFile" f WHERE f."runId"=r.id AND f.path LIKE 'scenes/%.json'
      ORDER BY f.path, f."createdAt" DESC, f.id DESC
    ) latest WHERE saved) AS drawings`;
}

export function savedBoard({ manifest, drawings }, usage, details = true) {
  if (!manifest) return null;
  let plan;
  try { plan = editorPlan(JSON.parse(manifest)); } catch { return null; }
  if (plan?.draft || !Array.isArray(plan?.scenes) || !plan.scenes.length ||
      plan.scenes.some(s => !Number.isFinite(s?.duration) || s.duration <= 0)) return null;
  const pending = new Set(pendingVisuals(usage)), paths = new Set(drawings);
  const shots = [];
  let ready = 0, spoken = 0, lines = 0;
  for (const [i, scene] of plan.scenes.entries()) {
    const index = i + 1;
    const saved = !pending.has(index) && paths.has(`scenes/${index}.json`);
    const voiced = Boolean(scene.voiceId);
    if (saved) ready++;
    if (scene.narration) {
      lines++;
      if (voiced) spoken++;
    }
    // These are display fields, never playable assets or an editable file.
    if (details) {
      const { title, narration, description, duration, transition, composition, locked } = scene;
      shots.push({ index, shotId:scene.shotId || `legacy-${index}`, title, narration, description,
        duration, transition, composition, locked, ready:saved, voiced });
    }
  }
  return { total:plan.scenes.length, ready, spoken, lines, duration:planSeconds(plan.scenes),
    fullTrack:Boolean(plan.speechAsset), captions:captionMode(plan), ...(details ? { shots } : {}) };
}

export async function currentOperation(db, run, cursorOnly = false) {
  if (run.status !== "running" || !(run.lockedUntil > new Date())) return null;
  return db.videoOperation.findFirst({
    where: { runId:run.id, step:run.eventSequence, status:"running", endedAt:null,
      stage:{ in:["script", "research", "voice", "visual", "review"] } },
    orderBy:[{ createdAt:"desc" }, { id:"desc" }],
    select:cursorOnly ? { id:true } : { id:true, stage:true, shot:true, agentTrace:true },
  });
}

export function studioProgress(run, kind, board, op) {
  const usage = run.tokenUsage || {};
  let phase = run.status;
  if (phase === "running") {
    phase = usage.artOrder?.directed ? "illustrating" : usage.retryAt > Date.now() ? (usage.capacityWait ? "queued" : "retry") :
      !op && usage.background && !run.lockedUntil ? "queued" : op?.stage ||
      (usage.researchPending ? "research" :
        ["look","plan","write","review","match","board","rebuild"].includes(usage.writingStage) ? "script" : usage.voicePending || usage.voiceLead ? "voice" :
        usage.reviewPending ? "review" : kind === "svg" ? "visual" :
          !board ? (run.eventSequence ? "syncing" : "script") : board.ready === board.total ? "check" : "preparing");
    if (phase === "visual" && (op?.agentTrace?.strategy === "repair" || kind === "svg" && usage.svgRecovery)) phase = "repair";
  }
  const batch = op?.agentTrace?.targets;
  const indices = phase === "visual" && Array.isArray(batch) ? batch : [op?.shot];
  const targets = ["voice", "visual", "repair"].includes(phase)
    ? [...new Set(indices.filter(i => Number.isSafeInteger(i) && i > 0 && i <= board?.total))] : [];
  return { ...board, phase, targets, operation:op?.id || "" };
}

export async function readStudioProgress(db, session, run, file, sources) {
  let board = null;
  if (file && session.kind === "html") {
    const row = sources ? {
      manifest:sources.get(SPEC_FILE) ?? sources.get(OLD_TIMELINE),
      drawings:[...sources.keys()].filter(path => sources.get(path)),
    } : (await db.$queryRaw`SELECT ${boardColumns()} FROM "AnimationRun" r WHERE r.id=${run.id}`)[0];
    if (row) board = savedBoard(row, run.tokenUsage);
  }
  return studioProgress(run, session.kind, board, await currentOperation(db, run));
}

// Visible list cards share one owner-scoped read. Unchanged revisions are
// filtered before the two correlated file lookups, including during long calls.
export async function projectProgress(db, userId, ids, cursors) {
  if (!ids.length || ids.length > 8 || ids.some(id => !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) ||
      cursors.length > 8 || cursors.some(value => value.length > 128)) throw new AppError("INVALID_INPUT", 422);
  const cursor = Prisma.sql`(r.id || ':' || r."updatedAt"::text)`;
  const rows = await db.$queryRaw`SELECT s.id, s."currentVersion", s."promptDuration", s."updatedAt",
    r.id AS "runId", r.status, r."eventSequence" AS steps, r."pendingEdit" IS NOT NULL AS "revisionPending",
    r."tokenUsage"->>'listenRequired'='true' AS "listenRequired",
    r."tokenUsage"#>>'{pendingSettlement,cost}' IS NOT NULL AS held,
    CASE WHEN r.status='paused' THEN r."tokenUsage"#>>'{timing,index}' END AS "timingShot",
    r."tokenUsage"->'artProgress' AS "artProgress",
    r."tokenUsage"#>>'{speechProgress,requested}' AS "voiceRequested",
    r."tokenUsage"#>>'{speechProgress,ready}' AS "voiceReady",
    r."tokenUsage"->>'operation' AS operation, r."tokenUsage"->>'written'='true' AS written,
    ${cursor} AS cursor, r."tokenUsage"->'onlyScene' AS "onlyScene", r."tokenUsage"->'revised' AS revised,
    r."tokenUsage"->'deferredVisuals' AS "deferredVisuals", ${boardColumns()}
    FROM "AnimationSession" s
    JOIN "AnimationRun" r ON r."sessionId"=s.id AND r."userId"=s."userId" AND r.version=s."currentVersion"
    WHERE s."userId"=${userId} AND s.id IN (${Prisma.join(ids)}) AND s.kind IN ('html','svg')
    ${cursors.length ? Prisma.sql`AND ${cursor} NOT IN (${Prisma.join(cursors)})` : Prisma.empty}`;
  return rows.map(row => {
    const { id, currentVersion, promptDuration, status, cursor, runId, steps, updatedAt, revisionPending, listenRequired, held, timingShot } = row;
    const board = savedBoard(row, row, false);
    return { id, currentVersion, status, cursor, runId, steps, updatedAt, revisionPending, listenRequired, held, timingShot,
      ...(status === "completed" ? { lastPlayable:currentVersion } : {}),
      promptDuration:board?.duration ?? promptDuration,
      voiceReady:row.voiceReady, voiceRequested:row.voiceRequested,artProgress:row.artProgress,
      ...(board ? { ready:board.ready, total:board.total } : {}) };
  });
}
