"use client";

import "./param-controls.css";

// 分段选择：分辨率这类二选一或三选一的取值，用白底选中块直接看得出当前是哪档。
export default function SegmentedControl({ label, options = [], value, onChange, disabled = false }) {
  return <div className="pcf-field pcf-field-stack">
    <span className="pcf-label">{label}</span>
    <div className="pcf-seg" role="group" aria-label={label}>
      {options.map(option => <button type="button" key={option.value} aria-pressed={option.value === value} disabled={disabled} onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>
  </div>;
}
