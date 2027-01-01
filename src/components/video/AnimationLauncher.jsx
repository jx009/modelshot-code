"use client";

import {ArtSettings} from "./IllustrationStyles";
import {artName} from "@/lib/video/illustrations";
import { sendOnEnter } from "@/lib/video/composer-keys";
import {styleName} from "@/lib/video/style-catalog";
import { rateLabel } from "@/lib/video/speech-selection";
import { api } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthProvider";
import { animationMessage } from "@/components/animation/messages";
import { MIXED_INPUT_LIMIT } from "@/lib/video/manuscript";
import { pasteLongManuscript, animationBrief, animationDraftError, animationQuote, readAnimationSvg, screensDraft, serverProduction, startAnimation } from "./animation-creation";
import { withoutManuscript } from "@/lib/video/writing-brief";
import { useScreens } from "./useScreens";
import ScreenTray from "./ScreenTray";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Palette, Mic, ArrowUpRight, LoaderCircle, WandSparkles } from "lucide-react";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import FrameParameters,{FilmParameter, SoundParameter} from "./FrameParameters";
import LauncherVoices from "./LauncherVoices";
import AnimationStyles from "@/components/animation/AnimationStyles";
import { animationExample } from "@/lib/video/animation-examples";
import { useVideoDrafts, useVideoMode } from "./VideoDrafts";
import VideoModes from "./VideoModes";
import ManuscriptInput from "./ManuscriptInput";

export default function AnimationLauncher({ mode, modes, onMode, zh, account, visible, busy, setBusy, onStyles }) {
  const t = (cn, en) => zh ? cn : en, svg = mode === "svg";
  const drafts = useVideoDrafts(), router = useNavigationRouter(), editor = useRef(null);
  const auth = useAuth(), { handoff } = useVideoMode();
  const request = useRef(null), submitting = useRef(false);
  const [catalog, setCatalog] = useState(null);
  const background=serverProduction(catalog);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [shareSources, setShareSources] = useState(true);
  useEffect(() => {
    if (!account || !visible) return;
    const controller = new AbortController();
    api("/api/animation/agent?catalog=1", { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setCatalog(data.account === account ? data : false);
      if (data.account===account) onStyles?.({account,styles:data.models?.[0]?.styles});
    }).catch(() => { if (!controller.signal.aborted) setCatalog(false); });
    return () => controller.abort();
  }, [account, visible, revision, onStyles]);

  const screens = useScreens({ account, active: visible && !svg && !busy });
  const typed = drafts.draft(mode);
  const draft = svg ? typed : screensDraft(typed, zh);
  const { ratio, audio = {}, direction, autoSound = true, subject = "sound" } = draft, { prompt } = typed;
  const edit = patch => { setError(""); drafts.edit(mode, patch); };
  const model = catalog?.models?.[0], library = catalog?.voices || [];
  const brief = animationBrief(mode, draft, model, library, zh);
  const { preferredSound: sound, automatic, seconds, voiceUnavailable } = brief;
  const chosenStyle=styleName(brief.style,brief.styles,zh);
  const loading = !!account && catalog === null;
  const catalogError = account && !loading && !model;
  const draftError = animationDraftError(brief, zh);
  const problem = draftError || (catalogError ? (catalog === false ? t("暂时无法加载模型和价格。", "Could not load models and rates.") : animationMessage("ANIMATION_NOT_CONFIGURED", zh))
    : voiceUnavailable ? t("当前旁白不可用，请换一个音色或选择无人声。", "Choose another voice or select No voice.")
    : !svg && screens.failed.length ? t("有截图没传上去，请在截图上点「重试」，或移除后再开始。", "Some screenshots failed to upload. Retry or remove them first.") : "");
  const shots = svg ? 0 : screens.ready.length;
  const recorded = svg ? 0 : screens.ready.filter(item => item.clip).length;
  const {manuscript}=brief;
  const manuscriptMode = manuscript?"source":null;
  const previousMode = useRef(null);
  useLayoutEffect(() => {
    const writingMode = manuscriptMode || mode;
    if (!visible || previousMode.current === writingMode) return;
    previousMode.current = writingMode;
    if (manuscriptMode) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    // Keep the full hero in place unless the controls fall below a short viewport.
    const composer = editor.current?.closest(".lh-composer");
    if (!composer) return;
    const overflow = composer.getBoundingClientRect().bottom + 12 - window.innerHeight;
    if (overflow > 0) window.scrollBy({ top: Math.ceil(overflow), behavior: "instant" });
  }, [visible, manuscriptMode, mode]);
  const quote = model && brief.prompt.trim() && !problem ? animationQuote(brief) : null;
  const { material, reference, upload } = draft;
  const sources = [brief.writing && !manuscript && prompt.trim() && t("创作输入","Video prompt"), manuscript && (manuscript.name || t("视频原稿","Manuscript")), material?.name, reference?.name, upload?.name,
    shots && (recorded ? t((recorded<shots?(shots-recorded)+" 张截图、":"")+recorded+" 个录屏画面",(recorded<shots?(shots-recorded)+" screenshots, ":"")+recorded+" recording picture"+(recorded>1?"s":""))
      : t(shots+" 张截图",shots+" screenshot"+(shots>1?"s":"")))].filter(Boolean).join("、");
  const needsConsent=!!(manuscript || material || reference || upload || shots || (brief.writing && prompt.trim()));
  const [reading,setReading]=useState(false);
  const blocked = busy || reading || loading || !!problem || (!svg && screens.busy) || (!!model && needsConsent && !shareSources);
  function settings() {
    router.push(`/video?mode=${mode}`);
  }
  async function create() {
    if (submitting.current || !visible || busy || reading) return;
    if (blocked) return;
    if (!brief.prompt.trim()) {
      editor.current?.focus();
      setError(t("请先写下视频创意。", "Describe your idea first."));
      return;
    }
    if (!account) {
      handoff("home", mode, null);
      auth.open();
      return;
    }
    if (!quote || catalog.account !== account) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const source = svg && upload ? await readAnimationSvg(upload) : undefined;
      const sessionId = await startAnimation(brief, request, account, { svg: source, shareSources, background });
      drafts.clear(mode);
      router.push(`/animation/${sessionId}`);
    } catch (failure) {
      setError(animationMessage(failure.code || failure.message, zh));
      if (["ANIMATION_TERMS_CHANGED", "ANIMATION_LIBRARY_CHANGED"].includes(failure.code)) {
        setCatalog(null);
        setRevision(n => n + 1);
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return <div className="vx-launch sc-host" ref={node=>screens.setRoot(node)} {...screens.drop}>
    {screens.dragging && <div className="sc-drop" aria-hidden="true"><span>{t("松手添加","Drop to add")}<small>{t("截图、操作录屏、带截图的文档、文件夹或压缩包都可以","Screenshots, screen recordings, documents with screenshots, folders or archives")}</small></span></div>}
    <VideoModes {...{ mode, modes, zh }} disabled={busy || reading} onMode={next => { setError(""); if (next !== mode) onMode(next); }} />
    <ManuscriptInput key={mode} {...{brief,zh,edit,reading,setReading,draftError,shareSources}} originalPrompt={prompt}
      onSignIn={!account?()=>auth.open():undefined} screens={svg?undefined:screens} disabled={busy}>
      <textarea className="lh-prompt" onPaste={svg?undefined:event=>pasteLongManuscript(event,setError,zh)} aria-label={t("视频创意", "Video prompt")} ref={editor} maxLength={svg?4000:MIXED_INPUT_LIMIT} value={prompt} disabled={busy}
      placeholder={svg ? t("描述图形和运动，例如：一颗卫星沿着星环飞行，首尾无缝循环…", "Describe the shapes and motion, e.g. a satellite circling a ringed planet in a seamless loop…")
        : draft.illustration ? t("写下想讲的故事，描述人物和场景，也可以直接粘贴原稿…", "Describe your story, characters and setting, or paste your script…")
        : t("描述想做的视频。要演示软件或网站的操作，把截图或录屏粘贴、拖进来…", "Describe your video. To demonstrate a product, paste or drop screenshots or a screen recording…")}
      onChange={event=>edit({prompt:event.target.value})} onKeyDown={event => sendOnEnter(event,create)} />
    </ManuscriptInput>
    {!svg && <ScreenTray screens={screens} zh={zh} disabled={busy || reading} guest={!account} manuscript={manuscript}
      onlyScreens={()=>edit(withoutManuscript(typed,manuscript))}/>}
    <div className="vx-tools">
      <FrameParameters {...{zh,ratio,seconds,automatic,svg,edit}} disabled={busy}/>
      {!svg && draft.illustration?<FilmParameter key="illustration" disabled={busy} icon={Palette} variant="styles" title={t("插画设置","Illustration settings")} highlighted label={artName(draft.illustration.style,zh)} width={556}>
        {close=><ArtSettings value={draft.illustration} {...{zh,edit}} disabled={busy} done={close}/>}
      </FilmParameter>:<FilmParameter disabled={busy} icon={Palette} title={t("视觉风格","Visual style")} variant="styles" width={752}
        highlighted={brief.styles.some(item => item.id === brief.style)}
        label={chosenStyle || (direction?t("自定义风格","Custom"):t("自动风格","Style"))}>
        {close=><AnimationStyles compact allowGroup={!svg} styles={brief.styles} zh={zh} value={brief.style || (direction ? 'custom' : '')} onChange={style=>{edit({style,direction:""});close();}}/>}
      </FilmParameter>}
      {svg ? <SoundParameter {...{zh,autoSound,edit}} disabled={busy}/> :
        <FilmParameter disabled={busy} icon={Mic} title={t("配音音色","Narration")} width={344} label={sound.voice.mode==="auto"?t("默认旁白","Auto voice"):sound.voice.mode==="off"?t("无人声","No speech"):library.find(p=>p.provider===sound.voice.provider)?.voices.find(v=>v.id===sound.voice.id)?.label || t("已选旁白","Voice")}>
          {close=><LauncherVoices refresh={()=>setRevision(n=>n+1)} {...{zh,account}} library={loading ? null : catalog === false ? false : library} voice={sound.voice} select={voice=>{edit({audio:{...audio,voice}});close();}} open={()=>{close();settings();}}/>}
        </FilmParameter>
      }
      {!manuscript && !prompt && !shots && <button type="button" className="vx-try" title={t("使用示例提示词", "Use example prompt")} aria-label={t("使用示例提示词", "Use example prompt")} onClick={() => {
        edit({ prompt: animationExample(mode, draft.illustration ? "illustration" : subject, zh) }); editor.current?.focus();
      }}><WandSparkles size={15}/><span>{t("试试示例", "Try example")}</span></button>}
      <button type="button" className="vx-open" onClick={create} disabled={blocked}>
        {busy ? <><LoaderCircle size={16} className="animate-spin"/>{t("创建中…","Creating…")}</> : <>{t(manuscript?.mode==="exact"?"按此稿创作":"开始创作","Start creating")}<ArrowUpRight size={16} strokeWidth={2.4}/></>}
      </button>
    </div>
    <div className="vx-launch-info">
      {model && needsConsent && <label>
        <input type="checkbox" checked={shareSources} disabled={busy} onChange={event => setShareSources(event.target.checked)} />
        {t(`同意将「${sources}」发送给 ${model.label} 用于本次创作，按用量计费。参考图仅发送缩略图。`,
          `Share ${sources} with ${model.label} for this project. Usage charges apply. Only thumbnails of reference images are sent.`)}
        {!!shots && t(recorded?"画面会按能看清文字的清晰度发送，录屏本身不上传。":"截图会按能看清文字的清晰度发送。",recorded?" Pictures are sent at a readable resolution. Recordings are never uploaded.":" Screenshots are sent at a readable resolution.")}
      </label>}
      {draft.illustration && !svg && <span>{t("生图费用另计，审稿时确认上限","Images quoted separately at script review")}</span>}
      {quote && background && <span>{t("后台制作，关页后继续并计费","Runs in the background and bills after you leave")}</span>}
      {loading ? <span role="status">{t("正在加载模型和价格…","Loading models and rates…")}</span>
        : quote && <details>
          <summary>{t(`预计 ${quote.costs.join("–")} 积分 · 按实际用量结算`, `Est. ${quote.costs.join("–")} credits · Billed by usage`)}
            {!svg && t(" · 先审脚本"," · Review script first")}</summary>
          <p>{model.label} · {background?t("服务器制作，等待确认时暂停。","Runs on the server until review."):t("仅本页制作，请保持页面可见。","Keep this tab visible during production.")}</p>
          {brief.writing && <p>{manuscript?.mode==="exact"?t("按原文匹配演示画面，确认后再设计分镜。","Match the demo to your exact words before storyboarding.")
            :t("AI 通读输入、写稿和审稿，确认后再设计分镜。长稿可分批计费。","AI reads, writes and reviews the script. Storyboarding follows approval. Long scripts may be billed in batches.")}</p>}
          {quote.libraryVoice && !svg && <p>{t("文稿将发送至配音服务。","The script goes to the voice service.")} {rateLabel(brief.sound.voice, zh)}</p>}
        </details>}
      <button type="button" disabled={busy || reading} onClick={settings}>{t("高级设置","More settings")}</button>
      {quote && background && !catalog.backgroundReady && <span role="status">{t("后台正在重连，关页后将等待服务恢复。","Background worker reconnecting. Queued work resumes when online.")}</span>}
    </div>
    {(!(draftError && manuscript) && problem || error) && <p role="alert" className="lh-error">{error || problem}
      {(catalogError || voiceUnavailable) && <button type="button" disabled={busy} onClick={() => {
        setError(""); setCatalog(null); setRevision(n => n + 1);
      }}>{t("重新加载","Reload")}</button>}
    </p>}
  </div>;
}
