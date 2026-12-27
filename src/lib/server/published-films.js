import { cache } from "react";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/http";
import { publicAccess } from "./search-catalog";
import { videoTools } from "@/lib/seo/video-tools";

export const filmId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const locale = z.enum(["zh","en"]);
export const filmInput = z.discriminatedUnion("action",[
  z.object({action:z.literal("submit"),runId:filmId,exportId:filmId,consent:z.literal(true),locale,
    title:z.string().trim().min(2).max(90),summary:z.string().trim().min(8).max(500),
    transcript:z.string().trim().max(7000).optional(),
    tool:z.string().refine(value=>videoTools.some(tool=>tool.slug===value && tool.kind==="html")),
  }).strict(),
  z.object({action:z.literal("withdraw"),runId:filmId,id:filmId,updatedAt:z.string().datetime()}).strict(),
]);
export const filmFields = {id:true,locale:true,title:true,summary:true,tool:true,publishedAt:true};
const ownerFields = {id:true,status:true,locale:true,updatedAt:true};
const available = {status:"succeeded",stage:"export",saved:true,resultBytes:{gt:0},run:{status:"completed",session:{kind:"html"}}};
const ready = { status:"published", publishedAt:{not:null}, owner:{status:"active"}, video:available };
const fresh = () => ({gt:new Date(Date.now()+60_000)});
const unavailable = () => new AppError("PUBLICATION_UNAVAILABLE",409);

export function filmMedia(id,part="film.mp4") {
  return "/api/public-films/"+id+"/"+part;
}
export async function publicationStatus(ownerId,runId,db=prisma) {
  const row = await db.publishedFilm.findFirst({where:{runId,ownerId},select:{...ownerFields,video:{select:{expiresAt:true,saved:true}}}});
  const current = row && {
    id:row.id,status:row.status,locale:row.locale,updatedAt:row.updatedAt,
    expired:row.status==="pending" && (!row.video.saved || !row.video.expiresAt || row.video.expiresAt.getTime()<=Date.now()+60_000),
  };
  if (current?.status==="published" || current?.status==="pending") return {current,exportId:null};
  const job = await db.videoOperation.findFirst({
    where:{...available,runId,run:{...available.run,userId:ownerId},expiresAt:fresh()},
    select:{id:true},orderBy:{expiresAt:"desc"},
  });
  return {current,exportId:job?.id || null};
}
export async function changePublication(ownerId,input,db=prisma) {
  if (input.action==="withdraw") {
    const result=await db.publishedFilm.updateMany({
      where:{id:input.id,ownerId,runId:input.runId,updatedAt:new Date(input.updatedAt),status:{in:["pending","published"]}},
      data:{status:"withdrawn",poster:null,publishedAt:null,transcript:null},
    });
    if (!result.count) throw unavailable();
    return {ok:true};
  }
  if (!(await publicAccess()).animation || !input.consent) throw unavailable();
  const {runId,exportId,locale,title,summary,transcript,tool}=input;
  const job=await db.videoOperation.findFirst({where:{
    ...available,id:exportId,runId,run:{...available.run,userId:ownerId},expiresAt:fresh(),
  },select:{id:true}});
  if (!job) throw unavailable();
  const data={ownerId,runId,exportId,locale,title,summary,transcript:transcript||null,tool,
    status:"pending",consentAt:new Date(),poster:null,publishedAt:null};
  const old=await db.publishedFilm.findUnique({where:{runId},select:ownerFields});
  if (old) {
    const result=await db.publishedFilm.updateMany({where:{id:old.id,ownerId,updatedAt:old.updatedAt,
      status:{in:["rejected","withdrawn"]}},data});
    if (!result.count) throw unavailable();
  } else {
    const result=await db.publishedFilm.createMany({data:[data],skipDuplicates:true});
    if (!result.count) throw unavailable();
  }
  return {ok:true};
}

export async function moderateFilm(tx,input,poster) {
  const publish=input.action==="publish";
  if (publish && !poster) throw unavailable();
  const where={id:input.id,updatedAt:new Date(input.updatedAt),status:input.action==="remove"?"published":"pending"};
  if (publish) {
    where.video={...available,expiresAt:fresh()};
    where.owner={status:"active"};
  }
  const status=publish?"published":"rejected";
  const result=await tx.publishedFilm.updateMany({where,data:{status,publishedAt:publish?new Date():null,poster:publish?poster:null}});
  if (!result.count) throw unavailable();
  return {audit:{film:input.id,status}};
}

export async function publicFilms(locale,{take=48,skip=0}={},db=prisma) {
  if (!(await publicAccess()).animation) return [];
  return db.publishedFilm.findMany({where:{...ready,...(locale?{locale}:{})},select:filmFields,
    orderBy:[{publishedAt:"desc"},{id:"desc"}],skip,take});
}
export const publicFilm = cache(async (locale,id) => {
  if (!filmId.safeParse(id).success || !(await publicAccess()).animation) return null;
  return prisma.publishedFilm.findFirst({where:{...ready,id,locale},select:{...filmFields,transcript:true}});
});

export async function publishedMedia(id,thumbnail,review=false,db=prisma) {
  if (!filmId.safeParse(id).success) return null;
  if (!review && !(await publicAccess()).animation) return null;
  const where=review ? {id,status:"pending",video:{...available,expiresAt:{gt:new Date()}}} : {...ready,id};
  return db.publishedFilm.findFirst({where,select:thumbnail ? {poster:true} : {
    exportId:true,ownerId:true,runId:true,video:{select:{runId:true,attempt:true,resultBytes:true,run:{select:{userId:true}}}},
  }});
}
