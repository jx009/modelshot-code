"use client";

import { Children, isValidElement, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import "./pill-select.css";

// 首页输入框工具行的胶囊选择器：与图片标签的比例 / 张数胶囊同一套视觉。
// 不使用原生 select——系统弹出的白色列表与深色首屏完全不搭。
export default function PillSelect({ icon: Icon, label, name, value, onChange, disabled = false, className = "", children }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null), trigger = useRef(null), list = useRef(null);
  const listId = useId();
  const options = Children.toArray(children).filter(isValidElement).map(option => ({
    value: String(option.props.value ?? ""),
    label: option.props.children,
    disabled: Boolean(option.props.disabled),
  }));
  const current = options.find(option => option.value === String(value ?? ""));

  // 点浮层以外的任何位置都收起；Esc 收起并把焦点还给胶囊。
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  // 键盘移动时把当前项滚进可视区，列表较长也不会丢焦点。
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = option => {
    if (!option || option.disabled) return;
    onChange?.(option.value);
    setOpen(false);
    trigger.current?.focus();
  };
  const toggle = () => {
    if (disabled) return;
    if (!open) {
      const index = options.findIndex(option => option.value === String(value ?? ""));
      setActive(index < 0 ? 0 : index);
    }
    setOpen(!open);
  };
  const step = delta => setActive(index => Math.min(options.length - 1, Math.max(0, index + delta)));
  const onKeyDown = event => {
    if (event.key === "Tab") { setOpen(false); return; }
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); toggle(); }
      return;
    }
    if (event.key === "ArrowDown") { event.preventDefault(); step(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); step(-1); }
    else if (event.key === "Home") { event.preventDefault(); setActive(0); }
    else if (event.key === "End") { event.preventDefault(); setActive(options.length - 1); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(options[active]); }
  };

  return <span className={`lh-pill-group${className ? ` ${className}` : ""}`} ref={root}>
    <button type="button" ref={trigger} className="lh-pill" aria-label={name || label} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
      data-disabled={disabled || undefined} disabled={disabled} onClick={toggle} onKeyDown={onKeyDown}>
      {Icon && <Icon size={15} aria-hidden="true" />}
      <span>{current?.label ?? label}</span>
      <ChevronDown size={12} aria-hidden="true" />
    </button>
    {open && <div className="lh-pill-menu" id={listId} role="listbox" aria-label={name || label} ref={list}>
      {options.map((option, index) => <button key={`${option.value}-${index}`} type="button" role="option" tabIndex={-1} className="lh-pill-option"
        aria-selected={option.value === String(value ?? "")} data-active={index === active || undefined} disabled={option.disabled}
        onPointerMove={() => setActive(index)} onClick={() => choose(option)}>
        <span>{option.label}</span>
        {option.value === String(value ?? "") && <Check size={13} aria-hidden="true" />}
      </button>)}
    </div>}
  </span>;
}
