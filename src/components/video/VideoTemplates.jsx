"use client";

import { useVideoDrafts } from "./VideoDrafts";
import { IllustrationStyles } from "./IllustrationStyles";
import AnimationStyles from "@/components/animation/AnimationStyles";
import Modal from "@/components/ui/Modal";
import { X } from "lucide-react";

// Both creation screens edit the same draft. A preview must never start a
// project or introduce the example's subject, timing or audio into the brief.
export default function VideoTemplates({ kind, zh, styles, disabled, composer, onApply }) {
  const drafts = useVideoDrafts();
  const draft = drafts.draft(kind);
  const art = kind === "html" && draft.illustration;
  if (!art && styles?.length === 0) return null;
  function apply(patch) {
    drafts.edit(kind, patch);
    onApply?.();
    focusComposer(composer);
  }
  return <section className="lt-templates" aria-label={art ? (zh ? "插画风格" : "Illustration styles") : (zh ? "模板库" : "Templates")}>
    {art ? <IllustrationStyles gallery zh={zh} disabled={disabled} value={art.style}
      onChange={style => apply({ illustration: { ...art, style } })} /> :
    <AnimationStyles gallery allowGroup={kind === "html"} {...{ kind, zh, styles, disabled }}
      value={draft.style || (draft.direction ? "custom" : "")}
      onChange={style => apply({ style, direction: "" })} />}
  </section>;
}

export function focusComposer(composer) {
  requestAnimationFrame(() => {
    const box = composer.current;
    if (!box?.isConnected) return;
    const selected = box.querySelector('button[data-parameter="styles"][data-highlighted]');
    const input = box.querySelector(".ms-request textarea, .ms-source textarea");
    // Keep the chosen style visible above a phone's virtual keyboard.
    const target = selected && window.matchMedia?.("(pointer: coarse)").matches ? selected : input;
    target?.focus({ preventScroll: true });
    if (box.closest(".lh-hero") && box.getBoundingClientRect().bottom + window.scrollY + 12 <= window.innerHeight) {
      window.scrollTo({ top: 0, behavior: "instant" });
    } else box.scrollIntoView({ block: "center" });
    if (selected && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      selected.animate?.([
        { boxShadow: "0 0 0 0 transparent" },
        { boxShadow: "0 0 0 5px var(--primary-muted)", offset: 0.3 },
        { boxShadow: "0 0 0 0 transparent" },
      ], { duration: 950, easing: "ease-out" });
    }
  });
}

export function TemplateDialog({ kind, zh, styles, value, onChange, onClose, revision = false, disabled }) {
  const close = <button type="button" className="lt-dismiss" aria-label={zh ? "关闭" : "Close"} onClick={onClose}>
    <X size={18} />
  </button>;
  return <Modal className="lt-template-dialog" label={zh ? "模板库" : "Templates"} onClose={onClose}>
    <AnimationStyles gallery allowGroup={kind === "html" && !revision} {...{ kind, zh, styles, value, onChange, revision, disabled }}
      headerAction={close} />
  </Modal>;
}
