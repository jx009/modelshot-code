import {z} from "zod";
import {requireAdmin,auditLog} from "@/lib/admin-auth";
import {AppError,readJson,errorResponse} from "@/lib/http";
import {prisma} from "@/lib/prisma";
import {rateLimit} from "@/lib/domain/identity/rate-limit";
import {lookupNewApiCosts} from "@/lib/domain/studio/new-api-costs";
import {videoCostCalls,videoCostReport} from "@/lib/domain/studio/video-costs";

const input=z.object({id:z.string().min(1).max(128)}).strict();
const maxEvents=2000,maxJobs=500;

// Read minimal metadata for one version. Do not hold a transaction while
// waiting for New API, or tie gateway availability to the production worker.
async function readVersion(db,id) {
  const run=await db.animationRun.findUnique({where:{id},select:{userId:true}});
  const video=run?null:await db.tryOn.findFirst({where:{id,OR:["video","motion-plan","motion-render"].map(tool=>({
    snapshot:{path:["tool"],equals:tool},
  }))},select:{userId:true}});
  if (!run && !video) throw new AppError("ANIMATION_RUN_NOT_FOUND",404);
  const owner=(run || video).userId;
  const events=run?await db.videoOperation.findMany({where:{runId:id,stage:{notIn:["export","reuse"]}},
    orderBy:[{createdAt:"asc"},{id:"asc"}],take:maxEvents+1,
    select:{id:true,runId:true,step:true,stage:true,provider:true,model:true,units:true,audioMs:true,credits:true,
      requestId:true,gatewayRequestId:true,gatewayCost:true,costUsd:true,status:true,submittedAt:true,respondedAt:true,endedAt:true,createdAt:true}}):[];
  const charges=run?await db.animationCharge.findMany({where:{runId:id,userId:owner},orderBy:{createdAt:"asc"},take:maxEvents,
    select:{channelName:true,idempotencyKey:true,inputTokens:true,cachedInputTokens:true,outputTokens:true}}):[];
  const jobs=await db.$queryRaw`SELECT j.id,j.status,j.snapshot->>'tool' AS tool,j."costUsd",j."requestId",j."updateTime",
      COALESCE(j.snapshot->>'videoProvider',j.snapshot->>'provider',j.provider) AS provider,
      CASE j.snapshot->>'tool' WHEN 'video' THEN j.snapshot->>'videoModel' WHEN 'motion-plan' THEN j.snapshot->>'chatModel' ELSE j.snapshot->>'imageModel' END AS model,
      CASE WHEN j.snapshot->>'tool'='tts' THEN char_length(trim(j.snapshot#>>'{params,prompt}')) END AS characters
    FROM "TryOn" j WHERE j."userId"=${owner} AND
      ((${!!video} AND j.id=${id}) OR (${!!run} AND j.snapshot ? 'animationRunId' AND j.snapshot->>'animationRunId'=${id}))
    ORDER BY j."createTime",j.id LIMIT ${maxJobs+1}`;
  const calls=videoCostCalls(events.slice(0,maxEvents),charges,jobs.slice(0,maxJobs));
  return {owner,calls,truncated:events.length>maxEvents || jobs.length>maxJobs};
}

// Only an exact relay match can become a historical price. A comparison by
// time and token counts is a display-only estimate, never a settlement.
async function pinPrices(adminId,owner,runId,calls,billing) {
  const prices=[];
  for (const call of calls) {
    const quote=billing.matches.get(call.id);
    if (!call.job && quote?.source==="gateway" && !call.gatewayCost) {
      prices.push({id:call.id,request:call.gatewayRequestId || call.requestId,quote});
    }
  }
  if (!prices.length) return;
  const count=await prisma.$executeRaw`UPDATE "VideoOperation" AS e
    SET "gatewayCost"=p.quote, "costUsd"=(p.quote->>'quota')::float8 / (p.quote->>'quotaPerUnit')::float8
    FROM jsonb_to_recordset(${JSON.stringify(prices)}::jsonb) AS p(id text,request text,quote jsonb)
    WHERE e."runId"=${runId} AND e.id=p.id AND COALESCE(e."gatewayRequestId",e."requestId")=p.request
      AND e."gatewayCost" IS NULL AND e."costUsd" IS NULL AND e.status<>'running'`;
  if (count) await auditLog(adminId,"VIDEO_GATEWAY_COST",owner,{runId,count});
}

export async function POST(request) {
  try {
    const auth=await requireAdmin(request);
    if (auth.response) return auth.response;
    const {id}=await readJson(request,input);
    await rateLimit("admin-video-costs",auth.user.id,30,60);
    const {owner,calls,truncated}=await prisma.$transaction(tx=>readVersion(tx,id),{isolationLevel:"RepeatableRead"});
    const billing=await lookupNewApiCosts(calls);
    await pinPrices(auth.user.id,owner,id,calls,billing);
    return Response.json(videoCostReport(calls,billing,truncated),{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) { return errorResponse(error); }
}
