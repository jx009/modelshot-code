import { AppError } from "../../http.js";
import { prisma } from "../../prisma.js";

// Shared with the detailed statement. Independent auditions have no run
// and reusing a paid take does not create a new project charge.
export function animationExtras(db, userId, sessionId) {
  return db.$queryRaw`SELECT r.version,j.snapshot->>'tool' AS tool,(-sum(c.amount))::int AS credits
    FROM "AnimationRun" r JOIN "TryOn" j ON j.snapshot ? 'animationRunId' AND j.snapshot->>'animationRunId'=r.id AND j."userId"=r."userId"
    JOIN "CreditTransaction" c ON c."tryOnId"=j.id AND c."userId"=r."userId"
    WHERE r."sessionId"=${sessionId} AND r."userId"=${userId} AND c.channel='credits' AND c.type IN ('consume','refund')
    GROUP BY r.version,j.snapshot->>'tool'
    UNION ALL
    SELECT r.version,'animation-mp4' AS tool,sum(e.credits)::int AS credits
    FROM "AnimationRun" r JOIN "VideoOperation" e ON e."runId"=r.id
    WHERE r."sessionId"=${sessionId} AND r."userId"=${userId} AND e.stage='export'
      AND e.status IN ('succeeded','expired') AND e.credits>0 GROUP BY r.version`;
}

export function statementTotals(version, versionSteps, projectSteps, media) {
  const extras = media.filter(row => row.version === version);
  const sum = rows => rows.reduce((total, row) => total + row.credits, 0);
  return { versionCredits: versionSteps + sum(extras), projectCredits: projectSteps + sum(media), extras };
}

// Only the owner's settled amounts cross the boundary. Read independently
// of project media and background polls. Never price old steps at today's rate.
export async function animationCreditSummary(userId, sessionId, version) {
  return prisma.$transaction(async db => {
    const runs = await db.animationRun.findMany({
      where: { userId, sessionId, session: { userId } }, orderBy: { version: "asc" },
      select: { version: true, eventSequence: true, charges: {
        where: { userId }, select: { idempotencyKey: true, creditsCharged: true, refundedAt: true },
      } },
    });
    const current = runs.at(-1);
    if (!current || current.version !== version) throw new AppError("ANIMATION_RUN_NOT_FOUND", 404);
    const media = await animationExtras(db, userId, sessionId);
    const steps = [];
    let projectNet = 0, versionNet = 0, versionGross = 0;
    for (const run of runs) {
      const offset = steps.length;
      // Use the same zero-based step cursor as settlement. A missing row
      // must not push another step's charge onto the wrong message.
      for (let i = 0; i < run.eventSequence; i++) steps.push(null);
      for (const charge of run.charges) {
        const net = charge.refundedAt ? 0 : charge.creditsCharged;
        projectNet += net;
        if (run === current) {
          versionNet += net;
          versionGross += charge.creditsCharged;
        }
        const index = Number(charge.idempotencyKey.split(":").at(-1));
        if (Number.isInteger(index) && index >= 0 && index < run.eventSequence) steps[offset + index] = net;
      }
    }
    const { versionCredits, projectCredits } = statementTotals(version, versionNet, projectNet, media);
    return { version, versionCredits, projectCredits, versionGross, versionSteps: current.eventSequence, steps };
  }, { isolationLevel: "RepeatableRead" });
}
