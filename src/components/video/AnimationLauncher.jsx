"use client";

import { animationStyles, styleBrief } from "@/lib/video/animation-styles";
import { deliveries, soundDefaults, directBrief } from "@/lib/video/animation-director";
import { useRef } from "react";
import { Palette, Mic, Radio, ArrowUpRight, AudioLines, ChevronDown, Clock3, Monitor, WandSparkles } from "lucide-react";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { ANIMATION_RATIOS } from "@/lib/video/entry-modes";
import { animationExample } from "@/lib/video/animation-examples";
import { useVideoDrafts } from "./VideoDrafts";
import VideoModes from "./VideoModes";

export default function AnimationLauncher({ mode, modes, onMode, zh }) {
  const t = (cn, en) => zh ? cn : en, svg = mode === "svg";
  const drafts = useVideoDrafts(), router = useNavigationRouter(), editor = useRef(null);
  const { prompt, ratio, duration, manualDuration, audio = {}, style:styleId, direction, autoSound = true, subject = "sound" } = drafts.draft(mode);
  const edit = patch => drafts.edit(mode, patch);
  const durations = svg ? [3, 6, 8, 12, 15, 30, 60] : [8, 12, 15, 30, 60, 90, 120];
  const intent = directBrief(prompt);
  const sound = { ...soundDefaults(prompt,autoSound), ...audio };
  const palette = animationStyles.find(style => style.id === styleId || styleBrief(style) === direction);
  const tone = deliveries.find(row => row[0] === sound.tone) || deliveries[0];
  const automatic = !svg && !manualDuration;
  const seconds = automatic ? intent.seconds : Math.min(svg ? 60 : 120, Math.max(1, Math.round(Number(duration) || 1)));
  function open() {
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
      <label><Clock3 size={15}/>{automatic && t("自动 · ","Auto · ")}{seconds}s<ChevronDown size={12}/>
        <select aria-label={t("视频时长", "Duration")} value={automatic ? "auto" : seconds} onChange={e => edit({ manualDuration: e.target.value !== "auto", duration: Number(e.target.value) || seconds })}>
          {!svg && <option value="auto">{t("随内容调整", "Auto duration")}</option>}
          {[...new Set([...durations, seconds])].sort((a,b) => a-b).map(value => <option key={value} value={value}>{value}s</option>)}
        </select>
      </label>
      {svg ? <label><AudioLines size={15}/>{autoSound ? t("自动配乐", "AI score") : t("仅画面", "Silent")}<ChevronDown size={12}/>
        <select aria-label={t("声音设计", "Sound design")} value={autoSound ? "auto" : "off"} onChange={e => edit({ autoSound: e.target.value === "auto" })}>
          <option value="auto">{t("自动配乐与音效", "AI score & effects")}</option><option value="off">{t("仅画面", "Silent")}</option>
        </select>
      </label> : <>
        <label><Palette size={15}/>{palette ? t(palette.zh,palette.en) : direction ? t("自定义风格","Custom") : t("AI 自由创作","Auto style")}<ChevronDown size={12}/>
          <select aria-label={t("视觉风格","Visual style")} value={palette?.id || ""} onChange={e => edit({ style:e.target.value, direction:"" })}>
            <option value="">{t("AI 自由创作","Auto style")}</option>{animationStyles.map(style => <option key={style.id} value={style.id}>{t(style.zh,style.en)}</option>)}
          </select>
        </label>
        <label><Mic size={15}/>{sound.voice.mode === "off" ? t("无人声","No speech") : sound.voice.mode === "auto" ? t("AI 默认音色","AI voice") : t("已选音色","Selected voice")}<ChevronDown size={12}/>
          <select aria-label={t("配音音色","Narration")} value={sound.voice.mode} onChange={e => e.target.value === "more" ? open() : edit({audio:{ ...audio,voice:{mode:e.target.value} }})}>
            {!["auto","off"].includes(sound.voice.mode) && <option value={sound.voice.mode} disabled>{t("工作台已选音色","Selected in studio")}</option>}
            <option value="auto">{t("AI 默认音色","AI default")}</option><option value="off">{t("无人声","No speech")}</option><option value="more">{t("选择和试听更多音色 →","Browse voices →")}</option>
          </select>
        </label>
        {["auto","native"].includes(sound.voice.mode) && <label><Radio size={15}/>{t(tone[1],tone[2])}<ChevronDown size={12}/><select aria-label={t("说话风格","Delivery")} value={sound.tone} onChange={e => { edit({ audio:{...audio,tone:e.target.value} }); if (e.target.value === "custom") open(); }}>{deliveries.map(([id,cn,en]) => <option key={id} value={id}>{t(cn,en)}</option>)}</select></label>}
      </>}
      {!prompt && <button type="button" className="vx-try" title={t("使用示例提示词", "Use example prompt")} aria-label={t("使用示例提示词", "Use example prompt")} onClick={() => {
        edit({ prompt: animationExample(mode, subject, zh) }); editor.current?.focus();
      }}><WandSparkles size={15}/><span>{t("试试示例", "Try example")}</span></button>}
      <button type="button" className="vx-open" onClick={open}>{t("进入工作台", "Open studio")}<ArrowUpRight size={16} strokeWidth={2.4}/></button>
    </div>
  </div>;
}
