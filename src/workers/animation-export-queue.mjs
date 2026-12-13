import {checkRenderNode} from "../lib/domain/studio/video-node-status.js";
import {createHash} from "node:crypto";
import {Readable} from "node:stream";
import {prisma} from "../lib/prisma.js";
import {objectStorage} from "../lib/infra/storage/s3.js";
import {getCreationEnv,assertCreationAccess} from "../lib/creation/access.js";
import {renderSavedVersion} from "../lib/domain/studio/animation-agent.js";
import {renderProgress,rendererEnabled} from "../lib/domain/studio/animation-render.js";
import {exportKey,queueHeartbeat} from "../lib/domain/studio/animation-exports.js";

const lease=()=>new Date(Date.now()+60000);
const queue={stage:"export",progress:{not:null}};
async function expireOne() {
  const job=await prisma.videoOperation.findFirst({where:{...queue,status:"succeeded",saved:true,expiresAt:{lt:new Date()}},select:{id:true,attempt:true,run:{select:{userId:true}}}});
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
      orderBy:[{createdAt:"asc"},{id:"asc"}],select:{id:true,status:true,runId:true,attempt:true,run:{select:{userId:true}}}});
    if (!job) return null;
    const held=await tx.videoOperation.updateMany({where:{id:job.id,status:job.status,attempt:job.attempt,...(job.status==="running"?{leaseUntil:{lt:now}}:{})},
      data:{status:"running",attempt:{increment:1},progress:0,leaseUntil:lease()}});
    return held.count?{...job,attempt:job.attempt+1}:null;
  });
}
async function execute(job,stop) {
  const {id,attempt,runId,run:{userId}}=job;
  const where={id,attempt,status:"running"};
  const key=exportKey(userId,id,attempt),controller=new AbortController();
  const signal=AbortSignal.any([stop,controller.signal,AbortSignal.timeout(840000)]);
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
    const done=await prisma.videoOperation.updateMany({where,data:{status:"succeeded",saved:true,resultBytes:size,resultHash:hash.digest("hex"),progress:100,
      expiresAt:new Date(Date.now()+7*86400000),endedAt:new Date(),leaseUntil:null,errorCode:null}});
    if (!done.count) await objectStorage().delete(key);
  } catch(error) {
    if (uploaded) {
      // A commit may have succeeded despite a lost acknowledgement. Never
      // remove a published object without rereading the authoritative row.
      const row=await prisma.videoOperation.findUnique({where:{id},select:{status:true,attempt:true}});
      if (row?.status==="succeeded" && row.attempt===attempt) return;
      await objectStorage().delete(key).catch(()=>{});
    }
    const retry=stop.aborted || (error.code==="ANIMATION_RENDER_BUSY" && attempt<3);
    const errorCode=["ANIMATION_INVALID_FILE","ANIMATION_LISTEN_REQUIRED","ANIMATION_MIX_MISMATCH","ANIMATION_MEDIA_MISSING","ANIMATION_VOICE_MISSING","ANIMATION_MEDIA_LIMIT","CREATION_NOT_ENABLED"].includes(error.code)?error.code:"ANIMATION_RENDER_UNAVAILABLE";
    await prisma.videoOperation.updateMany({where,data:retry?{status:"queued",leaseUntil:null,progress:0}:{status:"failed",errorCode,endedAt:new Date(),leaseUntil:null}});
  } finally {clearInterval(interval);controller.abort();}
}

// A single slot across all exporter replicas. A request for a movie never
// starts a language-model call and never carries permission to spend credits.
export function startFilmExports(signal) {
  if (!rendererEnabled()) return;
  let work,heartbeat,online=false;
  const tick=()=>{
    if (work || signal.aborted || !online) return;
    work=checkRenderNode().then(state=>state==="ready" && !signal.aborted?claim():null).then(job=>job && execute(job,signal)).catch(()=>console.error("[VIDEO_EXPORT_QUEUE_FAILED]")).finally(()=>{work=null;});
  };
  const beat=()=>{
    if (heartbeat || signal.aborted) return;
    heartbeat=checkRenderNode().then(async state=>{
      online=state==="ready" || state==="busy";
      if (online && !signal.aborted) {
        await prisma.serviceHeartbeat.upsert({where:{id:queueHeartbeat},create:{id:queueHeartbeat,details:{mix:3,review:2}},update:{updatedAt:new Date(),details:{mix:3,review:2}}});
        if (state==="ready") tick();
      }
      await expireOne();
    }).catch(()=>{online=false;console.error("[VIDEO_EXPORT_HEARTBEAT_FAILED]");}).finally(()=>{heartbeat=null;});
  };
  beat();tick();
  const runner=setInterval(tick,5000),refresh=setInterval(beat,30000);
  return async()=>{clearInterval(runner);clearInterval(refresh);await work;await heartbeat;};
}
