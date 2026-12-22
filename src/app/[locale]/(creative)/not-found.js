"use client";
import { useLocale } from "next-intl";
import Link from "@/components/ui/NavigationLink";

export default function NotFound() {
  const zh = useLocale() === "zh";
  return <main className="mx-auto flex max-w-prose flex-col items-center gap-4 px-5 py-24 text-center">
    <h1 className="text-2xl font-bold">{zh ? "没有找到这个页面" : "Page not found"}</h1>
    <p className="text-sm text-secondary-text">{zh ? "作品可能已下架，或者链接不完整。" : "The work may have been removed, or the link is incomplete."}</p>
    <Link href="/#inspiration" className="text-sm font-semibold text-primary">{zh ? "浏览全部作品" : "Browse all works"}</Link>
  </main>;
}
