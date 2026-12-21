"use client";

import { usePathname } from "@/i18n/navigation";
import NavigationLink from "@/components/ui/NavigationLink";
import { useNavigationPath } from "@/components/ui/NavigationFeedback";
import { useAdminModules } from "./AdminModules";

import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import {
  Activity, ArrowLeft, AudioLines, BadgeDollarSign, Boxes, ChartNoAxesCombined, ChevronDown,
  Clapperboard, Cloud, ContactRound, CreditCard, FileText, Images, LayoutDashboard,
  Megaphone, Menu, Music2, ReceiptText, ScanSearch, Search, Settings2, SlidersHorizontal,
  Sparkles, UserRoundPlus, UsersRound, Video, X,
} from "lucide-react";

const GROUPS = [
  ["概览", [
    ["/admin", "数据看板", LayoutDashboard],
    ["/admin/operations", "运行与账务", Activity],
    ["/admin/users", "用户管理", UsersRound],
    ["/admin/video-records", "视频生成记录", Clapperboard],
    ["/admin/tryons", "生成审计", ScanSearch],
  ]],
  ["交易与增长", [
    ["/admin/orders", "订单管理", ReceiptText],
    ["/admin/commissions", "邀请与佣金", UserRoundPlus],
    ["/admin/cost", "成本利润", ChartNoAxesCombined],
    ["/admin/billing", "充值与支付", CreditCard],
    ["/admin/resolution-pricing", "分辨率积分", BadgeDollarSign],
  ]],
  ["模型与工具", [
    ["/admin/providers", "模型配置", Boxes],
    ["/admin/studio-tools", "工具配置", SlidersHorizontal],
    ["/admin/voice-library", "视频旁白与音色", AudioLines],
    ["/admin/music", "曲库管理", Music2],
    ["/admin/prompts", "Prompt 模板", FileText],
  ]],
  ["内容管理", [
    ["/admin/inspiration", "灵感管理", Sparkles],
    ["/admin/models", "模特预设", ContactRound],
    ["/admin/presets", "场景预设", Images],
    ["/admin/film-templates", "旧版视频案例", Video],
    ["/admin/announcements", "公告管理", Megaphone],
  ]],
  ["系统", [
    ["/admin/storage", "云存储与图片加速", Cloud],
    ["/admin/settings", "系统设置", Settings2],
  ]],
];

function useAdminPath() {
  const modules = useAdminModules();
  const route = usePathname();
  return useNavigationPath("admin", modules?.path ?? route);
}

export default function AdminNav({ mobile = false, onSelect }) {
  const modules = useAdminModules();
  const pathname = useAdminPath();
  const [query, setQuery] = useState("");
  const list = useRef(null);
  const input = useRef(null);
  const term = query.trim().toLowerCase();
  const groups = GROUPS.map(([group, links]) => [
    group, links.filter(([href, label]) => (group + label + href.slice(6)).toLowerCase().includes(term)),
  ]).filter(([, links]) => links.length);

  useEffect(() => {
    if (term && list.current) list.current.scrollTop = 0;
    else list.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest" });
  }, [pathname, term]);

  function select(event) {
    modules?.navigate(event);
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    setQuery("");
    onSelect?.();
  }

  return (
    <nav className="ac-nav" aria-label={mobile ? "移动管理导航" : "管理导航"}>
      <div className="ac-find">
        <Search size={15} aria-hidden />
        <input ref={input} value={query} placeholder="查找菜单" aria-label="查找菜单" onChange={e => setQuery(e.target.value)} />
        {query && <button type="button" aria-label="清空菜单搜索" onClick={() => { setQuery(""); input.current?.focus(); }}><X size={15} /></button>}
      </div>
      <div className="ac-links" ref={list}>
        {groups.map(([group, links]) => (
          <div key={group}>
            <div className="ac-group">{group}</div>
            {links.map(([href, label, Icon]) => {
              const active = pathname === href;
              return (
                <NavigationLink key={href} href={href} prefetch={active || modules?.supports(href) ? false : "intent"}
                  onClick={select} aria-current={active ? "page" : undefined}>
                  <Icon size={16} strokeWidth={1.75} aria-hidden />{label}
                </NavigationLink>
              );
            })}
          </div>
        ))}
        {!groups.length && <p>没有匹配的菜单</p>}
      </div>
    </nav>
  );
}

export function AdminMobileNav() {
  const path = useAdminPath();
  const current = GROUPS.flatMap(([, links]) => links).find(([href]) => href === path);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dialog = panel.current;
    const desktop = window.matchMedia("(min-width: 901px)");
    function close() { dialog.close(); }
    dialog.showModal();
    dialog.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest" });
    desktop.addEventListener("change", close);
    window.addEventListener("popstate", close);
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("popstate", close);
    };
  }, [open]);

  return (
    <div className="ac-mobile">
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label="打开管理菜单">
        <Menu size={19} />管理台<ChevronDown size={14} />
      </button>
      <span>{current?.[1]}</span>
      <dialog ref={panel} aria-label="管理菜单" onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) panel.current.close(); }}>
        <div className="ac-drawer">
          <header>管理台<button type="button" aria-label="关闭管理菜单" onClick={() => panel.current.close()}><X size={20} /></button></header>
          {open && <AdminNav mobile onSelect={() => panel.current.close()} />}
          <Link href="/" className="ac-back"><ArrowLeft size={16} />返回创作</Link>
        </div>
      </dialog>
    </div>
  );
}
