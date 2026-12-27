"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, ExternalLink, Link2, Link2Off, Send, Share2, X } from "lucide-react";
import { api } from "@/lib/client-api";
import { animationMessage } from "@/components/animation/messages";
import Modal from "@/components/ui/Modal";
import styles from "./VideoShare.module.css";
const PublishFilm = lazy(()=>import("./PublishFilm"));

function mp4Request(assetId, share, signal) {
  return api("/api/video/share", { method: "POST", body: { assetId, share }, signal, timeoutMs: 20000 });
}

export function VideoShareButton({ assetId, zh, className }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`${styles.trigger} ${className || ""}`} aria-haspopup="dialog" onClick={() => setOpen(true)}><Share2 size={15}/>{zh ? "分享" : "Share"}</button>
    {open && <VideoShareDialog key={assetId} assetId={assetId} zh={zh} onClose={() => setOpen(false)} />}
  </>;
}

export default function VideoShareDialog({ zh, assetId, sessionId, runId, version, steps, name, onChange, onClose, canPublish }) {
  const [publishing,setPublishing]=useState(false);
  const t = (cn, en) => zh ? cn : en;
  const [info, setInfo] = useState(null), [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(""), [revision, setRevision] = useState(0);
  const [confirm, setConfirm] = useState(false), [message, setMessage] = useState("");
  const input = useRef(null);
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    const lookup = assetId ? mp4Request(assetId, "status", signal) : api("/api/animation/agent?action=feedback", {
      method: "POST", body: { sessionId, runId, steps, share: "status" }, signal, timeoutMs: 15000,
    });
    lookup.then(result => { if (!signal.aborted) setInfo(result); })
      .catch(error => { if (!signal.aborted) setFailed(error.code || "REQUEST_FAILED"); });
    return () => controller.abort();
  }, [assetId, sessionId, runId, steps, revision]);

  const url = info?.link ? new URL(`/${zh ? "zh" : "en"}${info.link}`, window.location.origin).href : null;
  const active = Boolean(info?.expiresAt);
  const title = t("来塔绘梦 · 视频作品", "A film made with Letai Draw");
  const copied = t("链接已复制，可以发给朋友了。", "Link copied. Ready to send.");
  async function change(share) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const next = assetId ? await mp4Request(assetId, share) : await onChange(share);
      if (!next) throw new Error();
      setInfo(next); setConfirm(false);
      if (!share) setMessage(t("分享已关闭，原链接已失效。", "Sharing stopped. The old link no longer works."));
    } catch (error) { setFailed(error.code || "REQUEST_FAILED"); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setMessage(copied); }
    catch { input.current?.focus(); input.current?.select(); setMessage(t("请长按或使用快捷键复制链接。", "Select and copy the link manually.")); }
  }
  async function send() {
    try { await navigator.share({ title, url }); }
    catch (error) { if (error.name !== "AbortError") setMessage(t("当前无法调用系统分享，请复制链接。", "Sharing unavailable. Copy the link instead.")); }
  }
  const label = t("分享视频", "Share video");
  return createPortal(<Modal label={label} className={styles.dialog} onClose={() => { if (!busy) onClose(); }}>
    <header><span className={styles.symbol}><Share2 size={19}/></span><h2>{label}</h2>
      <button type="button" disabled={busy} aria-label={t("关闭", "Close")} onClick={onClose}><X size={19}/></button>
    </header>
    <div className={styles.film}><strong>{name || t("生成的成片", "Finished video")}</strong><span>{version ? `V${version}` : "MP4"}</span></div>
    {failed ? <><p role="alert">{failed === "VIDEO_SHARE_UNAVAILABLE" ? t("只能分享已生成且仍可用的视频。", "Only completed, available videos can be shared.")
      : failed.startsWith("ANIMATION_") ? animationMessage(failed, zh) : t("暂时无法确认分享状态，请重新获取。", "Couldn't verify sharing status. Please refresh.")}</p>
      <button className={styles.primary} type="button" onClick={() => { setFailed(""); setInfo(null); setConfirm(false); setRevision(n => n + 1); }}>{t("重新获取", "Refresh")}</button></>
    : !info ? <p role="status">{t("正在获取分享状态…", "Checking link…")}</p>
    : confirm ? <><p>{t("关闭后，所有收到链接的人都无法再通过它打开视频。已保存的副本不受影响。", "No one will be able to reopen this link. Saved copies are unaffected.")}</p>
      <div className={styles.row}><button type="button" disabled={busy} onClick={() => setConfirm(false)}>{t("保留链接", "Keep link")}</button>
        <button type="button" disabled={busy} className={styles.danger} onClick={() => change(false)}>{t("确认关闭分享", "Stop sharing")}</button></div></>
    : <>
      <p>{t("任何持有链接的人都能免登录观看、保存画面和声音。只分享这版成片，不展示项目名称、创作对话或后续修改。", "Anyone with the link can watch and save this version with sound, without signing in. Your project name, chat and later edits stay private.")}</p>
      {url && <><input aria-label={t("分享链接", "Share link")} ref={input} value={url} onFocus={e => e.currentTarget.select()} readOnly />
        <div className={styles.row}>
          <button type="button" className={styles.primary} onClick={copy}>{message === copied ? <Check size={16}/> : <Copy size={16}/>}{t("复制链接", "Copy link")}</button>
          {typeof navigator.share === "function" && <button type="button" onClick={send}><Send size={16}/>{t("发送给朋友", "Send")}</button>}
        </div></>}
      {active ? <>
        {!url && <p>{t("旧版链接仍有效，但无法再次显示。要换一条链接，请先关闭分享。", "The previous link still works but cannot be displayed. Stop sharing before creating a new link.")}</p>}
        <p>{t("有效至 ", "Available until ")}{new Date(info.expiresAt).toLocaleString(zh ? "zh-CN" : "en-US", { dateStyle: "medium", timeStyle: "short" })}</p>
        <footer>{url && <a href={url} target="_blank" rel="noreferrer"><ExternalLink size={14}/>{t("预览分享页", "Preview")}</a>}
          <button type="button" onClick={() => { setConfirm(true); setMessage(""); }}><Link2Off size={14}/>{t("关闭分享", "Stop sharing")}</button></footer>
      </> : <button type="button" disabled={busy} className={styles.primary} onClick={() => change(true)}><Link2 size={16}/>{busy ? t("正在创建…", "Creating…") : t("创建分享链接 · 7 天有效", "Create link · 7 days")}</button>}
      {message && <p className={styles.notice} role="status">{message}</p>}
    </>}
    {canPublish && runId && !confirm && <details className={styles.publication} onToggle={e=>setPublishing(e.currentTarget.open)}>
      <summary>{t("投稿到视频广场 / 管理公开状态","Submit to gallery / Manage publication")}</summary>
      {publishing && <Suspense fallback={<p role="status">{t("加载中…","Loading…")}</p>}><PublishFilm key={runId} zh={zh} runId={runId}/></Suspense>}
    </details>}
  </Modal>, document.body);
}
