"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, ChevronDown, LoaderCircle, RefreshCw, SlidersHorizontal } from "lucide-react";
import CreditIcon from "@/components/ui/CreditIcon";
import "./creation-launcher.css";

export default function CreationComposer({
  zh, prompt, onPromptChange, placeholder, onSubmit, attachments, toolbar, settings, settingsLabel,
  cost, disabled = false, submitDisabled = false, busy = false, recovering = false,
  promptLabel, submitLabel, maxLength = 12000, onDragOver, onDrop, onPaste, children,
}) {
  const text = (cn, en) => zh ? cn : en;
  const settingsRef = useRef(null);
  // 参数浮层用 details 保持原生可访问性；点浮层以外的任何位置或按 Esc 收起。
  useEffect(() => {
    const outside = event => {
      const details = settingsRef.current;
      if (details?.open && !details.contains(event.target)) details.open = false;
    };
    const escape = event => {
      const details = settingsRef.current;
      if (event.key === "Escape" && details?.open) { details.open = false; details.querySelector("summary")?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  return <form className="cr-creation-launcher" onSubmit={onSubmit} onDragOver={onDragOver} onDrop={onDrop} onPaste={onPaste}>
    <textarea
      aria-label={promptLabel || text("创作需求", "Creation request")}
      value={prompt} disabled={disabled} maxLength={maxLength}
      onChange={event => onPromptChange(event.target.value)} placeholder={placeholder}
      onKeyDown={event => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
          event.preventDefault();
          if (!event.repeat && !submitDisabled && !busy) event.currentTarget.form.requestSubmit();
        }
      }}
    />
    {attachments}
    <div className="cr-creation-options">
      {/* 常用选项（模型 / 画幅 / 时长）直接放在工具行，与图片标签的胶囊一致；
          参数浮层只保留低频字段。 */}
      {toolbar}
      {settings && <details className="cr-creation-settings" ref={settingsRef}>
        {/* 有当前取值时直接把它写进胶囊，不必展开就知道比例和时长 */}
        <summary><SlidersHorizontal size={15} /><span>{settingsLabel || text("参数", "Settings")}</span><ChevronDown size={12} /></summary>
        <div className="cr-creation-settings-panel">{settings}</div>
      </details>}
      <button type="submit" className="cr-send" disabled={submitDisabled || busy} aria-label={submitLabel || text(recovering ? "恢复提交" : "开始创作", recovering ? "Recover submission" : "Start creating")}>
        {/* 积分显示在发送按钮内，与首页图片模式保持一致 */}
        <span className="cr-creation-cost" aria-live="polite"><CreditIcon size={13} />{cost ?? "—"}<span className="sr-only"> {text("积分", "credits")}</span></span>
        <span className="cr-send-icon">{busy ? <LoaderCircle size={18} className="ca-spin" /> : recovering ? <RefreshCw size={18} /> : <ArrowUp size={18} strokeWidth={2.4} />}</span>
      </button>
    </div>
    {children}
  </form>;
}
