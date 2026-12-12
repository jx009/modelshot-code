"use client";

import { useRef } from "react";
import { ArrowUpRight, AudioLines, ChevronDown, Clock3, Monitor, WandSparkles } from "lucide-react";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { ANIMATION_RATIOS } from "@/lib/video/entry-modes";
import { animationExample } from "@/lib/video/animation-examples";
import { useVideoDrafts } from "./VideoDrafts";
import VideoModes from "./VideoModes";

export default function AnimationLauncher({ mode, modes, onMode, zh }) {
  const t = (cn, en) => zh ? cn : en, svg = mode === "svg";
  const drafts = useVideoDrafts(), router = useNavigationRouter(), editor = useRef(null);
  const { prompt, ratio, duration, autoSound = true, subject = "sound" } = drafts.draft(mode);
  const edit = patch => drafts.edit(mode, patch);
  const durations = svg ? [3, 6, 8, 12, 15, 30, 60] : [8, 12, 15, 30, 60, 90, 120];
  const seconds = Math.min(svg ? 60 : 120, Math.max(1, Math.round(Number(duration) || 1)));
  function open() {
    edit({ duration: seconds });
    router.push(`/video?mode=${mode}`);
  }
  return <div className="vx-launch">
    <VideoModes {...{ mode, modes, onMode, zh }} />
    <textarea className="lh-prompt" aria-label={t("视频创意", "Video prompt")} ref={editor} maxLength={4000} value={prompt}
      placeholder={svg ? t("描述图形和运动，例如：一颗卫星沿着星环飞行，首尾无缝循环…", "Describe the shapes and motion, e.g. a satellite circling a ringed planet in a seamless loop…") : t("想讲一个什么故事？写下想法或粘贴脚本，例如：用三个镜头讲清耳机如何降噪…", "Describe your story or paste a script. Try explaining noise cancellation in three shots…")}
      onChange={event => edit({ prompt: event.target.value })} onKeyDown={event => {
        if (!event.nativeEvent.isComposing && event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); open(); }
      }} />
    <div className="vx-tools">
      <label><Monitor size={15}/>{ratio}<ChevronDown size={12}/>
        <select aria-label={t("画幅比例", "Aspect ratio")} value={ratio} onChange={e => edit({ ratio: e.target.value })}>
          {ANIMATION_RATIOS.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <label><Clock3 size={15}/>{seconds}s<ChevronDown size={12}/>
        <select aria-label={t("视频时长", "Duration")} value={seconds} onChange={e => edit({ duration: Number(e.target.value) })}>
          {[...new Set([...durations, seconds])].sort((a,b) => a-b).map(value => <option key={value} value={value}>{value}s</option>)}
        </select>
      </label>
      <label><AudioLines size={15}/>{autoSound ? t("自动配乐", "AI score") : t("仅画面", "Silent")}<ChevronDown size={12}/>
        <select aria-label={t("声音设计", "Sound design")} value={autoSound ? "auto" : "off"} onChange={e => edit({ autoSound: e.target.value === "auto" })}>
          <option value="auto">{t("自动配乐与音效", "AI score & effects")}</option><option value="off">{t("仅画面", "Silent")}</option>
        </select>
      </label>
      {!prompt && <button type="button" className="vx-try" title={t("使用示例提示词", "Use example prompt")} aria-label={t("使用示例提示词", "Use example prompt")} onClick={() => {
        edit({ prompt: animationExample(mode, subject, zh) }); editor.current?.focus();
      }}><WandSparkles size={15}/><span>{t("试试示例", "Try example")}</span></button>}
      <button type="button" className="vx-open" onClick={open}>{t("进入工作台", "Open studio")}<ArrowUpRight size={16} strokeWidth={2.4}/></button>
    </div>
  </div>;
}
