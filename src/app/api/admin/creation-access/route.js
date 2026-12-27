import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { readJson, errorResponse } from "@/lib/http";
import { creationAccessSchema, getCreationAccessConfig } from "@/lib/creation/access";
import { setSiteConfig, invalidateSiteConfig } from "@/lib/site-config";
import { auditedOperation } from "@/lib/domain/identity/admin-operation";
import { prisma } from "@/lib/prisma";

export async function GET(request) {
  const auth = await requireAdmin(request); if (auth.response) return auth.response;
  try { return Response.json({ config: await getCreationAccessConfig(), canManage: auth.user.role === "root" }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return errorResponse(error); }
}

export async function PATCH(request) {
  const auth = await requireAdmin(request, "root"); if (auth.response) return auth.response;
  try {
    const input = await readJson(request, z.object({ config: creationAccessSchema, reason: z.string().trim().min(3).max(500) }).strict());
    const result = await auditedOperation(auth.user.id, request.headers.get("idempotency-key"), "UPDATE_CREATION_ACCESS", input, async tx => {
      const before = await getCreationAccessConfig(tx);
      // A settings tab opened before this switch existed must not unset it.
      const after = { ...before, ...input.config };
      await setSiteConfig("creation_access", JSON.stringify(after), tx);
      return { audit: { before, after } };
    }, prisma, "root");
    invalidateSiteConfig();
    // Invalidate only the public landing pages and the static URL list.
    for (const path of ["/zh","/en","/zh/video","/en/video","/sitemap.xml"]) revalidatePath(path);
    return Response.json(result);
  } catch (error) { return errorResponse(error); }
}
