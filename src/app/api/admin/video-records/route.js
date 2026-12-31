import {AUDITION_WAIT_MS} from "@/lib/domain/studio/audition-history";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import {videoReadiness} from "@/lib/domain/studio/video-readiness";
import {auditVideoAction} from "@/lib/domain/studio/video-admin";
import { AppError, errorResponse,readJson } from "@/lib/http";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import {originalVideoInput} from "./original-input";

const text=z.string().trim().max(160).optional();
const filters=z.object({failureChannel:text,since:z.string().datetime().optional(),until:z.string().datetime().optional(),samples:z.literal("1").optional(),metrics:z.literal("1").optional(),shortage:text,q:text,project:text,account:text,model:text,voice:text,status:text,stage:text,
  type:z.enum(["html","illustration","svg","video"]).optional(),order:z.enum(["asc","desc"]).default("desc"),
  from:z.string().datetime().optional(),to:z.string().datetime().optional(),page:z.coerce.number().int().min(1).max(5000).default(1),
  detail:z.string().min(1).max(128).optional()}).strict();
const take=20;
const cleanId=value=>typeof value==="string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value) ? value : null;
const noStore={headers:{"Cache-Control":"private, no-store"}};

// The union projects metadata only. Pagination precedes file and ledger lookups;
// no transcript, raw job JSON, message text, asset paths or keys leave Postgres.
function base(f) {
  const predicates=[];
  if (f.type) predicates.push(Prisma.sql`v.kind=${f.type}`);
  if (f.from) predicates.push(Prisma.sql`v.created>=${new Date(f.from)}`);
  if (f.to) predicates.push(Prisma.sql`v.created<${new Date(f.to)}`);
  if (f.since) predicates.push(Prisma.sql`v.created>=${new Date(f.since)}`);
  if (f.until) predicates.push(Prisma.sql`v.created<${new Date(f.until)}`);
  if (f.project) predicates.push(Prisma.sql`(v.project=${f.project} OR strpos(lower(v.name),lower(${f.project}))>0)`);
  if (f.account) predicates.push(Prisma.sql`(v.owner=${f.account} OR lower(u.email)=lower(${f.account}) OR u.name=${f.account})`);
  if (f.status) predicates.push(Prisma.sql`v.status=${f.status}`);
  if (f.model) predicates.push(Prisma.sql`(v.provider=${f.model} OR v.model=${f.model} OR EXISTS(SELECT 1 FROM "VideoOperation" e WHERE e."runId"=v.id AND (e.model=${f.model} OR e.provider=${f.model})))`);
  if (f.voice) predicates.push(Prisma.sql`(v.voice=${f.voice} OR EXISTS(SELECT 1 FROM "VideoOperation" e WHERE e."runId"=v.id AND (e.voice=${f.voice} OR e.stage IN ('voice','reuse') AND e.provider=${f.voice})))`);
  if (f.stage) {
    const channel=f.failureChannel?Prisma.sql`AND COALESCE(e.provider,v.provider)=${f.failureChannel}`:Prisma.empty;
    const video=f.failureChannel?Prisma.sql`AND v.provider=${f.failureChannel}`:Prisma.empty;
    predicates.push(Prisma.sql`(EXISTS(SELECT 1 FROM "VideoOperation" e WHERE e."runId"=v.id AND e.stage=${f.stage} AND e.status IN ('failed','interrupted') ${channel}) OR (v.kind='video' AND v.status='failed' AND v.operation=${f.stage} ${video}))`);
  }
  if (f.q) predicates.push(Prisma.sql`(v.id=${f.q} OR v.project=${f.q} OR v.request=${f.q}
    OR EXISTS(SELECT 1 FROM "VideoOperation" e WHERE e."runId"=v.id AND (e.id=${f.q} OR e."requestId"=${f.q} OR e."gatewayRequestId"=${f.q} OR e."auditionId"=${f.q}))
    OR EXISTS(SELECT 1 FROM "AnimationCharge" c WHERE c."runId"=v.id AND c."userId"=v.owner AND (c.id=${f.q} OR c."idempotencyKey"=${f.q}))
    OR EXISTS(SELECT 1 FROM "CreditTransaction" t WHERE t.id=${f.q} AND t."userId"=v.owner AND
      (t."tryOnId"=v.id OR EXISTS(SELECT 1 FROM "VideoOperation" e WHERE e."runId"=v.id AND e.stage='export' AND t."businessKey"='animation:mp4:'||e.id)
       OR EXISTS(SELECT 1 FROM "AnimationCharge" c WHERE c."runId"=v.id AND c."userId"=v.owner AND
        t."businessKey" IN ('animation:'||c."idempotencyKey",'refund:animation:'||c."idempotencyKey"))))
    OR EXISTS(SELECT 1 FROM "TryOn" j WHERE j."userId"=v.owner AND (j.id=v.id OR (j.snapshot ? 'animationRunId' AND j.snapshot->>'animationRunId'=v.id)) AND
      (j.id=${f.q} OR j."requestId"=${f.q} OR EXISTS(SELECT 1 FROM "GenerationAttempt" a WHERE a."tryOnId"=j.id AND (a.id=${f.q} OR a."requestId"=${f.q}))
       OR EXISTS(SELECT 1 FROM "CreditTransaction" t WHERE t.id=${f.q} AND t."tryOnId"=j.id AND t."userId"=v.owner))))`);
  if (f.shortage) predicates.push(Prisma.sql`(v.speech->>'provider'=${f.shortage} AND (v.speech->>'requested')::int>(v.speech->>'ready')::int AND v.status IN ('paused','failed','cancelled','completed','held','ended'))`);
  if (f.detail) predicates.push(Prisma.sql`v.id=${f.detail}`);
  return Prisma.sql`SELECT v.id,v.name,v.speech,v.kind,v.owner,u.email,v.project,v.version,v.status,v.created,v.updated,v.ended,v.error,v.provider,v.model,v.voice,v.duration,v.pending,v.operation,v.request,v.cost,v.origin,v.timing,v.waived,v.revision FROM (
    SELECT r.id, CASE WHEN s.kind='html' AND r."tokenUsage"#>>'{illustration,style}' IS NOT NULL THEN 'illustration' ELSE s.kind END AS kind,
      r."userId" AS owner, r."sessionId" AS project, s.name, r.version,
      CASE WHEN r."tokenUsage"->'pendingSettlement'->>'cost' IS NOT NULL THEN 'held' ELSE r.status END AS status,
      r."createdAt" AS created,r."updatedAt" AS updated,r."completedAt" AS ended,r."errorCode" AS error,
      r."tokenUsage"->>'channel' AS provider,NULL::text AS model,r."tokenUsage"#>>'{sound,voice,provider}' AS voice,
      r."tokenUsage"->>'duration' AS duration,r."tokenUsage"#>>'{pendingSettlement,cost}' AS pending,
      r."tokenUsage"->>'operation' AS operation,NULL::text AS request,NULL::float8 AS cost,r."tokenUsage"->'speechProgress' AS speech,
      r."tokenUsage"->>'fromVersion' AS origin,r."tokenUsage"#>>'{timing,index}' AS timing,r."tokenUsage"->>'waived'='true' AS waived,r."pendingEdit" IS NOT NULL AS revision
    FROM "AnimationRun" r JOIN "AnimationSession" s ON r."sessionId"=s.id AND r."userId"=s."userId"
    UNION ALL
    SELECT j.id,'video',j."userId",j.snapshot->>'documentId',d.name,NULL::integer,j.status,j."createTime",j."updateTime",
      CASE WHEN j.status IN ('failed','succeeded','cancelled') THEN j."updateTime" END,j."errorCode",
      COALESCE(j.snapshot->>'videoProvider',j.snapshot->>'provider',j.provider),j.snapshot->>'videoModel',NULL::text,
      j.snapshot#>>'{params,duration}',NULL::text,j.snapshot->>'tool',j."requestId",j."costUsd",NULL::jsonb,NULL::text,NULL::text,NULL::boolean,false
    FROM "TryOn" j LEFT JOIN "StudioDocument" d ON j.snapshot->>'documentId'=d.id AND j."userId"=d."userId"
    WHERE j.snapshot->>'tool' IN ('video','motion-render','motion-plan')
  ) v LEFT JOIN "User" u ON v.owner=u.id ${predicates.length?Prisma.sql`WHERE ${Prisma.join(predicates," AND ")}`:Prisma.empty}`;
}

// Bound operational diagnostics to an explicit window. Distinct projects and
// versions are counted separately from calls; unknown cost stays null.
async function metrics(db,f) {
  const end=f.until || f.to?new Date(f.until || f.to):new Date();
  const start=f.since || f.from?new Date(f.since || f.from):new Date(end.getTime()-7*86400000);
  if (end<=start || end-start>32*86400000) throw new AppError("INVALID_INPUT",422);
  const since=start.toISOString(),until=end.toISOString();
  const rows=await db.$queryRaw`WITH selected AS (${base({...f,from:since,to:until})}),
    demand AS (
      SELECT speech->>'provider' AS provider,sum((speech->>'requested')::int)::int AS requested,
        sum((speech->>'requested')::int-(speech->>'ready')::int)::int AS missing
      FROM selected WHERE speech->>'provider' IS NOT NULL AND status IN ('paused','failed','cancelled','completed','held','ended')
      GROUP BY speech->>'provider'
    ), calls AS (
      SELECT s.project,s.id AS run,e.stage,COALESCE(e.provider,s.provider) AS provider,e.status,e.step,
        e."costUsd" AS cost,COALESCE(e."submittedAt",e."createdAt") AS started,COALESCE(e."respondedAt",e."endedAt") AS ended
      FROM selected s JOIN "VideoOperation" e ON s.id=e."runId" WHERE s.kind<>'video' AND e.stage<>'reuse' AND e.status NOT IN ('not_submitted','cancelled','queued')
      UNION ALL
      SELECT project,id,operation,provider,status,NULL::integer,cost,created,ended FROM selected WHERE kind='video' AND status NOT IN ('cancelled','queued')
    ), stages AS (
      SELECT *,row_number() OVER(PARTITION BY run,stage,step ORDER BY started) AS retry,
        row_number() OVER(PARTITION BY run,stage ORDER BY (status IN ('succeeded','needs_timing','expired')) DESC,started) AS ordinal FROM calls
    ), totals AS (SELECT provider,stage,count(*)::int AS attempts,count(DISTINCT project)::int AS projects,count(DISTINCT run)::int AS versions,
      count(*) FILTER (WHERE status IN ('succeeded','needs_timing','expired'))::int AS succeeded,
      count(*) FILTER (WHERE status IN ('failed','interrupted'))::int AS failed,
      count(*) FILTER (WHERE retry>1 AND (step IS NOT NULL OR stage='export'))::int AS retries,
      avg(EXTRACT(EPOCH FROM (ended-started))) FILTER (WHERE ordinal=1 AND status IN ('succeeded','needs_timing','expired'))::float8 AS seconds,
      sum(cost) AS cost,count(cost)::int AS priced
    FROM stages GROUP BY provider,stage)
    SELECT COALESCE(t.provider,d.provider) AS provider,COALESCE(t.stage,'voice') AS stage,
      COALESCE(t.attempts,0) AS attempts,COALESCE(t.projects,0) AS projects,COALESCE(t.versions,0) AS versions,COALESCE(t.succeeded,0) AS succeeded,COALESCE(t.failed,0) AS failed,COALESCE(t.retries,0) AS retries,t.seconds,t.cost,t.priced,d.requested,d.missing
    FROM totals t FULL JOIN demand d ON t.provider=d.provider AND t.stage='voice'
    ORDER BY failed DESC NULLS LAST,attempts DESC LIMIT 100`;
  return {since,until,rows};
}

// Auditions are independent of project runs. Never include them in the number
// of films, or expose a stored take, object key, receipt or the input digest.
async function samples(db,f) {
  const predicates=[];
  if (f.since) predicates.push(Prisma.sql`a."createdAt">=${new Date(f.since)}`);
  if (f.until) predicates.push(Prisma.sql`a."createdAt"<${new Date(f.until)}`);
  if (f.from) predicates.push(Prisma.sql`a."createdAt">=${new Date(f.from)}`);
  if (f.to) predicates.push(Prisma.sql`a."createdAt"<${new Date(f.to)}`);
  if (f.account) predicates.push(Prisma.sql`(a."userId"=${f.account} OR lower(u.email)=lower(${f.account}) OR u.name=${f.account})`);
  if (f.model) predicates.push(Prisma.sql`(a.provider=${f.model} OR a.model=${f.model})`);
  if (f.voice) predicates.push(Prisma.sql`(a.voice=${f.voice} OR a.provider=${f.voice})`);
  if (f.q) predicates.push(Prisma.sql`(a.id=${f.q} OR a."requestId"=${f.q} OR t.id=${f.q})`);
  const state=Prisma.sql`CASE WHEN a.status='running' AND a."updatedAt"<=${new Date(Date.now()-AUDITION_WAIT_MS)} THEN 'uncertain' ELSE a.status END`;
  if (f.status) predicates.push(Prisma.sql`${state}=${f.status}`);
  const order=f.order==="asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const list=await db.$queryRaw`SELECT a.id,a.provider,a.voice,${state} AS status,a.model,a."audioMs",a.characters,a."submittedAt",a."errorCode",a."billingUnit",a."billingRate",a."createdAt",a."updatedAt",a."userId",u.email,a."requestId",a."costUsd",a.credits,t.amount,t.id AS "transaction"
      ,(SELECT count(DISTINCT e."runId")::int FROM "VideoOperation" e JOIN "AnimationRun" r ON r.id=e."runId"
          WHERE e."auditionId"=a.id AND e.stage='reuse' AND e.status='succeeded' AND r."userId"=a."userId") AS "reusedVersions"
    FROM "SpeechAudition" a LEFT JOIN "User" u ON u.id=a."userId"
    LEFT JOIN "CreditTransaction" t ON t."businessKey"='animation:sample:'||a.id AND t."userId"=a."userId"
    ${predicates.length?Prisma.sql`WHERE ${Prisma.join(predicates," AND ")}`:Prisma.empty}
    ORDER BY a."createdAt" ${order},a.id LIMIT ${take+1} OFFSET ${(f.page-1)*take}`;
  return {more:list.length>take,items:list.slice(0,take).map(row=>({...row,errorCode:cleanId(row.errorCode),requestId:cleanId(row.requestId)}))};
}

async function records(db,f) {
  if (f.samples) return samples(db,f);
  if (f.metrics) return metrics(db,f);
  const order=f.order==="asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const list=await db.$queryRaw`WITH page AS (${base(f)} ORDER BY created ${order},kind,id LIMIT ${take+1} OFFSET ${f.detail?0:(f.page-1)*take})
    SELECT p.*,stat.calls,stat.credits,media.charges,media."heldCredits",shots.summary,expense."recordedCost",expense.dispatched,expense.untimed,expense.exports,expense."exportCredits"
    FROM page p
    LEFT JOIN LATERAL (SELECT sum(e."costUsd") AS "recordedCost",
      count(e."submittedAt") FILTER (WHERE e.stage NOT IN ('export','reuse'))::int AS dispatched,
      count(*) FILTER (WHERE e.stage NOT IN ('export','reuse') AND e."submittedAt" IS NULL AND e.status NOT IN ('not_submitted','cancelled','queued'))::int AS untimed,
      (sum(e.credits) FILTER (WHERE e.stage='export' AND e.status IN ('succeeded','expired')))::int AS "exportCredits",
      count(*) FILTER (WHERE e.stage='export')::int AS exports FROM "VideoOperation" e WHERE e."runId"=p.id) expense ON true
    LEFT JOIN LATERAL (SELECT count(*)::int calls,(sum(c."creditsCharged") FILTER (WHERE c."refundedAt" IS NULL))::int credits FROM "AnimationCharge" c WHERE c."runId"=p.id) stat ON true
    LEFT JOIN LATERAL (SELECT sum((SELECT -sum(t.amount) FROM "CreditTransaction" t WHERE t."tryOnId"=j.id AND t."userId"=j."userId" AND t.channel='credits' AND t.type IN ('consume','refund')))::int charges,
        sum(CASE WHEN b.state='held' AND b.channel='credits' THEN b.amount ELSE 0 END)::int AS "heldCredits"
      FROM "TryOn" j LEFT JOIN "CreditReservation" b ON b."tryOnId"=j.id AND j."userId"=b."userId" WHERE j."userId"=p.owner AND
        ((p.kind='video' AND j.id=p.id) OR (p.kind<>'video' AND j.snapshot ? 'animationRunId' AND j.snapshot->>'animationRunId'=p.id))) media ON true
    LEFT JOIN LATERAL (SELECT json_build_object('count',jsonb_array_length(a.doc->'scenes'),
      'spoken',(SELECT count(*) FROM jsonb_array_elements(a.doc->'scenes') s WHERE s->>'voiceId' IS NOT NULL),
      'lines',(SELECT count(*) FROM jsonb_array_elements(a.doc->'scenes') s WHERE length(s->>'narration')>0),
      'whole',a.doc->>'speechAsset' IS NOT NULL,
      'music',((a.doc->>'music' IS NOT NULL OR a.doc->>'musicAsset' IS NOT NULL) AND a.doc->>'volume' IS DISTINCT FROM '0') OR (a.doc->>'scoreVolume' IS DISTINCT FROM '0' AND a.doc->>'originalMusic' IS DISTINCT FROM 'false' AND EXISTS(SELECT 1 FROM (SELECT DISTINCT ON (f.path) f.content FROM "AnimationFile" f WHERE f."runId"=p.id AND f.path LIKE 'scenes/%' ORDER BY f.path,f."createdAt" DESC,f.id DESC) z WHERE z.content ~ '"sound"[[:space:]]*:[[:space:]]*"(keys|bell|pad|bass|kick|piano|harp|strings|cello|flute|pizz|electric|kalimba|zither)"')),
      'visuals',(SELECT count(*) FROM (SELECT DISTINCT ON (x.path) x.path,length(x.content) AS bytes FROM "AnimationFile" x WHERE x."runId"=p.id AND x.path LIKE 'scenes/%' ORDER BY x.path,x."createdAt" DESC,x.id DESC) v WHERE v.bytes>0)) summary
      FROM (SELECT content::jsonb doc FROM "AnimationFile" WHERE "runId"=p.id AND path='timeline.json' ORDER BY "createdAt" DESC,id DESC LIMIT 1) a) shots ON true
    ORDER BY p.created ${order},p.kind,p.id`;
  const items=list.slice(0,take).map(({request,calls,credits,charges,...row})=>({...row,request:cleanId(request),error:cleanId(row.error),
    calls:row.kind==="video"?null:calls,credits:row.kind==="video"?charges:(credits||0)+(charges||0)+(row.exportCredits||0),mediaCredits:charges}));
  if (!f.detail) return {items,more:list.length>take};
  const item=items[0];
  if (!item) throw new AppError("ANIMATION_RUN_NOT_FOUND",404);
  const originalInput=await originalVideoInput(db,item);
  const jobs=await db.$queryRaw`SELECT j.id,j.status,j.snapshot->>'tool' AS tool,COALESCE(j.snapshot->>'videoProvider',j.snapshot->>'provider',j.provider) AS provider,
    CASE j.snapshot->>'tool' WHEN 'video' THEN j.snapshot->>'videoModel' WHEN 'motion-plan' THEN j.snapshot->>'chatModel' WHEN 'motion-render' THEN NULL ELSE j.snapshot->>'imageModel' END AS model,
    CASE WHEN j.snapshot->>'tool'='tts' THEN char_length(trim(j.snapshot#>>'{params,prompt}')) END AS characters,
    j."costUsd",j."errorCode",j."createTime",j."updateTime",j."requestId",j."retryOfId",b.channel AS "holdChannel",b.amount AS "holdAmount",b.state AS "holdState",b."createdAt" AS "reservedAt"
    FROM "TryOn" j LEFT JOIN "CreditReservation" b ON b."tryOnId"=j.id AND b."userId"=j."userId"
    WHERE j."userId"=${item.owner} AND (j.id=${item.id} OR (j.snapshot ? 'animationRunId' AND j.snapshot->>'animationRunId'=${item.id})) ORDER BY j."createTime" LIMIT 200`;
  const ids=jobs.map(v=>v.id);
  const attempts=await db.generationAttempt.findMany({where:{tryOnId:{in:ids}},orderBy:{startedAt:"asc"},take:400,select:{id:true,fence:true,tryOnId:true,provider:true,requestId:true,state:true,errorCode:true,startedAt:true,endedAt:true}});
  const events=await db.videoOperation.findMany({where:{runId:item.id},orderBy:[{createdAt:"asc"},{id:"asc"}],take:400});
  const charges=await db.animationCharge.findMany({where:{runId:item.id,userId:item.owner},orderBy:{createdAt:"asc"},select:{id:true,refundedAt:true,allocations:true,channelName:true,idempotencyKey:true,creditsCharged:true,inputTokens:true,cachedInputTokens:true,outputTokens:true,createdAt:true}});
  const keys=charges.flatMap(c=>[`animation:${c.idempotencyKey}`,`refund:animation:${c.idempotencyKey}`]);
  for (const event of events) if (event.stage==="export" && event.credits) keys.push(`animation:mp4:${event.id}`);
  const transactions=await db.creditTransaction.findMany({where:{userId:item.owner,OR:[{tryOnId:{in:ids}},{businessKey:{in:keys}}]},orderBy:{createdAt:"asc"},take:500,select:{id:true,sourceTransactionId:true,tryOnId:true,type:true,amount:true,channel:true,createdAt:true}});
  return {item,originalInput,events:events.map(e=>({...e,requestId:cleanId(e.requestId),errorCode:cleanId(e.errorCode)})),charges:charges.map(({allocations,...row})=>({...row,reversible:Array.isArray(allocations) && !!row.creditsCharged && !row.refundedAt})),transactions,
    jobs:jobs.map(j=>({...j,requestId:cleanId(j.requestId),errorCode:cleanId(j.errorCode)})),attempts:attempts.map(a=>({...a,requestId:cleanId(a.requestId),errorCode:cleanId(a.errorCode)})),
    truncated:jobs.length>=200 || attempts.length>=400 || events.length>=400 || transactions.length>=500};
}

export async function GET(request) {
  try {
    const auth=await requireAdmin(request);
    if (auth.response) return auth.response;
    await rateLimit("admin-video-records",auth.user.id,100,60);
    if (new URL(request.url).searchParams.has("readiness")) return Response.json(await videoReadiness(),noStore);
    const result=filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!result.success) throw new AppError("INVALID_INPUT",422);
    const body=await prisma.$transaction(tx=>records(tx,result.data),{isolationLevel:"RepeatableRead",timeout:10000});
    return Response.json({...body,canManage:auth.user.role==="root"},noStore);
  } catch(error) {return errorResponse(error);}
}

const action=z.object({action:z.enum(["refund","retryExport","resume"]),id:z.string().min(1).max(128),runId:z.string().min(1).max(128),reason:z.string().trim().min(3).max(500),confirm:z.literal(true)}).strict();
export async function POST(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    await rateLimit("video-admin-actions",auth.user.id,30,3600);
    const input=await readJson(request,action);
    return Response.json(await auditVideoAction(auth.user.id,request.headers.get("Idempotency-Key"),input),noStore);
  } catch(error) {return errorResponse(error);}
}
