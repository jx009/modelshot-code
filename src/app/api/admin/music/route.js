import {validLoop} from "@/lib/video/music-region";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, readBytes, readJson } from "@/lib/http";
import { auditedOperation } from "@/lib/domain/identity/admin-operation";
import { objectStorage } from "@/lib/infra/storage/s3";
import {createHash} from "node:crypto";
import { MUSIC_EXTENSIONS, MUSIC_MAX_BYTES, masterAudio,createTrackRecords, presentTrack, storeTrackFile } from "@/lib/domain/studio/music-library";

const headers = { "Cache-Control": "private, no-store" };
const text = (max, min = 0) => z.string().trim().min(min).max(max);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const reason = text(500, 3);
const cueInfo=z.object({region:z.object({from:z.number().min(0).max(601),to:z.number().positive().max(601)}).strict().nullable().optional(),scene:text(60),bpm:z.number().int().min(30).max(300).nullable(),preview:z.number().min(0).max(600),sync:z.number().min(0).max(600)}).strict();
const rights=z.object({author:text(100,1),source:text(350,1),license:text(120,1),attribution:text(250),commercial:z.literal(true),redistribution:z.literal(true)}).strict();

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  try {
    const preview=new URL(request.url).searchParams.get("preview");
    if (preview) {
      const row=await prisma.musicTrack.findFirst({where:{id:preview,deletedAt:null},include:{asset:true}});
      if (!row || row.asset.deletedAt || !row.asset.contentType.startsWith("audio/")) throw new AppError("MUSIC_TRACK_NOT_FOUND",404);
      const content=await objectStorage().stream(row.asset.objectKey,undefined,request.signal);
      return new Response(content,{headers:{...headers,"Content-Type":row.asset.contentType,"Content-Length":String(row.asset.bytes)}});
    }
    const tracks = await prisma.musicTrack.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], take: 500 });
    return Response.json({ tracks: tracks.map(track => presentTrack(track, { admin: true })), canManage: auth.user.role === "root" }, { headers });
  } catch (error) { return errorResponse(error); }
}

// 上传：请求体为音频原始字节，名称、情绪标签、扩展名与操作原因放在查询参数。
export async function POST(request) {
  const auth = await requireAdmin(request, "root");
  if (auth.response) return auth.response;
  try {
    const params = new URL(request.url).searchParams;
    const input = z.object({ name: text(60, 1), mood: text(20).default(""), extension: z.string(), reason }).strict().parse({ name: params.get("name") ?? "", mood: params.get("mood") ?? "", extension: params.get("extension") ?? "", reason: params.get("reason") ?? "" });
    if (!MUSIC_EXTENSIONS.has(input.extension)) throw new AppError("VIDEO_MEDIA_FORMAT_INVALID", 415);
    const bytes = await readBytes(request, MUSIC_MAX_BYTES);
    if (!bytes.length) throw new AppError("VIDEO_MEDIA_EMPTY", 422);
    const category=params.get("category")==="effect"?"effect":"music";
    const metadata=rights.safeParse(JSON.parse(decodeURIComponent(request.headers.get("X-Audio-Rights") || "null")));
    if (!metadata.success) throw new AppError("MUSIC_RIGHTS_REQUIRED",422);
    const sourceHash=createHash("sha256").update(bytes).digest("hex");
    const existing=await prisma.musicTrack.findFirst({where:{sourceHash,deletedAt:null},select:{id:true}});
    if (existing) return Response.json({duplicate:true,id:existing.id},{headers});
    const {data,info}=await masterAudio(bytes,input.extension);
    if (category==="effect" && info.duration>120) throw new AppError("VIDEO_MEDIA_INVALID",422);
    const file=await storeTrackFile(auth.user.id,data,"mp3",info.contentType,objectStorage());
    const result=await auditedOperation(auth.user.id,request.headers.get("idempotency-key"),"CREATE_MUSIC_TRACK",{...input,category,sourceHash,rights:metadata.data},async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('music-import',0))::text`;
      const duplicate=await tx.musicTrack.findFirst({where:{sourceHash,deletedAt:null},select:{id:true}});
      if (duplicate) return {response:{duplicate:true,id:duplicate.id},audit:{trackId:duplicate.id,duplicate:true}};
      const track=await createTrackRecords(tx,auth.user.id,{file,name:input.name,mood:input.mood,bytes:data,info,category,sourceHash,rights:metadata.data});
      return {response:presentTrack(track,{admin:true}),audit:{trackId:track.id,name:track.name,duration:track.duration,category,sourceHash}};
    },prisma,"root").catch(async error=>{
      const saved=await prisma.asset.findUnique({where:{id:file.id},select:{id:true}}).catch(()=>undefined);
      if (saved===null) await objectStorage().delete(file.objectKey).catch(()=>{});
      throw error;
    });
    if (result.duplicate || result.replayed) await objectStorage().delete(file.objectKey).catch(()=>{});
    return Response.json(result, { status: 201, headers });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request) {
  const auth = await requireAdmin(request, "root");
  if (auth.response) return auth.response;
  try {
    const input = await readJson(request, z.object({ id, cues:cueInfo.optional(),rights:rights.optional(),name: text(60, 1).optional(), mood: text(20).optional(), isActive: z.boolean().optional(), sortOrder: z.number().int().min(0).max(100000).optional(), reason }).strict());
    const result = await auditedOperation(auth.user.id, request.headers.get("idempotency-key"), "UPDATE_MUSIC_TRACK", input, async tx => {
      const existing = await tx.musicTrack.findFirst({ where: { id: input.id, deletedAt: null } });
      if (!existing) throw new AppError("MUSIC_TRACK_NOT_FOUND", 404);
      if (input.isActive && !rights.safeParse(input.rights || existing.rights).success) throw new AppError("MUSIC_RIGHTS_REQUIRED",422);
      if (input.cues && (input.cues.preview>=existing.duration || input.cues.sync>=existing.duration || !validLoop(input.cues.region,existing.duration) || input.cues.region && existing.category==="effect")) throw new AppError("INVALID_INPUT",422);
      const track = await tx.musicTrack.update({ where: { id: input.id }, data: { ...(input.cues?{analysis:{...existing.analysis,...input.cues}}:{}),rights:input.rights,name: input.name, mood: input.mood, isActive: input.isActive, sortOrder: input.sortOrder } });
      return { response: presentTrack(track, { admin: true }), audit: { trackId: track.id, fields: Object.keys(input).filter(key => !["id", "reason"].includes(key)) } };
    }, prisma, "root");
    return Response.json(result, { headers });
  } catch (error) { return errorResponse(error); }
}

// 下架并软删除。已导出的成片不受影响；引用该曲目的工程再次导出时会提示更换配乐。
export async function DELETE(request) {
  const auth = await requireAdmin(request, "root");
  if (auth.response) return auth.response;
  try {
    const input = await readJson(request, z.object({ id, reason }).strict());
    const result = await auditedOperation(auth.user.id, request.headers.get("idempotency-key"), "DELETE_MUSIC_TRACK", input, async tx => {
      const existing = await tx.musicTrack.findFirst({ where: { id: input.id, deletedAt: null } });
      if (!existing) throw new AppError("MUSIC_TRACK_NOT_FOUND", 404);
      await tx.musicTrack.update({ where: { id: input.id }, data: { deletedAt: new Date(), isActive: false } });
      return { response: { ok: true }, audit: { trackId: existing.id, name: existing.name } };
    }, prisma, "root");
    return Response.json(result, { headers });
  } catch (error) { return errorResponse(error); }
}
