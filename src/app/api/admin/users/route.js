import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { requireAdmin } from "../../../../lib/admin-auth";
import { videoLimits } from "../../../../lib/domain/studio/animation-capacity.js";





/**
 * 用户管理
 * GET   /api/admin/users?page=&q=&role=&status=&sort=  → 搜索/筛选/排序/分页 + 用量统计
 * PATCH /api/admin/users { id, role?, creditsDelta?, status?, plan? }  → 全部写审计；角色/封禁有 ROOT 边界
 */
export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = 20;
    const q = searchParams.get("q")?.trim();
    const role = searchParams.get("role")?.trim();
    const status = searchParams.get("status")?.trim();
    const sort = searchParams.get("sort") || "newest";

    const where = {
      ...(q && { OR: [{ name: { contains: q } }, { email: { contains: q } }] }),
      ...(role && { role }),
      ...(status && { status }),
    };

    const orderBy = sort === "credits" ? { credits: "desc" }
      : sort === "tryons" ? { tryons: { _count: "desc" } }
      : [{ createdAt: "desc" }, { id: "desc" }];

    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

    // 先查用户，再按 userId 聚合月用量（Prisma 嵌套 select 不支持 _sum 聚合）
    const pageData = prisma.user.findMany({
      where,
      select: {
        id: true, name: true, email: true, image: true, createdAt: true,
        credits: true, role: true, status: true, plan: true,
        passwordHash: true,
        _count: { select: { tryons: true } },
      },
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
    }).then(async users => {
      const usageRows = users.length ? await prisma.creditTransaction.groupBy({
        by: ["userId"],
        where: {
          type: "consume", channel: "subscription",
          createdAt: { gte: monthStart },
          userId: { in: users.map(u => u.id) },
        },
        _sum: { amount: true },
      }) : [];
      return { users, usageRows };
    });
    const [{ users, usageRows }, total] = await Promise.all([
      pageData,
      prisma.user.count({ where }),
    ]);
    const usageMap = Object.fromEntries(usageRows.map(r => [r.userId, Math.abs(r._sum.amount || 0)]));
    const {config, overrides} = await videoLimits(prisma, users.map(user => user.id));

    return NextResponse.json({
      actor: { id: auth.user.id, role: auth.user.role },
      videoConcurrencyDefault: config.perUser,
      users: users.map(u => ({
        ...u,
        videoConcurrency: overrides.get(u.id) ?? null,
        passwordHash: undefined, // 永不回传 hash；只回是否设置过
        hasPassword: Boolean(u.passwordHash),
        tryonCount: u._count.tryons,
        _count: undefined,
        monthUsage: usageMap[u.id] || 0,
      })),
      total,
      page,
      limit,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[ADMIN_USERS_GET]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}

export async function PATCH(req) {
  const auth = await requireAdmin(req);
  if (auth.response) return auth.response;
  try {
    const { administerUser, adminUserSchema } = await import("../../../../lib/domain/identity/administration.js");
    const { readJson } = await import("../../../../lib/http.js");
    const input = await readJson(req, adminUserSchema);
    return NextResponse.json(await administerUser(auth.user.id, input, req.headers.get("idempotency-key")));
  } catch (error) {
    const { errorResponse } = await import("../../../../lib/http.js");
    return errorResponse(error);
  }
}
