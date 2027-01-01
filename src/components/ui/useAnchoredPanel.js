"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// 锚定在触发按钮旁的弹出面板：自动选择上方或下方、随滚动与缩放重新定位，
// 点击外部、焦点离开或按 Esc 关闭。面板挂到最近的 <dialog> 或 body，避免被裁切。
export default function useAnchoredPanel({ width = 296, maxHeight = 600, closeOnScroll = false, disabled = false, center = false, alignEnd = false } = {}) {
  const [open, setOpen] = useState(false), [position, setPosition] = useState(null), [host, setHost] = useState(null);
  const trigger = useRef(null), panel = useRef(null);
  const expanded = open && !disabled;
  useLayoutEffect(() => {
    if (!expanded) return;
    const place = event => {
      if (!trigger.current) return;
      if (event?.type === "scroll" && event.target !== window.visualViewport) {
        if (event.target instanceof Node && panel.current?.contains(event.target)) return;
        if (closeOnScroll) {setOpen(false);return;}
      }
      const rect = trigger.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const x = viewport?.offsetLeft || 0, y = viewport?.offsetTop || 0;
      const vw = viewport?.width || innerWidth, vh = viewport?.height || innerHeight;
      const panelWidth = Math.min(width, vw - 24);
      const start = alignEnd ? rect.right - panelWidth : center ? rect.left + (rect.width - panelWidth) / 2 : rect.left;
      const above = rect.top - y - 20, below = y + vh - rect.bottom - 20, up = above > below && (!alignEnd || below < maxHeight);
      const left = Math.max(x + 12, Math.min(start, x + vw - panelWidth - 12));
      const bottomEdge = Math.min(y + vh - 12, rect.top - 8);
      const topEdge = Math.max(y + 12, rect.bottom + 8);
      const anchor = up ? { bottom: innerHeight - bottomEdge } : { top: topEdge };
      const available = up ? bottomEdge - y - 12 : y + vh - topEdge - 12;
      setPosition({ width: panelWidth, left, maxHeight: Math.max(80, Math.min(maxHeight, available)), ...anchor });
    };
    place(); window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => place()) : null;
    observer?.observe(trigger.current);
    return () => {
      observer?.disconnect();
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true);
    };
  }, [expanded, width, maxHeight,closeOnScroll,center,alignEnd]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = event => { if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", dismiss); document.addEventListener("focusin", dismiss); document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("focusin", dismiss); document.removeEventListener("keydown", escape, true); };
  }, [expanded]);
  const positioned = Boolean(position);
  useEffect(() => {
    if (!expanded || !positioned || !panel.current) return;
    const el = panel.current;
    const selected = el.hasAttribute("data-panel-focus") ? el : el.querySelector('[data-panel-focus], [role="radio"][aria-checked="true"], [aria-pressed="true"]')
      || el.querySelector('button[role="radio"]:not(:disabled)');
    if (!selected) return;
    selected.focus({ preventScroll: true });
    const item = selected.getBoundingClientRect(), box = el.getBoundingClientRect();
    if (item.bottom > box.bottom || item.top < box.top) el.scrollTop += item.top - box.top - (box.height - item.height) / 2;
  }, [expanded, positioned]);
  return {
    expanded, position, host, trigger, panel,
    toggle: event => { setHost(event.currentTarget.closest("dialog") || document.body); setOpen(value => !value); },
    close: () => { setOpen(false); trigger.current?.focus({preventScroll:true}); },
  };
}
