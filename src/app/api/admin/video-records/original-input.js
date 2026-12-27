import {SPEC_FILE,OLD_TIMELINE} from "@/lib/video/film-spec";

const value = text => typeof text==="string" && text.trim() ? text : null;

// Only called for one authorized record. The first saved project file is
// append-only and still has the paste before the writer separated the brief.
// Later versions may contain an edited script or an unrelated follow-up.
export async function originalVideoInput(db,item) {
  if (item.kind==="video") {
    const [row]=await db.$queryRaw`SELECT snapshot#>>'{params,prompt}' AS prompt
      FROM "TryOn" WHERE id=${item.id} AND "userId"=${item.owner}
      AND snapshot->>'tool' IN ('video','motion-plan','motion-render')
      AND jsonb_typeof(snapshot#>'{params,prompt}')='string'`;
    return value(row?.prompt) ? {prompt:row.prompt,origin:"job"} : null;
  }
  const [row]=await db.$queryRaw`SELECT
      r."tokenUsage"#>>'{creation,prompt}' AS prompt,
      r."tokenUsage"#>'{creation,flexible}' AS flexible,
      r."tokenUsage"#>'{creation,seconds}' AS seconds,
      CASE WHEN s.messages#>>'{0,role}'='user' THEN s.messages#>>'{0,text}' END AS first,
      (SELECT CASE WHEN octet_length(f.content)<=1048576 THEN f.content END
       FROM "AnimationFile" f WHERE f."runId"=r.id AND f.path IN (${SPEC_FILE},${OLD_TIMELINE})
       ORDER BY f."createdAt" ASC,f.id ASC LIMIT 1) AS manifest
    FROM "AnimationRun" r JOIN "AnimationSession" s ON s.id=r."sessionId" AND s."userId"=r."userId"
    WHERE r."sessionId"=${item.project} AND r."userId"=${item.owner} AND r.version=1`;
  if (!row) return null;
  let data;
  try {
    const doc=JSON.parse(row.manifest);
    data=doc?.production ?? doc;
  } catch { /* A missing or damaged historical file must not break billing details. */ }
  const writing=data?.writing;
  const input=writing?.input;
  const raw=value(input?.raw) || value(writing?.original) || value(row.prompt);
  const source=input?.source ?? (!writing ? data?.manuscript : null);
  const manuscript=value(source?.original) || value(source?.text);
  const historical=!writing && !["智能创作","Automatic video"].includes(row.first) && value(row.first);
  const prompt=raw || historical || null;
  if (!prompt && !manuscript) return null;
  const flexible=input?.flexible ?? row.flexible;
  const seconds=input?.seconds ?? row.seconds;
  return {origin:!raw && historical?"history":"project",prompt,manuscript,
    name:manuscript?value(source.name):null,
    flexible:typeof flexible==="boolean"?flexible:null,seconds:Number.isFinite(seconds)?seconds:null};
}
