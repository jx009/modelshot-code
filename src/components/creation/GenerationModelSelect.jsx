"use client";
import "./generation-model-select.css";

export default function GenerationModelSelect({ models = [], value = "", onChange, disabled, zh, video = false }) {
  const label = video ? (zh ? "视频模型" : "Video model") : (zh ? "配图模型" : "Image model");
  // 未选择时直接显示平台实际默认模型，不再提供单独的“默认模型”选项。
  const effective = value || models[0]?.id || "";
  return <label className="generation-model-select">{label}<select aria-label={label} value={effective} disabled={disabled || !models.length} onChange={event => onChange(event.target.value)}>
    {value && !models.some(model => model.id === value) && <option value={value}>{zh ? "所选模型暂不可用" : "Selected model unavailable"}</option>}
    {models.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
  </select></label>;
}
