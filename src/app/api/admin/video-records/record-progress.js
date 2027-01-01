import {Prisma} from "@prisma/client";
import {SPEC_FILE, OLD_TIMELINE} from "@/lib/video/film-spec";
import {pendingVisuals} from "@/lib/video/production-revision";

// Match the studio's manifest priority and scene numbering, but keep scripts,
// scene sources and asset IDs in Postgres. Only the detail view needs the score.
export function boardQuery(detail) {
  const music = detail ? Prisma.sql`
    ((meta->>'music' IS NOT NULL OR meta->>'musicAsset' IS NOT NULL) AND meta->>'volume' IS DISTINCT FROM '0')
    OR (meta->>'scoreVolume' IS DISTINCT FROM '0' AND meta->>'originalMusic' IS DISTINCT FROM 'false' AND EXISTS (
      SELECT 1 FROM (SELECT DISTINCT ON (f.path) f.content FROM "AnimationFile" f
        WHERE f."runId"=p.id AND f.path LIKE 'scenes/%.json'
        ORDER BY f.path,f."createdAt" DESC,f.id DESC) z
      WHERE z.content ~ '"sound"[[:space:]]*:[[:space:]]*"(keys|bell|pad|bass|kick|piano|harp|strings|cello|flute|pizz|electric|kalimba|zither)"'))` : Prisma.sql`NULL`;
  return Prisma.sql`
    SELECT json_build_object(
      'count',stats.total,'saved',stats.saved,'spoken',stats.spoken,'lines',stats.lines,
      'whole',meta->>'speechAsset' IS NOT NULL,'music',${music},
      'operation',r."tokenUsage"->>'operation','onlyScene',r."tokenUsage"->'onlyScene',
      'written',r."tokenUsage"->'written','revised',r."tokenUsage"->'revised',
      'deferredVisuals',r."tokenUsage"->'deferredVisuals') AS board
    FROM "AnimationRun" r
    CROSS JOIN LATERAL (
      SELECT CASE WHEN pg_input_is_valid(f.content,'jsonb') THEN f.content::jsonb END AS doc
      FROM "AnimationFile" f WHERE f."runId"=r.id AND f.path IN (${SPEC_FILE},${OLD_TIMELINE})
      ORDER BY (f.path=${SPEC_FILE}) DESC,f."createdAt" DESC,f.id DESC LIMIT 1
    ) plan
    CROSS JOIN LATERAL (SELECT coalesce(doc->'production',doc) AS meta) state
    CROSS JOIN LATERAL (
      SELECT count(*) AS total, array_agg(n) FILTER (WHERE latest.saved) AS saved,
        count(*) FILTER (WHERE length(coalesce(scene->>'scriptText',scene->>'narration'))>0) AS lines,
        count(*) FILTER (WHERE length(coalesce(scene->>'scriptText',scene->>'narration'))>0
          AND length(coalesce(scene#>>'{production,voiceId}',scene->>'voiceId'))>0) AS spoken
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(doc->'scenes')='array' THEN doc->'scenes' END)
        WITH ORDINALITY AS scenes(scene,n)
      LEFT JOIN (
        SELECT DISTINCT ON (f.path) f.path,octet_length(f.content)>0 AS saved
        FROM "AnimationFile" f WHERE f."runId"=r.id AND f.path LIKE 'scenes/%.json'
        ORDER BY f.path,f."createdAt" DESC,f.id DESC
      ) latest ON latest.path='scenes/'||n||'.json'
    ) stats
    WHERE p.kind IN ('html','illustration') AND r.id=p.id AND r."userId"=p.owner
      AND doc->>'status' IS DISTINCT FROM 'draft' AND doc->>'draft' IS DISTINCT FROM 'true' AND stats.total>0`;
}

export function boardSummary(board) {
  if (!board?.count) return null;
  const {count,spoken,lines,whole,music}=board;
  // Redraws initially inherit the previous version's files.
  const pending=new Set(pendingVisuals(board));
  const visuals=(board.saved || []).filter(index=>!pending.has(index)).length;
  return {count,visuals,spoken,lines,whole,music};
}
