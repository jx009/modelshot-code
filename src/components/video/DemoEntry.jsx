"use client";

import {useEffect, useId, useRef, useState} from "react";
import {ArrowRight, Film, ImagePlus, MousePointerClick, X} from "lucide-react";
import {CLIP_SECONDS} from "@/lib/video/recording";
import {SCREEN_LIMIT} from "@/lib/video/screens";
import {onPhone} from "./useScreens";
import "./screens.css";

// 一小块示意的界面：标题栏、两行字、一个按钮。右边那块会动：鼠标移到按钮上点一下，镜头推近。
function Mock({live}) {
  return <span className="de-ui" data-live={live || undefined}><span className="de-page"><i/><i/><i/><b/>
    {live && <><em/><u/></>}</span></span>;
}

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
  return <>
    <button type="button" className="ms-import ms-shots de-open" disabled={disabled} aria-haspopup="dialog"
      title={t("用截图或录屏，在视频里演示软件、网站的真实操作", "Demonstrate real steps in a product with screenshots or a screen recording")}
      onClick={() => { setPhone(false); dialog.current?.showModal?.(); }}><MousePointerClick size={15}/>{t("操作演示", "Demonstrate")}</button>
    <dialog ref={dialog} className="de-panel" aria-labelledby={id} onClose={() => { if (ask) onAsked?.(); }} onClick={event => { if (event.target === dialog.current) close(); }}>
      <header>
        <h2 id={id}>{t("在视频里演示真实操作", "Demonstrate real steps in your film")}</h2>
        <button type="button" onClick={close} aria-label={t("关闭", "Close")}><X size={16}/></button>
      </header>
      <p>{t("把你的软件或网站界面交给我们，视频会把它还原出来，用鼠标一步步演示给观众看：点哪里、输入什么、接着出现什么。",
        "Give us the screens of your product. The film rebuilds them and walks the viewer through each step with a pointer: where to click, what to enter and what appears next.")}</p>
      <div className="de-show" aria-hidden="true">
        <figure><Mock/><figcaption>{t("你给的截图或录屏", "Your screenshots or recording")}</figcaption></figure>
        <ArrowRight size={18}/>
        <figure><Mock live/><figcaption>{t("视频里的演示", "The demonstration in the film")}</figcaption></figure>
      </div>
      <div className="de-options">
        <button type="button" onClick={() => pick(onShots)}>
          <ImagePlus size={20} aria-hidden="true"/>
          <span><strong>{t("用截图", "Use screenshots")}</strong>
            <small>{t(`每一步截一张，最多 ${SCREEN_LIMIT} 张。也可以直接 Ctrl+V 粘贴，或导入带截图的文档。`,
              `One picture per step, up to ${SCREEN_LIMIT}. You can also paste with Ctrl+V or import a document that holds them.`)}</small></span>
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
