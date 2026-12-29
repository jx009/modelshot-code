import {createHash} from "node:crypto";
import {AppError} from "../../http.js";
import {ACTIVE} from "../generation/contracts.js";
import {prisma} from "../../prisma.js";
import {imageCreditCost} from "../../studio/image-pricing.js";
import {imageSizeError} from "../../studio/image-size.js";
import {artEstimate} from "../../video/illustrations.js";
import {drawingList,drawingRequest} from "../../video/illustration-director.js";
import {capabilities,studioConfig} from "./providers.js";
import {studioRequestId,submitStudioJob} from "./jobs.js";

export async function illustrationChannels(userId,ratio,db=prisma) {
  const config={},caps={};
  for(const tool of ["generate","edit"]) {
    try {
      config[tool]=await studioConfig(db,undefined,"image",tool,{userId,imageOnly:true,skipPreview:true});
      caps[tool]=await capabilities(db,config[tool],undefined,{userId,imageOnly:true});
      if(!caps[tool].tools.some(t=>t.id===tool && t.available)) throw new AppError("ILLUSTRATION_OFFLINE",503);
    } catch {
      if(tool==="generate") throw new AppError("ILLUSTRATION_OFFLINE",503);
      delete config.edit;
    }
  }
  const legacy=ratio==="9:16"?"1024x1536":ratio==="1:1"?"1024x1024":"1536x1024";
  const sizes=[ratio+"@1K",ratio+"@2K",legacy];
  const supported=sizes.filter(size=>!imageSizeError(config.generate,size));
  if(!supported.length) throw new AppError("ILLUSTRATION_OFFLINE",503);
  const compatible=config.edit && supported.find(size=>!imageSizeError(config.edit,size));
  const size=compatible || supported[0];
  const rate=tool=>imageCreditCost(caps[tool].tools.find(t=>t.id===tool),size,0);
  const offer={size,references:!!compatible,generate:rate("generate"),edit:compatible?rate("edit"):null};
  const identity=c=>c && [c.imageProvider,c.imageKind,c.imageModel,c.baseURL];
  offer.terms=createHash("sha256").update(JSON.stringify([userId,ratio,offer,identity(config.generate),compatible && identity(config.edit)])).digest("hex");
  return {offer,config,caps};
}
export async function approveIllustrations(userId,ratio,rows,choice,approval,design,reference) {
  if(!choice) {
    if(approval) throw new AppError("INVALID_INPUT",422);
    return {};
  }
  const {offer}=await illustrationChannels(userId,ratio);
  const supplied=offer.references && approval?.useReference && reference?.id ? {id:reference.id,role:reference.role}:null;
  if(approval?.useReference && !supplied) throw new AppError("ILLUSTRATION_PRICE",409);
  const density=approval?.density || choice.density;
  const estimate=artEstimate(rows,{density},offer,supplied?.role);
  if(approval?.terms!==offer.terms || approval?.max!==estimate.max) throw new AppError("ILLUSTRATION_PRICE",409);
  return {illustration:{...choice,density},artOrder:{...choice,density,...estimate,offer,design:[design?.subject,design?.color].filter(Boolean).join(" · ").slice(0,300),supplied,shots:[],assets:{},spent:0}};
}

// A change in terms can only be acknowledged after the prior batch settles.
export function repriceIllustrations(order,offer,approval) {
  // A newly text-only route cannot consume reference studies. Preserve
  // already paid anchors, but remove unsubmitted studies from the new quote.
  const next={...order,offer,...(!offer.references?{noNewReferences:true}:{})};
  const remaining=drawingList(next).filter(item=>!order.assets[item.key]).length;
  const max=order.spent+remaining*Math.max(offer.generate,offer.edit || 0);
  if(approval?.terms!==offer.terms || approval?.max!==max) throw new AppError("ILLUSTRATION_PRICE",409);
  return {...next,max};
}

// Poll existing work first, including jobs committed just before a worker died.
// Pricing and queue admission are never repeated for a persisted job.
export async function advanceDrawings({userId,session,run,fence,order,checkSubmission},
  {db=prisma,channels=illustrationChannels,submit=submitStudioJob}={}) {
  const list=drawingList(order);
  const pending=list.filter(item=>!order.assets[item.key]);
  const anchors=pending.filter(item=>item.key==="cast" || item.key==="place");
  const group=(anchors.length?anchors:pending).slice(0,3);
  const key=item=>"film-art-"+run.id+"-"+item.key+"-"+(order.attempts?.[item.key] || 0);
  const ids=group.map(item=>studioRequestId(userId,key(item)));
  const rows=await db.tryOn.findMany({where:{userId,requestId:{in:ids}},select:{requestId:true,status:true,creditCost:true,resultData:true,originalAssetId:true,errorCode:true,createTime:true}});
  const next={...order,assets:{...order.assets}};
  delete next.failed;
  const submitItems=[];
  let hold=0,errorCode=null,inFlight=0;
  for(const [i,item] of group.entries()) {
    const row=rows.find(r=>r.requestId===ids[i]);
    if(!row) {submitItems.push(item);continue;}
    const asset=row.resultData?.assets?.[0]?.id || row.originalAssetId;
    if(row.status==="succeeded" && asset) {
      next.assets[item.key]=asset;
      next.spent+=row.creditCost;
    } else if(ACTIVE.includes(row.status) && Date.now()-Number(row.createTime)<1800000) {
      inFlight++;
      hold+=row.creditCost;
    } else if(["failed","cancelled"].includes(row.status)) {
      // Only these outcomes release a reservation. A result with unknown
      // status always keeps its request key, including after manual resume.
      (next.failed ||= []).push(item.key);
      errorCode ||= "ILLUSTRATION_FAILED";
    } else {
      errorCode="ILLUSTRATION_PENDING";
    }
  }
  let routing;
  for(const item of submitItems) {
    if(errorCode) break;
    const data=drawingRequest(next,item,session.promptRatio);
    if(next.spent+hold+data.expectedCost>order.max) throw new AppError("ILLUSTRATION_PRICE",409);
    if(run.tokenUsage.pauseAt && run.tokenUsage.credits+next.spent+hold>=run.tokenUsage.pauseAt) break;
    routing ||= await channels(userId,session.promptRatio,db);
    if(routing.offer.terms!==order.offer.terms) {
      if(inFlight) break;
      if(next.spent===order.spent && Object.keys(next.assets).length===Object.keys(order.assets).length) throw new AppError("ILLUSTRATION_PRICE",409);
      errorCode="ILLUSTRATION_PRICE";
      break;
    }
    try {
      await checkSubmission?.();
      const job=await submit(userId,{...data,documentId:session.id,documentVersion:1,origin:"chat"},key(item),db,{
        config:routing.config[data.tool],capabilities:routing.caps[data.tool],animationRunId:run.id,
        illustrationFence:fence,illustrationTerms:routing.offer.terms
      });
      hold+=job.cost;
      inFlight++;
    } catch(error) {
      if(["USER_QUEUE_FULL","QUEUE_FULL","RATE_LIMITED"].includes(error.code)) break;
      throw error;
    }
  }
  if(!inFlight && !errorCode && !rows.length && submitItems.length) {
    next.queuedSince ||= Date.now();
    if(Date.now()-next.queuedSince>1800000) errorCode="ILLUSTRATION_PENDING";
  } else delete next.queuedSince;
  const done=list.filter(item=>next.assets[item.key]).length;
  const progress={done,total:list.length,spent:next.spent};
  return {order:next,progress,complete:done===list.length,errorCode};
}
