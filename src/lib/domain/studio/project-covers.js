import {editorPlan,filmPaper} from "../../video/film-spec.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { canvasSize, previewDocument, sceneDocument, starterFile } from "./animation-templates.js";
import { checkSvg } from "./animation-checks.js";

// Read only the current version's latest opening shot. Never send a full project,
// transcript, audio or script brief to the project grid.
export async function projectCovers(userId, ids, db = prisma) {
  if (!ids.length || ids.length > 8 || ids.some(id => !/^[a-zA-Z0-9_-]{1,64}$/.test(id))) throw new AppError("INVALID_INPUT", 422);
  const rows = await db.$queryRaw`SELECT s.id, s.kind, s."currentVersion", s."promptRatio", s."promptDuration",
      opening.content AS source, plan.content AS manifest
    FROM "AnimationSession" s
    JOIN "AnimationRun" r ON r."sessionId"=s.id AND r."userId"=s."userId" AND r.version=s."currentVersion"
    JOIN LATERAL (SELECT CASE WHEN octet_length(f.content)<=400000 THEN f.content END AS content FROM "AnimationFile" f
      WHERE f."runId"=r.id AND f.path=CASE WHEN s.kind='svg' THEN 'animation.svg' ELSE 'scenes/1.json' END
      ORDER BY f."createdAt" DESC, f.id DESC LIMIT 1) opening ON true
    LEFT JOIN LATERAL (SELECT CASE WHEN octet_length(f.content)<=1048576 THEN f.content END AS content FROM "AnimationFile" f
      WHERE s.kind='html' AND f."runId"=r.id AND f.path IN ('spec.json','timeline.json')
      ORDER BY (f.path='spec.json') DESC, f."createdAt" DESC, f.id DESC LIMIT 1) plan ON true
    WHERE s."userId"=${userId} AND s.id IN (${Prisma.join(ids)}) AND s.kind IN ('html','svg')`;
  const covers = [];
  for (const row of rows) {
    if (!row.source) continue;
    try {
      const { id, currentVersion, kind, promptRatio, promptDuration } = row;
      const [width, height] = canvasSize(promptRatio);
      let content = row.source, duration = promptDuration;
      if (kind === "svg") {
        if (content === starterFile(kind, promptRatio, duration)) continue;
        checkSvg(content, false);
      } else {
        const plan = editorPlan(JSON.parse(row.manifest));
        const scene = plan?.scenes?.[0];
        if (!scene || !Number.isFinite(scene.duration) || scene.duration <= 0) continue;
        duration = scene.duration;
        const part = JSON.parse(row.source);
        const picture = scene.imageId || scene.panels?.find(panel => panel.imageId)?.imageId;
        if (picture) {
          covers.push({ id, currentVersion, coverAssetId: picture });
          continue;
        }
        const shot = { ...scene, ...part, paper:filmPaper(plan), index: 1, start: 0, ready: false, duration };
        content = sceneDocument([shot], width, height, duration);
      }
      const preview = previewDocument(kind, content, false, "", duration, duration * 0.65);
      covers.push({ id, currentVersion, width, height, preview });
    } catch {
      // A partial or unsupported shot must not hide other projects in this batch.
    }
  }
  return covers;
}
