"use client";

import { usePathname } from "@/i18n/navigation";
import NavigationLink from "@/components/ui/NavigationLink";
import { useNavigationPath } from "@/components/ui/NavigationFeedback";
import { useAdminModules } from "./AdminModules";

const LINKS = [
  { href: "/admin", label: "数据看板" },
  { href: "/admin/operations", label: "运行与账务" },
  { href: "/admin/providers", label: "模型配置" },
  { href: "/admin/resolution-pricing", label: "分辨率积分" },
  { href: "/admin/studio-tools", label: "工具配置" },
  { href: "/admin/voice-library", label: "视频旁白与音色" },
  { href: "/admin/music", label: "曲库管理" },
  { href: "/admin/storage", label: "云存储与图片加速" },
  { href: "/admin/users", label: "用户管理" },
  { href: "/admin/film-templates", label: "旧版视频案例" },
  { href: "/admin/video-records", label: "视频生成记录" },
  { href: "/admin/tryons", label: "生成审计" },
  { href: "/admin/inspiration", label: "灵感管理" },
  { href: "/admin/orders", label: "订单管理" },
  { href: "/admin/billing", label: "充值与支付" },
  { href: "/admin/cost", label: "成本利润" },
  { href: "/admin/commissions", label: "邀请与佣金" },
  { href: "/admin/settings", label: "系统设置" },
  { href: "/admin/announcements", label: "公告管理" },
  { href: "/admin/models", label: "模特预设" },
  { href: "/admin/presets", label: "场景预设" },
  { href: "/admin/prompts", label: "Prompt 模板" },
];

export default function AdminNav({ mobile = false }) {
  const modules = useAdminModules();
  const routePathname = usePathname();
  const pathname = useNavigationPath("admin", modules?.path ?? routePathname);

  if (mobile) {
    return (
      <nav className="flex gap-2 md:hidden mb-5 overflow-x-auto pb-1">
        {LINKS.map(l => {
          const active = pathname === l.href;
          return (
            <NavigationLink
              key={l.href}
              href={l.href}
              prefetch={active || modules?.supports(l.href) ? false : "intent"}
              onClick={modules?.navigate}
              aria-current={active ? "page" : undefined}
              className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                active
                  ? "bg-primary/15 border-primary/40 text-primary"
                  : "bg-bg-card border-divider text-secondary-text hover:text-primary-text"
              }`}
            >
              {l.label}
            </NavigationLink>
          );
        })}
      </nav>
    );
  }

  return (
    <nav className="relative z-10 py-3" aria-label="Admin navigation">
      {LINKS.map(l => {
        const active = pathname === l.href;
        return (
          <NavigationLink
            key={l.href}
            href={l.href}
            prefetch={active || modules?.supports(l.href) ? false : "intent"}
            onClick={modules?.navigate}
            aria-current={active ? "page" : undefined}
            className={`relative z-10 block w-full cursor-pointer select-none px-5 py-2.5 text-xs font-bold transition-colors ${
              active
                ? "text-primary bg-primary/10 border-r-2 border-primary"
                : "text-secondary-text hover:text-primary-text hover:bg-bg-page/50"
            }`}
          >
            {l.label}
          </NavigationLink>
        );
      })}
    </nav>
  );
}
