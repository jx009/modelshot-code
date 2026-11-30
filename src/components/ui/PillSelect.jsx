"use client";

import { ChevronDown } from "lucide-react";
import "./pill-select.css";

// 首页输入框工具行的胶囊选择器：与图片标签的比例 / 张数胶囊同一套视觉。
// 原生 select 透明覆盖在胶囊上，键盘操作和移动端原生选择面板都保留。
export default function PillSelect({ icon: Icon, label, name, value, onChange, disabled = false, className = "", children }) {
  return <label className={`lh-pill${className ? ` ${className}` : ""}`} data-disabled={disabled || undefined}>
    {Icon && <Icon size={15} aria-hidden="true" />}
    <span>{label}</span>
    <ChevronDown size={12} aria-hidden="true" />
    <select aria-label={name || label} value={value} disabled={disabled} onChange={onChange}>{children}</select>
  </label>;
}
