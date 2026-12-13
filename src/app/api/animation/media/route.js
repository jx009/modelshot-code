import {audioMetadata} from "@/lib/video/audio-profile";
import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { capabilities } from "@/lib/domain/studio/providers";
import { submitStudioJob } from "@/lib/domain/studio/jobs";
import { imageCreditCost } from "@/lib/studio/image-pricing";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const input = z.object({ sessionId: id, runId: id, tool: z.enum(["tts", "generate"]), provider:id.optional(),voiceRevision:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  expectedCost: z.number().int().nonnegative(), prompt: z.string().trim().min(1).max(1500), voice: z.string().max(64).optional() }).strict();

export async function GET(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation" });
    const after=request && new URL(request.url).searchParams.get("after");
    if (after && !id.safeParse(after).success) throw new AppError("INVALID_INPUT",422);
    const cursor=after?await prisma.asset.findFirst({where:{userId:user.id,id:after},select:{createdAt:true}}):null;
    if (after && !cursor) throw new AppError("INVALID_SOURCE",422);
    const { tools, voiceModels } = after?{tools:[],voiceModels:[]}:await capabilities(undefined,undefined,undefined,{userId:user.id});
    const image = tools.find(tool => tool.id === "generate" && tool.available);
    const assets = await prisma.asset.findMany({ where: { userId: user.id, status: "active", deletedAt: null,
      ...(cursor?{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:after}}]}:{}),
      contentType: { in: ["image/jpeg", "image/webp", "image/png", "audio/mpeg"] } },
      select:{id:true,contentType:true,kind:true,width:true,height:true,audioProfile:true,_count:{select:{references:true}},libraryItems:{where:{userId:user.id,deletedAt:null},select:{name:true},take:1}},
      orderBy:[{createdAt:"desc"},{id:"desc"}],take:49 });
    const page=assets.slice(0,48).map(({libraryItems,_count,audioProfile,...asset})=>({
      ...asset,...(asset.contentType==="audio/mpeg"?audioMetadata(audioProfile):{}),references:_count?.references,
      ...(libraryItems[0]?.name?{name:libraryItems[0].name}:{}),
    }));
    return Response.json({assets:page,after:assets.length>48?page.at(-1).id:null,voices: tools.some(tool => tool.id === "tts" && tool.enabled) ? voiceModels : [],
      imageCost: image ? imageCreditCost(image, "1024x1024") : null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request) {
  try {
    const user = await requireUser();
    assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs: true });
    await rateLimit("animation-media", user.id, 60, 3600);
    const { sessionId, runId, tool, provider,voiceRevision,expectedCost,prompt,voice } = await readJson(request, input, 12000);
    if (tool === "tts" && (!provider || !voice || !voiceRevision || prompt.length > 400)) throw new AppError("INVALID_INPUT", 422);
    const job = await submitStudioJob(user.id, { documentId: sessionId, documentVersion: 1, tool, expectedCost,
      ...(tool === "tts" ? { provider } : {}), params: { prompt, ...(tool === "tts" ? { voice } : {}) } },
      request.headers.get("Idempotency-Key"), prisma,{animationRunId:runId,...(tool==="tts"?{voiceRevision}:{})});
    return Response.json(job, { status: 202 });
  } catch (error) { return errorResponse(error); }
}
