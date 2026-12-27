import { cache } from "react";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/http";
import { guideDefaults, builtinGuides, guideTools } from "@/lib/seo/guides";
import { publicAccess } from "./search-catalog";

const reserved = new Set(builtinGuides.map(item=>item.slug));
export const guideSchema=z.object({
  id:z.string().min(1).max(80).optional(),updatedAt:z.string().datetime().optional(),
  locale:z.enum(["zh","en"]),slug:z.string().max(70).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).refine(slug=>!reserved.has(slug)),
  title:z.string().trim().min(3).max(90),summary:z.string().trim().min(10).max(240),
  body:z.string().trim().min(50).max(24000),tool:z.string().refine(path=>guideTools.some(item=>item.value===path)),
  cover:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).nullable(),publishAt:z.string().datetime().nullable(),
}).strict().refine(data=>Boolean(data.id)===Boolean(data.updatedAt));

export async function saveGuide(tx,guide) {
  const {id,updatedAt,publishAt,...rest}=guide;
  const data={...rest,publishAt:publishAt?new Date(publishAt):null};
  try {
    if (id) {
      const result=await tx.seoGuide.updateMany({where:{id,updatedAt:new Date(updatedAt),slug:data.slug,locale:data.locale},data});
      if (!result.count) throw new AppError("GUIDE_CHANGED",409);
    } else await tx.seoGuide.create({data});
  } catch (err) {
    if (err.code==="P2002") throw new AppError("GUIDE_DUPLICATE",409);
    throw err;
  }
  return {audit:{slug:data.slug,locale:data.locale,publishAt}};
}

function publishedWhere(locale,animation) {
  return {locale,publishAt:{lte:new Date()},...(!animation?{tool:{startsWith:"/features/"}}:{})};
}
export async function listedGuides(locale,{skip=0,take=2004}={},db=prisma) {
  const {animation}=await publicAccess();
  const defaults=guideDefaults(locale,animation);
  const pinned=defaults.slice(skip,skip+take);
  if (pinned.length===take) return pinned;
  const rows=await db.seoGuide.findMany({
    where:publishedWhere(locale,animation),orderBy:[{publishAt:"desc"},{id:"desc"}],
    skip:Math.max(0,skip-defaults.length),take:take-pinned.length,
    select:{locale:true,slug:true,title:true,summary:true,cover:true,publishAt:true,updatedAt:true},
  });
  return [...pinned,...rows];
}
export const guideBySlug=cache(async (locale,slug)=>{
  const {animation}=await publicAccess();
  return guideDefaults(locale,animation).find(item=>item.slug===slug) ||
    prisma.seoGuide.findFirst({where:{...publishedWhere(locale,animation),slug}});
});
