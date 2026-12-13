import {z} from "zod";
import {stat} from "node:fs/promises";
import {join} from "node:path";
import {prisma} from "@/lib/prisma";
import {requireAdmin} from "@/lib/admin-auth";
import {AppError,readJson,errorResponse} from "@/lib/http";
import {auditedOperation} from "@/lib/domain/identity/admin-operation";
import {Prisma} from "@prisma/client";
import {makeFilmPosters,posterResponse,readPoster} from "@/lib/domain/studio/film-posters";
import {rateLimit} from "@/lib/domain/identity/rate-limit";
import {filmCatalog,publicFilmCatalog,defaultListing} from "@/lib/domain/studio/film-catalog";
import {checkScene, checkSvg} from "@/lib/domain/studio/animation-checks";
import {compileFilm} from "@/lib/video/film-art";
import {filmImage,filmTemplates} from "@/lib/video/film-templates";

const schema=z.object({id:z.string().min(1).max(40),version:z.number().int().positive(),published:z.boolean(),approved:z.boolean(),
  starter:z.boolean(),wall:z.boolean(),featured:z.boolean(),position:z.number().int().min(1).max(5000),updatedAt:z.string().datetime().nullable(),
  reason:z.string().trim().min(3).max(500),source:z.string().trim().max(500),author:z.string().trim().max(120),license:z.string().trim().max(200),attribution:z.string().trim().max(500)}).strict();
export async function GET(request) {
  try {
    const auth=await requireAdmin(request);
    if (auth.response) return auth.response;
    const query=new URL(request.url).searchParams;
    if (query.has("poster")) return await posterResponse(query,prisma,true);
    const settings=await prisma.filmListing.findMany();
    const visible=await publicFilmCatalog(prisma,settings);
    const builtin=visible.filter(row=>row.builtin).map(row=>row.id);
    return Response.json({items:await filmCatalog(prisma,true,settings),builtin,canManage:auth.user.role==="root"},{headers:{"Cache-Control":"private,no-store"}});
  } catch(error){return errorResponse(error);}
}
export async function PATCH(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const input=await readJson(request,schema,8192);
    const item=filmTemplates.find(t=>t.id===input.id && t.version===input.version);
    if (!item) throw new AppError("ANIMATION_INVALID_FILE",422);
    if ((input.approved || input.published) && !(input.approved && input.author && input.source && input.license)) {
      throw new AppError("FILM_LICENSE_REQUIRED",422);
    }
    // A broken image must block publication, never withdrawal. Inspect the
    // current pair before taking any lock. Check the submitted revision inside
    // auditedOperation so that a lost response can still be replayed.
    if (input.published) {
      const listing=await prisma.filmListing.findUnique({where:{id:item.id},select:{posters:true,version:true}});
      if (!listing || listing.version!==item.version) throw new AppError("FILM_POSTERS_REQUIRED",422);
      try {
        for (const locale of ["zh","en"]) await readPoster(item,locale,listing.posters?.[locale]);
      } catch {throw new AppError("FILM_POSTERS_REQUIRED",422);}
      try {
        for (const zh of [true,false]) {
          const built=compileFilm(item,zh);
          if (built.svg) checkSvg(built.svg);
          else built.parts.forEach((shot,i)=>checkScene(shot,built.scenes[i].duration));
        }
        const paths=new Set([filmImage(item.id,"art"),filmImage(item.id,"art",true),filmImage(item.id,"icon")]);
        for (const path of paths) if (path && !(await stat(join(process.cwd(),"public",path))).size) throw new Error();
      } catch {throw new AppError("ANIMATION_INVALID_FILE",422);}
    }
    const result=await auditedOperation(auth.user.id,request.headers.get("Idempotency-Key"),"FILM_LISTING",input,async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('film-listing',0))::text`;
      const prior=await tx.filmListing.findUnique({where:{id:input.id}});
      const revision=prior?.version===input.version ? prior.updatedAt.toISOString() : null;
      if (prior?.version>input.version || revision!==input.updatedAt) throw new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
      const {id,updatedAt,reason,...fields}=input;
      if (input.published && (!prior?.posters?.zh || !prior?.posters?.en || prior.version!==input.version)) throw new AppError("FILM_POSTERS_REQUIRED",422);
      await tx.filmListing.upsert({where:{id},create:{id,...fields},update:{...fields,...(prior?.version!==input.version?{posters:Prisma.DbNull}:{})}});
      return {audit:{id,previous:updatedAt,action:reason,...fields}};
    },prisma,"root");
    return Response.json(result);
  } catch(error) {return errorResponse(error);}
}

const capture=z.object({id:schema.shape.id,version:schema.shape.version,updatedAt:z.string().datetime().nullable(),time:z.number().min(0).max(120),reason:schema.shape.reason}).strict();
export async function POST(request) {
  try {
    const auth=await requireAdmin(request,"root");
    if (auth.response) return auth.response;
    const input=await readJson(request,capture,4096),key=request.headers.get("Idempotency-Key");
    const item=filmTemplates.find(t=>t.id===input.id && t.version===input.version);
    if (!item || !/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("INVALID_INPUT",422);
    const where={id:item.id,version:item.version,updatedAt:input.updatedAt?new Date(input.updatedAt):undefined,published:false};
    const changed=()=>new AppError("PROVIDER_CONFIGURATION_CHANGED",409);
    const prior=await prisma.filmListing.findUnique({where:{id:item.id},select:{version:true,published:true,updatedAt:true}});
    const same=prior?.version===item.version;
    if (same && (prior.published || prior.updatedAt.toISOString()!==input.updatedAt) || !same && input.updatedAt!==null || prior?.version>item.version) throw changed();
    await rateLimit("film-poster",auth.user.id,40,3600);
    // Long-running renderer I/O is never inside the admin audit transaction.
    const posters=await makeFilmPosters(item,input.time,request.signal);
    const result=await auditedOperation(auth.user.id,key,"FILM_POSTERS",input,async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('film-listing',0))::text`;
      if (same) {
        const saved=await tx.filmListing.updateMany({where,data:{posters,approved:false}});
        if (!saved.count) throw changed();
      } else {
        const listing=defaultListing(item,filmTemplates.indexOf(item));
        delete listing.updatedAt;
        listing.posters=posters;
        const saved=prior?await tx.filmListing.updateMany({where:{id:item.id,version:prior.version,updatedAt:prior.updatedAt},data:listing}):
          await tx.filmListing.createMany({data:[listing],skipDuplicates:true});
        if (!saved.count) throw changed();
      }
      return {audit:{id:item.id,version:item.version,posters}};
    },prisma,"root");
    return Response.json(result);
  } catch(error) {return errorResponse(error);}
}
