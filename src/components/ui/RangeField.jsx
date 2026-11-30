"use client";

import "./param-controls.css";

// 参数面板里的一行滑杆：左侧标签、中间滑轨、右侧数值框（单位在框外）。
// 时长按索引滑动，页数按整数滑动，两者共用这一套外观。
export default function RangeField({ label, value, min, max, step = 1, display, unit, onChange, disabled = false }) {
  const span = max - min;
  const fill = span > 0 ? (Math.min(max, Math.max(min, value)) - min) / span * 100 : 0;
  return <div className="pcf-field">
    <span className="pcf-label">{label}</span>
    <input type="range" className="pcf-range" min={min} max={max} step={step} value={value} disabled={disabled}
      aria-label={label} aria-valuetext={`${display ?? value}${unit ? ` ${unit}` : ""}`}
      style={{ "--pcf-fill": `${fill}%` }} onChange={event => onChange(Number(event.target.value))} />
    <span className="pcf-value"><b>{display ?? value}</b>{unit && <em>{unit}</em>}</span>
  </div>;
}
