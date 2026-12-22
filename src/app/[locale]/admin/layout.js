import { getServerSession } from "next-auth/next";
import { buildAuthOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import "./admin.css";
import "./settings.css";
import "./overview.css";
import AdminNav, { AdminMobileNav } from "@/components/admin/AdminNav";
import BrandLogo from "@/components/BrandLogo";
import { ROLE_LEVEL } from "@/lib/admin-auth";
import AdminModules, { AdminModuleContent } from "@/components/admin/AdminModules";

export const metadata = { title: "管理后台 - 来塔绘梦", robots: { index: false, follow: false } };

/**
 * Admin 布局 — 服务端鉴权守卫（层级校验：admin 及以上可进，agent/user 一律踢回首页）
 */
export default async function AdminLayout({ children }) {
  await connection();
  const session = await getServerSession(await buildAuthOptions());
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, status: true },
  });
  if (user?.status === "banned") redirect("/");
  if ((ROLE_LEVEL[user?.role] ?? 0) < ROLE_LEVEL.admin) redirect("/");

  return (
    <AdminModules>
      <div data-admin-shell>
        <aside data-admin-sidebar>
          <Link href="/" className="ac-brand" aria-label="来塔绘梦"><BrandLogo /></Link>
          <AdminNav />
          <Link href="/" className="ac-back"><ArrowLeft size={16} />返回创作</Link>
        </aside>
        <AdminMobileNav />
        <main data-admin-content>
          <div className="ac-workspace">
            <AdminModuleContent>{children}</AdminModuleContent>
          </div>
        </main>
      </div>
    </AdminModules>
  );
}
