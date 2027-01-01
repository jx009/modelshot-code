"use client";

import {useEffect, useId, useRef, useState} from "react";
import {ArrowRight, Film, ImagePlus, MousePointerClick, X} from "lucide-react";
import {CLIP_SECONDS} from "@/lib/video/recording";
import {SCREEN_LIMIT} from "@/lib/video/screens";
import DemoPreview from "./DemoPreview";
import {onPhone} from "./useScreens";
import "./screens.css";

// 输入框工具栏上的“操作演示”入口。截图和录屏做出来的是同一种东西（在视频里演示真实操作），
// 所以只有一个入口：点开先说清楚它是干什么的，再选用哪种素材。粘贴和拖拽不用经过这里。
// ask：别处（首页的场景卡片）请这里把面板打开；面板关上时用 onAsked 把这个请求销掉。
export default function DemoEntry({zh, disabled, onShots, onClip, ask, onAsked}) {
  const t = (cn, en) => zh ? cn : en;
  const id = useId();
  const dialog = useRef(null);
  const [phone, setPhone] = useState(false);
  useEffect(() => { if (ask && !disabled && !dialog.current?.open) dialog.current?.showModal?.(); }, [ask, disabled]);
  const close = () => dialog.current?.close?.();
  const pick = handler => { close(); handler(); };
  function dismissBackdrop(event) {
    if (event.target !== event.currentTarget) return;
    const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
  }
  return <>
    <button type="button" className="ms-import ms-shots de-open" disabled={disabled} aria-haspopup="dialog"
      title={t("用截图或录屏，在视频里演示软件、网站的真实操作", "Demonstrate real steps in a product with screenshots or a screen recording")}
      onClick={() => { setPhone(false); dialog.current?.showModal?.(); }}><MousePointerClick size={15}/>{t("操作演示", "Demonstrate")}</button>
    <dialog ref={dialog} className="de-panel" aria-labelledby={id} onClose={() => { if (ask) onAsked?.(); }} onClick={dismissBackdrop}>
      <header>
        <h2 id={id}>{t("在视频里演示真实操作", "Demonstrate real steps in your film")}</h2>
        <button type="button" onClick={close} aria-label={t("关闭", "Close")}><X size={16}/></button>
      </header>
      <p>{t("添加截图或录屏，视频会在你的界面上一步步演示点击、输入和画面变化。",
        "Add screenshots or a recording to show viewers where to click, what to type and what changes on screen.")}</p>
      <div className="de-show">
        <figure><figcaption>{t("你的截图或录屏", "Your screenshots or recording")}</figcaption><DemoPreview zh={zh}/></figure>
        <ArrowRight size={20} aria-hidden="true"/>
        <figure><figcaption>{t("视频里的演示", "In the video")}</figcaption><DemoPreview zh={zh} live/></figure>
      </div>
      <div className="de-options">
        <button type="button" onClick={() => pick(onShots)}>
          <ImagePlus size={20} aria-hidden="true"/>
          <span><strong>{t("用截图", "Use screenshots")}</strong>
            <small>{t(`最多 ${SCREEN_LIMIT} 张。可以导入文档，也可以在输入框直接粘贴截图、网页图文或带图的 Markdown 文章。`,
              `Up to ${SCREEN_LIMIT} screenshots. Import a document or paste screenshots, a web article, or Markdown with image links into the editor.`)}</small></span>
        </button>
        <button type="button" onClick={() => onPhone() ? setPhone(true) : pick(onClip)}>
          <Film size={20} aria-hidden="true"/>
          <span><strong>{t("用录屏", "Use a screen recording")}</strong>
            <small>{t(`把操作完整录一遍，系统自己找出每一步。最长 ${CLIP_SECONDS / 60} 分钟，只看画面、不用声音。录屏在你的电脑上分析，不会上传。`,
              `Record the whole operation once and each step is found for you. Up to ${CLIP_SECONDS / 60} minutes. Only the picture is used, never the sound. It is analysed on your computer and not uploaded.`)}</small></span>
        </button>
      </div>
      <p className="de-note" role="status">{phone ? t("录屏要在电脑浏览器里添加：手机读不动。手机上录的视频，传到电脑后就可以用。", "Add recordings from a desktop browser. A recording made on a phone works once you move it to a computer.")
        : t("还没有录屏？Windows 可以按 Win + Alt + R，Mac 按 Shift + Command + 5。加好以后，在输入框里写一两句这段操作是为了什么，讲解会更到位。",
          "No recording yet? Press Win + Alt + R on Windows or Shift + Command + 5 on a Mac. Then add a line or two about what the operation is for, and the narration will be more to the point.")}</p>
    </dialog>
  </>;
}
