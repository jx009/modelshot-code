"use client";

import {styleName} from "@/lib/video/style-catalog";
import { Sparkles } from "lucide-react";
import AnimationStyles from "./AnimationStyles";

export default function DirectionPicker({ zh, styles, value, onChange, direction, setDirection, disabled, history, expanded, approval }) {
  const t = (cn, en) => zh ? cn : en;
  const selected = styleName(value,styles || [],zh);
  const placeholder = history ? t("例如：宣纸上的长卷，朱砂标记年代，镜头沿河流推进…", "Ink landscape, vermilion dates, camera follows the river…") : t("例如：手工剪纸，暖色侧光，用折叠的纸页转场…", "Cut paper, warm side lighting, folded-page transitions…");
  return <div className="an-direction">
    <label><Sparkles size={15}/>{selected ? selected : direction ? t("自定义美术方向", "Custom direction") : approval ? t("沿用脚本设计", "Keep script direction") : t("随主题设计，不限风格", "Design for my topic")}
      <textarea disabled={disabled} maxLength={360} rows={2} value={direction} placeholder={placeholder} onChange={event => { onChange(""); setDirection(event.target.value); }}/>
    </label>
    <details open={expanded}><summary>{t("浏览风格灵感", "Browse style ideas")}</summary>
      <AnimationStyles {...{disabled,zh,styles,approval}} allowGroup={!approval} value={direction?"custom":value} onChange={id => { setDirection(""); onChange(id); }}/>
    </details>
  </div>;
}
