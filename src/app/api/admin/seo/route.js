import { z } from "zod";
import sharp from "sharp";
import { requireAdmin } from "@/lib/admin-auth";
import { AppError, errorResponse, readJson } from "@/lib/http";
import { auditedOperation } from "@/lib/domain/identity/admin-operation";
import { prisma } from "@/lib/prisma";
import { guideSchema, saveGuide } from "@/lib/server/seo-guides";
import { filmId, filmFields, moderateFilm } from "@/lib/server/published-films";
import { searchReport } from "@/lib/server/search-report";
import { renderedGallery } from "@/lib/server/public-gallery";

const headers={"Cache-Control":"private, no-store"};
const reason=z.string().trim().min(3).max(500);
const schema=z.union([
  z.object({action:z.literal("guide"),reason,guide:guideSchema}).strict(),
  z.object({action:z.enum(["publish","reject","remove"]),reason,id:filmId,updatedAt:z.string().datetime(),
    poster:z.string().max(650000).regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/).optional()}).strict(),
]);
export async function GET(request) {
  const auth=await requireAdmin(request);
  if(auth.response) return auth.response;
  try {
    const q=new URL(request.url).searchParams;
    const page=Math.min(10000,Math.max(1,parseInt(q.get("page"),10)||1)), size=20;
    if(q.get("tab")==="guides") {
      const rows=await prisma.seoGuide.findMany({orderBy:[{updatedAt:"desc"},{id:"desc"}],skip:(page-1)*size,take:size+1});
      const {items}=await renderedGallery();
      return Response.json({now:Date.now(),rows:rows.slice(0,size),more:rows.length>size,covers:items.map(({id,title})=>({id,title}))},{headers});
    }
    if(q.get("tab")==="films") {
      const status=q.get("status")==="published"?"published":"pending";
      const rows=await prisma.publishedFilm.findMany({where:{status},orderBy:[{updatedAt:"desc"},{id:"desc"}],skip:(page-1)*size,take:size+1,
        select:{...filmFields,updatedAt:true,transcript:true,status:true,consentAt:true,video:{select:{expiresAt:true}}}});
      return Response.json({now:Date.now(),rows:rows.slice(0,size),more:rows.length>size},{headers});
    }
    return Response.json(await searchReport(),{headers});
  } catch (error) {return errorResponse(error);}
}
async function thumbnail(data) {
  if(!data) throw new AppError("INVALID_POSTER");
  try {
    const image=sharp(Buffer.from(data.split(",")[1],"base64"),{limitInputPixels:2500000});
    const {format,width,height}=await image.metadata();
    if(format!=="jpeg" || width<120 || height<90) throw new Error();
    return await image.resize({width:960,height:960,fit:"inside",withoutEnlargement:true}).jpeg({quality:84}).toBuffer();
  } catch {throw new AppError("INVALID_POSTER");}
}
export async function PATCH(request) {
  const auth=await requireAdmin(request);
  if(auth.response) return auth.response;
  try {
    const input=await readJson(request,schema,700000);
    if (input.action==="guide" && input.guide.cover) {
      const {items}=await renderedGallery();
      if(!items.some(item=>item.id===input.guide.cover)) throw new AppError("INVALID_COVER");
    }
    const poster=input.action==="publish"?await thumbnail(input.poster):null;
    const result=await auditedOperation(auth.user.id,request.headers.get("idempotency-key"),"SEO_"+input.action.toUpperCase(),input,
      tx=>input.action==="guide"?saveGuide(tx,input.guide):moderateFilm(tx,input,poster));
    return Response.json(result,{headers});
  } catch (error) {return errorResponse(error);}
}
