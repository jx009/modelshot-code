import NextAuth from "next-auth";
import { buildAuthOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveGoogleInvite } from "@/lib/domain/identity/google-invite";

// 透传参数（App Router 签名为 (req, context)）；每次请求重建 options 以支持 DB 动态凭据
async function handler(request, context) {
  const [action, provider] = (await context.params).nextauth || [];
  const startGoogle = provider === "google" && action === "signin" && request.method === "POST";
  const googleState = provider === "google" && action === "callback" ? request.nextUrl.searchParams.get("state") : null;
  const refCode = startGoogle ? (await request.clone().formData().catch(() => null))?.get("refCode") : null;
  const options = await buildAuthOptions({ providers: true, googleState });
  const response = await NextAuth(options)(request, context);
  if (refCode) await saveGoogleInvite(prisma, response, refCode);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  return response;
}

export { handler as GET, handler as POST };
