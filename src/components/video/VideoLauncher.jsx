"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import CreationComposer from "@/components/discover/CreationComposer";
import ModelPicker from "@/components/ui/ModelPicker";
import { videoModelChange, videoModelOffer } from "@/lib/video/model-choice";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import useVideoCapabilities from "./useVideoCapabilities";
import { videoMessage } from "@/lib/video/messages";
import { clipboardImageFiles } from "@/lib/studio/image-paste";
import { VIDEO_TEMPLATES } from "@/lib/video/timeline";
import { MOTION_SCENARIO_PRESETS } from "@/lib/video/scenarios";
import Link from "@/components/ui/NavigationLink";
import useVideoDirector from "./useVideoDirector";
import useVideoProject from "./useVideoProject";
import VideoMediaHint, { VIDEO_MEDIA_ACCEPT } from "./VideoMediaHint";
import VideoSubmissionRecovery from "./VideoSubmissionRecovery";
import VideoReferenceEditor from "./VideoReferenceEditor";
import VideoParameterFields from "./VideoParameterFields";
import VideoSettingsPanel from "./VideoSettingsPanel";
import "@/components/creation/reference-assets.css";

// 首页“视频”入口：单镜头直接出片，分镜成片先写分镜再逐镜生成。两种方式共用一个标签页。
export default function VideoLauncher({ mode, modes = [mode], onMode, userId, zh, visible = true, initialDraft, onDraft }) {
  const project = useVideoProject({ mode, userId, initialProvider: initialDraft?.provider, initialVideo: initialDraft?.video, initialPrompt: initialDraft?.prompt }), router = useNavigationRouter(), input = useRef(null);
  const { data: caps, error: capsError, retry: retryCapabilities } = useVideoCapabilities(Boolean(userId && visible));
  const [opening, setOpening] = useState(false);
  const draftCallback = useRef(onDraft), isVisible = useRef(visible);
  const video = project.draft.content.video, motion = mode === "motion", tool = motion ? "motion-plan" : "video";
  const prompt = video.prompt || "", setPrompt = prompt => project.change(current => ({ ...current, content: { ...current.content, video: { ...current.content.video, prompt } } }));
  const offer = motion ? caps?.tools?.find(item => item.id === tool) : videoModelOffer(caps, video.provider, video);
  const hasPrompt = Boolean(prompt.trim() || !motion && offer?.promptOptional && video.media.length);
  const director = useVideoDirector(project, caps);
  const ready = director.enabled ? Boolean(prompt.trim()) : hasPrompt && offer?.available;
  const busy = director.busy || opening || project.working || project.applying || project.jobsLoading;
  const submitBusy = busy || project.active || project.pendingSubmission;
  const mediaLimit = motion ? 40 : offer?.mediaLimits ? Object.values(offer.mediaLimits).reduce((sum, count) => sum + count, 0) : 1;
  const text = (cn, en) => zh ? cn : en;
  const videoModels = caps?.videoModels || [], modelId = video.provider || caps?.videoProvider || "";
  // 与图片标签共用同一个模型面板；列表只列模型名，时长/清晰度放在参数浮层里改。
  const videoModelItems = [
    ...(modelId && !videoModels.some(model => model.id === modelId) ? [{ id: modelId, label: text("所选模型暂不可用", "Selected model unavailable") }] : []),
    ...videoModels.map(model => ({ id: model.id, label: model.label })),
  ];
  // 汇总胶囊里的清晰度：模型指定的那档优先，其次是草稿里仍在支持列表中的取值。
  const resolution = offer?.resolutions?.includes(video.resolution) ? video.resolution : offer?.resolution || offer?.resolutions?.[0];
  const modelError = {
    VIDEO_REFERENCE_ROLE_UNSUPPORTED: text("素材用途与当前模型不一致，请重新分配用途或更换模型。", "Assign reference roles for this model or choose another model."),
    VIDEO_FRAME_ORDER_INVALID: text("请先设置首帧，再设置尾帧。", "Set a first frame before the last frame."),
    VIDEO_FIELDS_REQUIRED: text("请填写当前模型所需的模板或原任务信息。", "Complete the required model fields."),
    VIDEO_MEDIA_LIMIT: text("参考素材超出当前模型限制，请移除部分素材或更换模型。", "References exceed this model’s limits."),
    VIDEO_AUDIO_DURATION_INVALID: text("参考音频每段至少 1.8 秒，合计不能超过 30 秒。", "Audio must be at least 1.8s per clip, 30s total."),
    VIDEO_DURATION_UNSUPPORTED: text("当前模型不支持此时长，请在参数中重新选择。", "Choose a duration supported by this model in Settings."),
    VIDEO_RATIO_UNSUPPORTED: text("当前模型不支持此比例，请在参数中重新选择。", "Choose an aspect ratio supported by this model in Settings."),
    VIDEO_REFERENCE_REQUIRED: text("当前模型是图生视频，请添加首帧图片。", "This model requires a first-frame image."),
    VIDEO_REFERENCE_UNSUPPORTED: text("当前模型仅支持文生视频，请移除图片或更换模型。", "This text-to-video model does not accept images. Remove the reference or change models."),
  }[offer?.reason];
  useEffect(() => { draftCallback.current = onDraft; }, [onDraft]);
  useEffect(() => { draftCallback.current?.({ prompt, video, ...(video.provider ? { provider: video.provider } : {}) }); }, [prompt, video]);
  useEffect(() => { isVisible.current = visible; return () => { isVisible.current = false; }; }, [visible]);
  const patch = values => project.change(current => ({ ...current, content: { ...current.content, video: { ...current.content.video, ...values } } }));
  async function start(event) {
    event.preventDefault();
    if (!userId || !visible || !ready || submitBusy) return;
    if (director.enabled) return openDirector(false);
    const result = await project.submit(tool, prompt.trim(), offer);
    if (result && isVisible.current) router.push(`/video?document=${result.documentId}`);
  }
  async function openDirector(retry) {
    const saved = await (retry ? director.retry() : director.ask(prompt));
    if (saved && isVisible.current) router.push(`/video?document=${saved.id}`);
  }
  async function openWorkspace() {
    if (!userId || busy) return;
    setOpening(true);
    try {
      const saved = await project.save();
      if (isVisible.current) router.push(`/video?document=${saved.id}`);
    } catch {
      return;
    } finally {
      setOpening(false);
    }
  }
  function upload(files) {
    if (!userId || !visible || busy) return;
    void project.upload(files, offer);
  }
  return <CreationComposer
    zh={zh} prompt={prompt} onPromptChange={setPrompt} onSubmit={start}
    promptLabel={text("视频创意", "Video prompt")}
    placeholder={motion ? text("说说你想做什么视频：主题、卖点、时长和风格，AI 会先写好分镜…", "Describe the video: topic, key points, length and style. AI writes the storyboard first…") : text("描述主体、场景和镜头，或添加首帧图片…", "Describe the subject, scene and camera, or add a first-frame image…")}
    maxLength={4000} disabled={busy} busy={busy} cost={director.enabled ? caps.planningCost ?? 1 : offer?.cost}
    submitDisabled={!userId || submitBusy || !ready}
    submitLabel={director.enabled ? text("生成导演方案", "Plan with AI director") : motion ? text("撰写分镜", "Write storyboard") : text("生成视频", "Generate video")}
    onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
    onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); upload(event.dataTransfer.files); } }}
    onPaste={event => { const files = clipboardImageFiles(event.clipboardData); if (files.length) { event.preventDefault(); upload(files); } }}
    attachments={<div className="cw-reference-assets">
      {modes.length > 1 && <div className="vl-modes" role="radiogroup" aria-label={text("视频创作方式", "Video mode")}>{modes.map(id => <button type="button" role="radio" key={id} aria-checked={id === mode} disabled={busy} onClick={() => { if (id !== mode) onMode?.(id); }}>{id === "motion" ? text("分镜成片", "Storyboard") : text("单镜头", "Single shot")}</button>)}</div>}
      <VideoReferenceEditor onReplace={(files, id) => project.upload(files, offer, id)} media={video.media} offer={offer} motion={motion} zh={zh} disabled={busy} onChange={media => patch({ media })} onAdd={() => input.current?.click()} lockedIds={[...(video.composition?.scenes || []).map(scene => scene.assetId), video.composition?.audio?.assetId].filter(Boolean)} />
      <button type="button" className="cw-add-reference" disabled={!userId || busy || video.media.length >= mediaLimit} onClick={() => input.current?.click()}><ImagePlus size={16} />{motion ? text("添加素材", "Add media") : text("添加参考素材", "Add references")}</button>
      <input ref={input} hidden aria-label={text("上传视频素材", "Upload video media")} type="file" multiple={motion || Boolean(offer?.mediaLimits)} accept={motion || offer?.mediaLimits?.video || offer?.mediaLimits?.audio ? VIDEO_MEDIA_ACCEPT : "image/png,image/jpeg,image/webp"} onChange={event => { upload(event.target.files); event.target.value = ""; }} />
    </div>}
    toolbar={!motion && <ModelPicker kind="video" models={videoModelItems} value={modelId} onChange={value => patch(videoModelChange(caps, value, video))} zh={zh} disabled={busy || !videoModels.length} emptyLabel={text("选择视频模型", "Choose a video model")} />}
    settingsLabel={motion ? undefined : [video.ratio, resolution, `${video.duration}s`].filter(Boolean).join(" · ")}
    settings={<>
      {!motion && <VideoSettingsPanel caps={caps} video={video} offer={offer} onChange={patch} onOpenWorkspace={() => { if (!userId || busy) return; void openWorkspace(); }} disabled={busy || !userId} zh={zh} />}
      {motion && <label>{text("比例", "Aspect ratio")}<select disabled={busy} value={video.ratio} onChange={event => patch({ ratio: event.target.value })}>{["16:9", "9:16", "1:1", "4:5"].map(ratio => <option key={ratio}>{ratio}</option>)}</select></label>}
      {motion && <label>{text("平台预设", "Platform preset")}<select disabled={busy} value="" onChange={event => { if (event.target.value !== "") patch({ ratio: VIDEO_TEMPLATES[Number(event.target.value)][1] }); }}><option value="">{text("选择画幅预设", "Choose an aspect preset")}</option>{VIDEO_TEMPLATES.map(([name, ratio], index) => <option key={index} value={index}>{name} · {ratio}</option>)}</select></label>}
      {motion && <button type="button" className="cr-creation-secondary" disabled={!userId || busy} onClick={openWorkspace}>{text("打开视频工作台", "Open video workspace")}</button>}
    </>}
  >
    {!motion && (director.available || caps?.animation) && <div className="vl-scenarios" role="group" aria-label={text("视频创作方式", "Video creation")}>
      {director.available && <button type="button" aria-pressed={director.enabled} disabled={submitBusy} onClick={director.toggle}>{text("智能导演", "AI director")} · {director.enabled ? text("先出方案", "Plan first") : text("已关", "Off")}</button>}
      {caps?.animation && <><Link href="/animation?kind=svg">{text("SVG 动画", "SVG animation")}</Link><Link href="/animation?kind=html">{text("HTML 视频", "HTML video")}</Link></>}
    </div>}
    {director.error && <div className="cr-creation-error" role="alert">{videoMessage(director.error, zh)} <button type="button" disabled={submitBusy} onClick={() => openDirector(true)}>{text("重试", "Retry")}</button></div>}
    {motion && <div className="vl-scenarios" role="group" aria-label={text("场景", "Scenario")}>{Object.entries(MOTION_SCENARIO_PRESETS).map(([id, preset]) => <button type="button" key={id} aria-pressed={video.scenario === id} disabled={busy} title={zh ? preset.hint[0] : preset.hint[1]} onClick={() => patch(video.scenario === id ? { scenario: null } : { scenario: id, ratio: preset.ratio })}>{zh ? preset.zh : preset.en}</button>)}</div>}
    {project.recovery && <div className="cr-creation-note" role="status">{text("发现未保存的视频草稿", "An unsaved video draft is available")} <button type="button" disabled={busy} onClick={project.recover}>{text("恢复", "Restore")}</button> <button type="button" disabled={busy} onClick={project.discardRecovery}>{text("忽略", "Dismiss")}</button></div>}
    {!motion && <VideoMediaHint offer={offer} zh={zh} />}
    {project.uploadProgress && <p className="cr-creation-note" role="status">{project.uploadProgress}</p>}
    {!userId ? <p className="cr-creation-note">{text("登录后开始视频创作", "Sign in to create videos")}</p> : capsError ? <div className="cr-creation-error" role="alert">{text("视频能力加载失败", "Could not load video availability")}<button type="button" onClick={retryCapabilities}>{text("重试", "Retry")}</button></div> : !caps ? <p className="cr-creation-note" role="status">{text("正在加载视频能力…", "Loading video availability…")}</p> : !director.enabled && !offer?.available && <p className="cr-creation-note">{modelError || videoMessage(offer?.reason, zh)}</p>}
    <VideoSubmissionRecovery project={project} zh={zh} onRecovered={job => { if (isVisible.current) router.push(`/video?document=${job.documentId}`); }} />
    {project.error && <p role="alert" className="cr-creation-error">{text("操作未完成：", "Operation failed: ")}{project.error}</p>}
  </CreationComposer>;
}
