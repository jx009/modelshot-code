import {checkRenderNode} from "../lib/domain/studio/video-node-status.js";
import {createHash} from "node:crypto";
import {Readable} from "node:stream";
import {prisma} from "../lib/prisma.js";
import {objectStorage} from "../lib/infra/storage/s3.js";
import {getCreationEnv,assertCreationAccess} from "../lib/creation/access.js";
import {renderSavedVersion} from "../lib/domain/studio/animation-agent.js";
import {renderProgress,rendererEnabled} from "../lib/domain/studio/animation-render.js";
import {exportKey,queueHeartbeat,publishExport} from "../lib/domain/studio/animation-exports.js";
import {waitForIdle} from "./shutdown.mjs";
import {MAX_FILM_SECONDS,renderTimeoutMs} from "../lib/video/film-capacity.mjs";

const lease=()=>new Date(Date.now()+60000);
const queue={stage:"export",progress:{not:null}};
export async function expireOne() {
  // Only a reviewed public film retains its MP4. Private download deadlines
  // and seven-day share links are independent and remain unchanged.
  const job=await prisma.videoOperation.findFirst({where:{...queue,status:"succeeded",saved:true,expiresAt:{lt:new Date()},
    OR:[{publication:null},{publication:{is:{status:{not:"published"}}}}]},
    select:{id:true,attempt:true,run:{select:{userId:true}}}});
  if (!job) return;
  await objectStorage().delete(exportKey(job.run.userId,job.id,job.attempt));
  await prisma.videoOperation.updateMany({where:{id:job.id,status:"succeeded"},data:{status:"expired",saved:false}});
}
async function claim() {
  const now=new Date();
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('animation-export',0))::text`;
    await tx.videoOperation.updateMany({where:{...queue,status:"running",leaseUntil:{lt:now},attempt:{gte:3}},data:{status:"failed",endedAt:now,errorCode:"ANIMATION_INTERRUPTED",leaseUntil:null}});
    if (await tx.videoOperation.findFirst({where:{...queue,status:"running",leaseUntil:{gte:now}},select:{id:true}})) return null;
    const job=await tx.videoOperation.findFirst({where:{...queue,OR:[{status:"queued"},{status:"running",leaseUntil:{lt:now}}]},
      orderBy:[{createdAt:"asc"},{id:"asc"}],select:{id:true,status:true,runId:true,billingRate:true,attempt:true,run:{select:{userId:true}}}});
    if (!job) return null;
    const held=await tx.videoOperation.updateMany({where:{id:job.id,status:job.status,attempt:job.attempt,...(job.status==="running"?{leaseUntil:{lt:now}}:{})},
      data:{status:"running",attempt:{increment:1},progress:0,leaseUntil:lease()}});
    return held.count?{...job,attempt:job.attempt+1}:null;
  });
}
async function execute(job,stop,isStopping) {
  const {id,attempt,runId,run:{userId}}=job;
  const where={id,attempt,status:"running"};
  const key=exportKey(userId,id,attempt),controller=new AbortController();
  const signal=AbortSignal.any([stop,controller.signal,AbortSignal.timeout(renderTimeoutMs(MAX_FILM_SECONDS)+240000)]);
  const request=`${id}-${attempt}`;
  let polling=false,storing=false,uploaded=false;
  const interval=setInterval(async()=>{
    if (polling || signal.aborted) return;
    polling=true;
    try {
      const progress=storing?null:await renderProgress(request).catch(()=>null);
      const active=await prisma.videoOperation.updateMany({where,data:{leaseUntil:lease(),...(!storing && progress!=null?{progress}:{})}});
      if (!active.count) controller.abort();
    } catch {controller.abort();} finally {polling=false;}
  },3500);
  try {
    assertCreationAccess(await getCreationEnv(userId),{kind:"animation",runs:true});
    const {body,size}=await renderSavedVersion(userId,runId,signal,request);
    storing=true;
    const live=await prisma.videoOperation.updateMany({where,data:{progress:97,leaseUntil:lease()}});
    if (!live.count) {await body.cancel();return;}
    const hash=createHash("sha256"),input=Readable.fromWeb(body);
    let written=0;
    const source=Readable.from((async function*(){
      for await (const chunk of input) {
        written+=chunk.byteLength;
        if (written>size) throw new Error("Unexpected export size");
        hash.update(chunk);yield chunk;
      }
      if (written!==size) throw new Error("Incomplete export");
    })(),{objectMode:false});
    try {await objectStorage().putStream(key,source,size,"video/mp4",signal);uploaded=true;}
    finally {input.destroy();source.destroy();}
    if (written!==size) throw new Error("Incomplete export");
    const digest=hash.digest("hex");
    const published=await prisma.$transaction(tx=>publishExport(tx,job,size,digest));
    if (!published) await objectStorage().delete(key);
  } catch(error) {
    if (uploaded) {
      // A commit may have succeeded despite a lost acknowledgement. Never
      // remove a published object without rereading the authoritative row.
      const row=await prisma.videoOperation.findUnique({where:{id},select:{status:true,attempt:true}});
      if (row?.status==="succeeded" && row.attempt===attempt) return;
      await objectStorage().delete(key).catch(()=>{});
    }
    const errorCode=["INSUFFICIENT_CREDITS","ANIMATION_INVALID_FILE","ANIMATION_LISTEN_REQUIRED","ANIMATION_MIX_MISMATCH","ANIMATION_MEDIA_MISSING","ANIMATION_VOICE_MISSING","ANIMATION_MEDIA_LIMIT","CREATION_NOT_ENABLED"].includes(error.code)?error.code:"ANIMATION_RENDER_UNAVAILABLE";
    // The local renderer may exit before our 45s grace period is over.
    const retry=stop.aborted || (isStopping() && errorCode==="ANIMATION_RENDER_UNAVAILABLE") || (error.code==="ANIMATION_RENDER_BUSY" && attempt<3);
    await prisma.videoOperation.updateMany({where,data:retry?{status:"queued",leaseUntil:null,progress:0}:{status:"failed",errorCode,
      shot:errorCode==="ANIMATION_MIX_MISMATCH"?error.shot ?? null:null,endedAt:new Date(),leaseUntil:null}});
  } finally {clearInterval(interval);controller.abort();await waitForIdle(()=>polling);}
}

// A single slot across replicas. Only the rate confirmed at admission can be charged.
export function startFilmExports(signal) {
  if (!rendererEnabled()) return;
  let work,heartbeat,online=false,stopping=false;
  const tick=()=>{
    if (stopping || work || signal.aborted || !online) return;
    work=checkRenderNode().then(state=>state==="ready" && !stopping && !signal.aborted?claim():null)
      .then(job=>job && execute(job,signal,()=>stopping))
      .catch(()=>console.error("[VIDEO_EXPORT_QUEUE_FAILED]")).finally(()=>{work=null;});
  };
  const beat=()=>{
    if (stopping || heartbeat || signal.aborted) return;
    heartbeat=checkRenderNode().then(async state=>{
      online=state==="ready" || state==="busy";
      if (online && !stopping && !signal.aborted) {
        await prisma.serviceHeartbeat.upsert({where:{id:queueHeartbeat},create:{id:queueHeartbeat,details:{mix:3,review:2}},update:{updatedAt:new Date(),details:{mix:3,review:2}}});
        if (state==="ready") tick();
      }
      if (!stopping && !signal.aborted) await expireOne();
    }).catch(()=>{online=false;console.error("[VIDEO_EXPORT_HEARTBEAT_FAILED]");}).finally(()=>{heartbeat=null;});
  };
  beat();tick();
  const runner=setInterval(tick,5000),refresh=setInterval(beat,30000);
  return async()=>{stopping=true;clearInterval(runner);clearInterval(refresh);await Promise.all([work,heartbeat]);};
}
