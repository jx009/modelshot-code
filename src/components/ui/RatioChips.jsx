"use client";

import "./param-controls.css";

const RATIO = /^(\d+(?:\.\d+)?)\s*[:x×]\s*(\d+(?:\.\d+)?)$/;

// 形状块：按 a:b 算出长宽比，最长边固定 24px，横屏竖屏一眼能分清。
function shape(ratio) {
  const match = RATIO.exec(String(ratio ?? "").trim());
  if (!match) return { width: 20, height: 20 };
  const width = Number(match[1]), height = Number(match[2]), scale = 24 / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// 比例选择：每个选项画成对应比例的方块，选中项显示白色描边。
export default function RatioChips({ label, options = [], value, onChange, disabled = false }) {
  return <div className="pcf-field pcf-field-stack">
    <span className="pcf-label">{label}</span>
    <div className="pcf-chips" role="group" aria-label={label}>
      {options.map(option => {
        const optionValue = typeof option === "string" ? option : option.value;
        const optionLabel = typeof option === "string" ? option : option.label;
        const box = shape(optionLabel);
        return <button type="button" key={optionValue} aria-pressed={optionValue === value} disabled={disabled} onClick={() => onChange(optionValue)}>
          <span className="pcf-shape" style={{ width: box.width, height: box.height }} aria-hidden="true" />
          <span className="pcf-chip-label">{optionLabel}</span>
        </button>;
      })}
    </div>
  </div>;
}
