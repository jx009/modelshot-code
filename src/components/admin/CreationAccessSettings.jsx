"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import { useAdminReason } from "@/hooks/useAdminReason";
import { CREATION_ACCESS_FLAGS } from "@/lib/creation/access-flags";
import { CREATION_LAUNCHER_ITEMS } from "@/lib/creation/launcher-items";

export default function CreationAccessSettings() {
  const [data, setData] = useState(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [launcher, setLauncher] = useState(null), [launcherMessage, setLauncherMessage] = useState(""), [launcherBusy, setLauncherBusy] = useState(false);
  const approval = useAdminReason();
  useEffect(() => {
    let active = true;
    api("/api/admin/creation-access").then(value => { if (active) setData(value); }).catch(() => { if (active) setMessage("创作权限加载失败，请刷新重试。"); });
    api("/api/admin/creation-launcher-visibility").then(value => { if (active) setLauncher(value); }).catch(() => { if (active) setLauncherMessage("创作入口显示设置加载失败，请刷新重试。"); });
    return () => { active = false; };
  }, []);
  async function save(event) {
    event.preventDefault();
    const reason = await approval.ask(); if (!reason) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/admin/creation-access", { method: "PATCH", key: reason.key, body: { config: data.config, reason: reason.reason } });
      setMessage("已保存。访问权限立即生效，已打开的页面可刷新查看最新入口。");
    } catch { setMessage("保存失败，请重试。"); } finally { setBusy(false); }
  }
  async function saveLauncher(event) {
    event.preventDefault();
    const reason = await approval.ask(); if (!reason) return;
    setLauncherBusy(true); setLauncherMessage("");
    try {
      await api("/api/admin/creation-launcher-visibility", { method: "PATCH", key: reason.key, body: { config: launcher.config, reason: reason.reason } });
      setLauncherMessage("入口显示设置已保存，首页刷新后生效。");
    } catch { setLauncherMessage("保存失败，请重试。"); } finally { setLauncherBusy(false); }
  }
  return <>
    {approval.dialog}
    <form onSubmit={save} className="space-y-4 rounded-[16px] border border-divider bg-bg-card p-5">
    <div><h2 className="text-sm font-medium text-primary-text">创作功能开放权限</h2>
      <p className="mt-1 text-xs leading-6 text-secondary-text">下方各模块默认关闭时仅 root 可用，开启时向已登录用户开放。仅 root 可修改设置。</p>
      <p className="text-xs leading-6 text-secondary-text">普通用户使用各创作模块，需要同时开启「创作工作台」和对应模块；AI 生成还需要开启「AI 创作任务」。</p></div>
    {!data && !message && <p className="text-xs text-secondary-text">加载中…</p>}
    {data && <label className={`flex items-center justify-between gap-4 rounded-xl border p-4 ${data.config.videoAdminOnly ? "border-primary/40 bg-primary/5" : "border-divider"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-primary-text">视频仅管理员可用</span>
        <span className="mt-1 block text-xs leading-5 text-secondary-text">开启后，仅管理员和超级管理员可见并使用视频工作台。对其他用户和游客隐藏所有视频创作入口，直接访问也会被拦截。</span>
        <span className="mt-1 block text-xs leading-5 text-secondary-text">优先于下方单镜头、分镜、HTML 视频和 SVG 动画权限。关闭后恢复原设置，不删除项目，不影响已分享作品的观看。</span>
      </span>
      <span className="flex shrink-0 flex-col items-center gap-1.5">
        <input type="checkbox" role="switch" aria-label="视频仅管理员可用" className="peer sr-only" disabled={!data.canManage || busy}
          checked={!!data.config.videoAdminOnly} onChange={event => {
            const videoAdminOnly = event.target.checked;
            setMessage("请保存创作权限以应用更改。");
            setData(current => ({ ...current, config: { ...current.config, videoAdminOnly } }));
          }} />
        <span aria-hidden="true" className="relative h-6 w-10 cursor-pointer rounded-full bg-secondary-text/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-disabled:opacity-50">
          <span className={`absolute left-0 top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${data.config.videoAdminOnly ? "translate-x-5" : "translate-x-1"}`} />
        </span>
        <span className="text-xs text-secondary-text">{data.config.videoAdminOnly ? "已开启" : "已关闭"}</span>
      </span>
    </label>}
    {data?.config.videoAdminOnly && <p className="text-xs text-secondary-text">仅管理员模式下，下方三个视频模块显示的是恢复开放后的权限。</p>}
    {data && <fieldset disabled={!data.canManage || busy} className="grid gap-3 md:grid-cols-2">{CREATION_ACCESS_FLAGS.map(({ key, env, label }) => <label key={key} className="flex min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-divider px-4 py-3">
      <span className="min-w-0"><span className="block text-sm text-primary-text">{label}</span><span className="block break-all text-xs text-secondary-text">{env}</span></span>
      <span className="flex shrink-0 items-center gap-2"><span className="text-xs text-secondary-text">{data.config[key] ? "全部用户" : "仅 root"}</span><input type="checkbox" role="switch" aria-label={label} checked={data.config[key]} onChange={event => { const checked = event.target.checked; setMessage(""); setData(current => ({ ...current, config: { ...current.config, [key]: checked } })); }} className="peer sr-only" /><span aria-hidden="true" className="relative h-6 w-10 rounded-full bg-secondary-text/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-disabled:opacity-50"><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${data.config[key] ? "translate-x-5" : "translate-x-1"}`} /></span></span>
    </label>)}</fieldset>}
    {message && <p role="status" className="text-sm">{message}</p>}
    <button className="button primary compact" disabled={!data?.canManage || busy}>{busy ? "保存中…" : "保存创作权限"}</button>
    </form>
    <form onSubmit={saveLauncher} className="mt-5 space-y-4 rounded-[16px] border border-divider bg-bg-card p-5">
      <div><h2 className="text-sm font-medium text-primary-text">首页创作入口显示</h2>
        <p className="mt-1 text-xs leading-6 text-secondary-text">逐项控制首页「创作类型」按钮是否展示。关闭只隐藏入口，不改变模块权限；重新排列并居中显示剩余按钮。仅 root 可修改。</p></div>
      {!launcher && !launcherMessage && <p className="text-xs text-secondary-text">加载中…</p>}
      {launcher && <fieldset disabled={!launcher.canManage || launcherBusy} className="grid gap-3 md:grid-cols-2">{CREATION_LAUNCHER_ITEMS.map(({ key, label }) => <label key={key} className="flex min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-divider px-4 py-3">
        <span className="min-w-0"><span className="block text-sm text-primary-text">{label}</span><span className="block text-xs text-secondary-text">{launcher.config[key] ? "在首页展示" : "隐藏首页入口"}</span></span>
        <span className="flex shrink-0 items-center gap-2"><input type="checkbox" role="switch" aria-label={`首页显示${label}`} checked={launcher.config[key]} onChange={event => { const checked = event.target.checked; setLauncherMessage(""); setLauncher(current => ({ ...current, config: { ...current.config, [key]: checked } })); }} className="peer sr-only" /><span aria-hidden="true" className="relative h-6 w-10 rounded-full bg-secondary-text/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-disabled:opacity-50"><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${launcher.config[key] ? "translate-x-5" : "translate-x-1"}`} /></span></span>
      </label>)}</fieldset>}
      {launcherMessage && <p role="status" className="text-sm">{launcherMessage}</p>}
      <button className="button primary compact" disabled={!launcher?.canManage || launcherBusy}>{launcherBusy ? "保存中…" : "保存入口显示设置"}</button>
    </form>
  </>;
}
