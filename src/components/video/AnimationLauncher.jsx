"use client";

import { sendOnEnter } from "@/lib/video/composer-keys";
import { Choice } from "@/components/animation/DirectorControls";
import { animationStyles, styleBrief } from "@/lib/video/animation-styles";
import { soundDefaults, directBrief } from "@/lib/video/animation-director";
import { useRef } from "react";
import { Palette, Mic, ArrowUpRight, AudioLines, WandSparkles } from "lucide-react";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import FrameParameters,{FilmParameter} from "./FrameParameters";
import LauncherVoices from "./LauncherVoices";
import AnimationStyles from "@/components/animation/AnimationStyles";
import { animationExample } from "@/lib/video/animation-examples";
import { useVideoDrafts } from "./VideoDrafts";
import VideoModes from "./VideoModes";

export default function AnimationLauncher({ mode, modes, onMode, zh,account }) {
  const t = (cn, en) => zh ? cn : en, svg = mode === "svg";
  const drafts = useVideoDrafts(), router = useNavigationRouter(), editor = useRef(null);
  const { prompt, ratio, duration, manualDuration, audio = {}, style:styleId, direction, autoSound = true, subject = "sound" } = drafts.draft(mode);
  const edit = patch => drafts.edit(mode, patch);
  const intent = directBrief(prompt);
  const sound = { ...soundDefaults(prompt,autoSound), ...audio };
  const palette = animationStyles.find(style => style.id === styleId || styleBrief(style) === direction);
  const automatic = !svg && !manualDuration;
  const seconds = automatic ? intent.seconds : Math.min(svg ? 60 : 120, Math.max(1, Math.round(Number(duration) || 1)));
  function open() {
    router.push(`/video?mode=${mode}`);
  }
  return <div className="vx-launch">
    <VideoModes {...{ mode, modes, onMode, zh }} />
    <textarea className="lh-prompt" aria-label={t("视频创意", "Video prompt")} ref={editor} maxLength={4000} value={prompt}
      placeholder={svg ? t("描述图形和运动，例如：一颗卫星沿着星环飞行，首尾无缝循环…", "Describe the shapes and motion, e.g. a satellite circling a ringed planet in a seamless loop…") : t("想讲一个什么故事？写下想法或粘贴脚本，例如：用三个镜头讲清耳机如何降噪…", "Describe your story or paste a script. Try explaining noise cancellation in three shots…")}
      onChange={event => edit({ prompt: event.target.value })} onKeyDown={event => sendOnEnter(event,open)} />
    <div className="vx-tools">
      <FrameParameters {...{zh,ratio,seconds,automatic,svg,edit}}/>
      {svg ? <Choice zh={zh} icon={AudioLines} aria-label={t("声音设计", "Sound design")} value={autoSound ? "auto" : "off"} onChange={e => edit({ autoSound: e.target.value === "auto" })}>
          <option value="auto">{t("自动配乐与音效", "AI score & effects")}</option><option value="off">{t("仅画面", "Silent")}</option>
        </Choice> : <>
        <FilmParameter zh={zh} icon={Palette} title={t("视觉风格","Visual style")} width={376} label={palette?t(palette.zh,palette.en):direction?t("自定义风格","Custom"):t("自动风格","Style")}>
          {close=><AnimationStyles zh={zh} value={palette?.id || ""} onChange={style=>{edit({style,direction:""});close();}}/>}
        </FilmParameter>
        <FilmParameter icon={Mic} title={t("配音音色","Narration")} width={344} label={sound.voice.mode==="auto"?t("默认旁白","Auto voice"):sound.voice.mode==="off"?t("无人声","No speech"):t("已选旁白","Voice")}>
          {close=><LauncherVoices {...{zh,account}} voice={sound.voice} select={voice=>{edit({audio:{...audio,voice}});close();}} open={()=>{close();open();}}/>}
        </FilmParameter>
      </>}
      {!prompt && <button type="button" className="vx-try" title={t("使用示例提示词", "Use example prompt")} aria-label={t("使用示例提示词", "Use example prompt")} onClick={() => {
        edit({ prompt: animationExample(mode, subject, zh) }); editor.current?.focus();
      }}><WandSparkles size={15}/><span>{t("试试示例", "Try example")}</span></button>}
      <button type="button" className="vx-open" onClick={open}>{t("进入工作台", "Open studio")}<ArrowUpRight size={16} strokeWidth={2.4}/></button>
    </div>
  </div>;
}
