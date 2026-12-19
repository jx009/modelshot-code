import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { requireAdmin } from "../../../../lib/admin-auth";
import { readAdminStats } from "@/lib/server/admin-stats-cache";
import { TOOLS } from "@/lib/studio/tool-catalog";

const imageTools = TOOLS.filter(tool => !tool.clientOnly &&
  ["image", "upscale", "split", "remove-bg", "local"].includes(tool.dependency)).map(tool => tool.id);

/**
 * 数据看板统计
 * GET /api/admin/stats
 */
export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.response) return auth.response;

  try {
    const data = await readAdminStats(loadStats);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[ADMIN_STATS]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}

// Keep one bucket for all older records. Only the 14 displayed days need a breakdown.
function generationStats(rows, start) {
  const trend = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(start.getTime() + index * 86400000);
    return { date: `${day.getMonth() + 1}/${day.getDate()}`, success: 0, failed: 0 };
  });
  const series = () => ({ total: 0, trend: trend.map(day => ({ ...day, total: 0 })) });
  const images = series();
  const videos = series();
  const byCategory = { image: images, video: videos, project: videos };
  let totalTryons = 0, todayTryons = 0, totalCostUsd = 0, todayCostUsd = 0;
  for (const row of rows) {
    // Preserve the original TryOn totals and costs (including auxiliary tasks)
    // without scanning that table again for the lifetime and daily aggregates.
    const day = trend[row.day];
    if (row.category !== "project") {
      totalTryons += row.total;
      totalCostUsd += row.cost ?? 0;
      if (row.day === trend.length - 1) {
        todayTryons += row.total;
        todayCostUsd += row.cost ?? 0;
      }
      if (day) {
        day.success += row.success;
        day.failed += row.failed;
      }
    }
    const media = byCategory[row.category];
    if (!media) continue;
    media.total += row.total;
    if (!day) continue;
    const bucket = media.trend[row.day];
    bucket.total += row.total;
    bucket.success += row.success;
    bucket.failed += row.failed;
  }
  return {
    images: { ...images, today: images.trend.at(-1).total },
    videos: { ...videos, today: videos.trend.at(-1).total },
    trend, totalTryons, todayTryons,
    totalCostUsd: Number(totalCostUsd.toFixed(4)),
    todayCostUsd: Number(todayCostUsd.toFixed(4)),
  };
}

async function loadStats() {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const day14Start = new Date(todayStart.getTime() - 13 * 24 * 3600 * 1000);
  const day14End = new Date(todayStart.getTime() + 24 * 3600 * 1000);

  const [totalUsers, providerDist, statusDist, todayNewUsers, todayRevenue,
         generationRows, providerHealthRaw, needsReview] = await Promise.all([
    prisma.user.count(),
    prisma.tryOn.groupBy({
      by: ["provider"],
      where: { provider: { not: null } },
      _count: { _all: true },
    }),
    prisma.tryOn.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.order.aggregate({ where: { currency: "usd", paidAt: { gte: todayStart } }, _sum: { amountMinor: true, refundedMinor: true } }),
    prisma.$queryRaw`
      WITH video_runs AS (
        SELECT id, "createdAt", status FROM "CreationRun" WHERE kind IN ('video', 'storyboard')
      ), jobs AS (
        SELECT j."createTime" AS created, j.status, j."costUsd",
          CASE
            WHEN v.id IS NOT NULL OR j.snapshot->>'animationRunId' IS NOT NULL
              OR j.snapshot->>'kind' = 'language' THEN 'other'
            WHEN j.snapshot->>'tool' = 'video' THEN 'video'
            WHEN j.snapshot->>'tool' IN (${Prisma.join(imageTools)}) THEN 'image'
            WHEN j.snapshot->>'tool' IS NULL AND COALESCE(j.snapshot->>'kind', 'commerce') = 'commerce' THEN 'image'
            ELSE 'other'
          END AS category
        FROM "TryOn" j
        LEFT JOIN video_runs v ON v.id = j.snapshot->>'creationRunId'
        UNION ALL
        SELECT "createdAt", status, NULL::float8, 'project' FROM video_runs
        UNION ALL
        -- Count the original video once, even after resuming, editing or exporting.
        SELECT initial."createdAt", active.status, NULL::float8, 'project'
        FROM "AnimationSession" s
        JOIN "AnimationRun" initial ON initial."sessionId" = s.id AND initial.version = 1
        JOIN "AnimationRun" active ON active."sessionId" = s.id AND active.version = s."currentVersion"
        WHERE initial."tokenUsage"->>'operation' IS NULL AND initial."tokenUsage"->>'template' IS NULL
      )
      SELECT CASE WHEN created < ${day14Start.toISOString()}::timestamp THEN -1
                  ELSE FLOOR((EXTRACT(EPOCH FROM created) * 1000 - ${day14Start.getTime()}) / 86400000)::int END AS "day",
        category, COUNT(*)::int AS total, SUM("costUsd") AS cost,
        COUNT(*) FILTER (WHERE status IN ('succeeded', 'completed'))::int AS success,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM jobs
      WHERE created < ${day14End.toISOString()}::timestamp
      GROUP BY 1, category
    `,
    prisma.tryOn.groupBy({
      by: ["provider", "status"],
      where: { provider: { not: null }, createTime: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
      _count: { _all: true },
      _avg: { durationMs: true },
    }),
    prisma.tryOn.count({ where: { qaStatus: "needs_review", reviewDecision: null } }),
  ]);

  const providerMap = {};
  for (const row of providerHealthRaw) {
    const provider = providerMap[row.provider] || (providerMap[row.provider] = { provider: row.provider, count: 0, failed: 0, avgDurationMs: 0 });
    provider.count += row._count._all;
    if (row.status === "failed") provider.failed += row._count._all;
    provider.avgDurationMs += (row._avg.durationMs || 0) * row._count._all;
  }

  return {
    totalUsers,
    todayNewUsers,
    todayRevenue: ((todayRevenue._sum.amountMinor || 0) - (todayRevenue._sum.refundedMinor || 0)) / 100,
    needsReview,
    providerDistribution: providerDist.map(provider => ({ provider: provider.provider, count: provider._count._all })),
    statusDistribution: statusDist.map(status => ({ status: status.status, count: status._count._all })),
    ...generationStats(generationRows, day14Start),
    providerHealth: Object.values(providerMap).map(provider => ({ ...provider, avgDurationMs: Math.round(provider.avgDurationMs / provider.count) })),
  };
}
