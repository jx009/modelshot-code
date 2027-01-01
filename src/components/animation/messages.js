// 动画模块的错误码文案：[中文, English]。未收录的错误码原样带出，便于排查。
const MESSAGES = {
  WORKER_UNAVAILABLE:["图片任务服务暂时离线，已保留进度。服务恢复后可继续制作。","Image processing is offline. Your progress is saved. Resume when the service returns."],
  ILLUSTRATION_OFFLINE:["生图服务暂不可用，请检查图片模型配置。","Image generation is unavailable. Check image model settings."],
  ILLUSTRATION_PRICE:["生图模型或价格已变化，未提交新图片。请刷新生图报价后确认。","Image terms changed. Refresh the image quote before continuing."],
  ILLUSTRATION_EDITOR:["请在素材面板选择具体画面，调整运镜、替换图片或单张重绘。","Choose a picture in Assets to adjust the camera, replace or redraw it."],
  ILLUSTRATION_PENDING:["生图结果还未确认，已暂停。继续时会先核对原任务，不重复下单。","Image results are unconfirmed. Resume to check the same jobs without duplicating them."],
  ILLUSTRATION_FAILED:["有一张插画未能完成。已生成的图片会保留，继续制作会重新提交失败的图片并按成功结果扣费。","An illustration did not complete. Resume to retry it at the approved rate. Saved artwork is retained."],
  ANIMATION_PLAN_REVIEW:["连续两次未得到可用脚本，已暂停自动制作。可换导演后继续，已产生的调用按实际用量结算。","Two attempts did not deliver a usable script. Production paused. You can change directors before continuing. Completed calls remain billed."],
  ANIMATION_ART_REVIEW:["画面或动效连续两次未通过检查，已暂停。已保存的镜头不丢失，可修订分镜或更换导演。","Two visual checks failed. Saved shots are kept. Revise the board or change directors before continuing."],
  ANIMATION_SVG_REVIEW:["SVG 动画自动修复 3 次后仍未通过检查，已暂停。未通过的结果不扣积分，可继续尝试或更换导演。","The SVG still failed validation after three repair attempts. Generation is paused. Rejected results cost no credits. Resume or switch directors."],
  ANIMATION_LOCKED_TRACK:["此操作会移动或改写锁定轨。请先从时间轴解锁。","Unlock affected tracks in the timeline before editing."],
  ANIMATION_LIMIT_REACHED:["请将暂停线设在本版已消耗积分之上，或清空暂停线。","Set the threshold above the credits already used or clear it."],
  ANIMATION_BACKGROUND_OFFLINE:["后台制作已离线，请取消关页续跑后重试。","Background worker went offline. Disable background generation and try again."],
  ANIMATION_EXPORT_DISABLED:["管理员已暂停 MP4 导出，其他格式仍可下载。","MP4 exports are disabled. Other formats are still available."],
  ANIMATION_EXPORT_PRICE_CHANGED:["MP4 积分价格已变更，未扣费。请重新确认最新价格。","The MP4 price changed. No charge was made. Confirm the new price."],
  ANIMATION_MIX_MISMATCH:["成片人声核对未通过，未交付文件。请检查人声音量、裁剪位置或降低配乐后重新导出。","Voice check failed. No file was delivered. Check voice gain, trim points and music levels before exporting again."],
  ANIMATION_MOTION_RANGE:["动作超出源时长或同一属性发生重叠。请缩短动作或还原节奏。","Motion exceeds the source or overlaps another keyframe. Shorten or reset it."],
  ANIMATION_LEGACY_COMPLEX:["该旧版包含无法自动转成分镜的脚本或布局。原工程未更改，可继续编辑和下载原版。","This legacy project uses unsupported motion or layout. Keep editing or downloading the unchanged original."],
  ANIMATION_STYLE_SPACE:["没有足够的输入空间加入风格说明。原文未被改动，请精简后重试。","Not enough space for the style instructions. Your draft was not changed."],
  ANIMATION_SAMPLE_CHANGED:["试听和当前选项不再匹配，未新建候选或额外收费。请刷新并重新选择。","The audition no longer matches. No new candidate or charge. Refresh and choose again."],
  ANIMATION_SAMPLE_BUSY:["同一句试听正在处理，请稍后取回，不会重复提交。","This audition is processing. Check back without submitting another call."],
  ANIMATION_SAMPLE_UNKNOWN:["上一次试听结果不确定，未重复调用。请检查账单或更换试听文稿。","The last sample could not be confirmed. No second call was made. Check your statement or use different text."],
  SPEECH_SAMPLE_UNAVAILABLE:["该音色的审核样音丢失或已损坏，未发起合成。请刷新或更换音色。","The verified sample is unavailable or damaged. No synthesis was submitted. Refresh or choose another voice."],
  SPEECH_NOT_READY:["语音服务或音色暂不可用，未发起合成。请刷新音色库。","The speech service or voice is unavailable. No synthesis was submitted. Refresh or choose another speaker."],
  ANIMATION_SAMPLE_HELD:["试听已生成，等待结算。请打开「最近试听与待取回录音」，按原价取回，不需要重新合成。","Sample saved. Open Recent samples to release it at the original price without re-recording."],
  SPEECH_BUSY:["当前配音请求较多，本段尚未发送，请稍后继续。","Voice service is busy. This clip was not submitted. Resume later."],
  SPEECH_QUOTA:["配音服务今天的剩余额度不足，已保留录音。额度恢复后系统会自动继续。","Daily voice capacity is too low. Saved takes are kept. Recording continues automatically when the quota resets."],
  SPEECH_TEXT_LIMIT:["本段超过配音字数限制，请缩短文稿或拆分镜头。","Shorten the line or split the shot to fit the text limit."],
  ANIMATION_TRANSITION_CONFLICT:["分镜板和素材台为同一镜头设置了不同转场。请保留一种设置后再一起保存。","Board and media edits disagree on a transition. Choose one transition before saving together."],
  ANIMATION_VOICE_FADE:["人声淡入淡出总长不能超过录音片段的一半，请缩短淡化或先取消淡化再剪辑。","Keep fades under half the take duration. Shorten or remove them before trimming."],
  ANIMATION_LAYER_LIMIT:["每镜最多 12 个附加图层，请先精简。","Keep at most 12 extra layers per shot."],
  ANIMATION_LAYER_RANGE:["图层出入时间超出镜头范围，请先调整。","Adjust layer timing to fit the shot."],
  ANIMATION_CUT_SPEECH:["切点位于人声中，请先确认。","Confirm the cut through speech."],
  ANIMATION_CUT_RANGE:["请将播放头移至镜头内，切点两边至少各留 0.5 秒。","Move the playhead inside a shot, leaving at least half a second on each side."],
  ANIMATION_CUT_LIMIT:["拆合后将超过镜头、字幕或音轨容量，请先精简内容。","This edit exceeds the shot, caption or audio limit."],
  ANIMATION_REFERENCE_BOUND:["参考资料仅授权给当前导演。请完成本次视觉提案后再换模型。","Only the current director may see these references. Finish the visual proposal before switching."],
  ANIMATION_REVISION_STALE:["原镜头已发生变化，请对照已保存结果重新修订。","The source shot changed. Review the saved version before revising again."],
  ANIMATION_EDIT_PENDING: ["请先处理已保存的镜头修订，再继续制作。", "Resolve the pending shot revision before continuing."],
  ANIMATION_IMAGE_BOUNDS:["图片超出画面，请缩小或调整位置。","Reduce the image or move it inside the frame."],
  ANIMATION_EFFECT_RANGE: ["检查音效时长和叠加密度，每镜至多 12 个、全片至多 24 个。", "Check effect timing and overlap. Up to 12 accents per shot and 24 per film."],
  ANIMATION_MUSIC_RANGE: ["配乐起点、终点或淡入淡出超出可用时长，请调整。", "Adjust the music start, end, source offset and fades."],
  ANIMATION_TEMPLATE_REMOVED: ["该版本已撤下，请刷新并选择其他作品。", "This template is no longer available. Refresh and choose another film."],
  ANIMATION_WAIVE_REQUIRED: ["需明确确认移除已有旁白。", "Confirm removal of existing speech."],
  ANIMATION_CAPTION_RANGE: ["请检查字幕断句和起止时间，不能重叠或超出镜头。", "Check caption text and timing. Cues must fit the shot without overlap."],
  ANIMATION_EDIT_CONFLICT: ["检查镜头时长和锁定位置。请先单独保存解锁，再调整其内容或起点。", "Check timing and positions. Save an unlock before changing a locked shot or its start."],
  ANIMATION_WHOLE_TRACK: ["整轨旁白不会自动切分，请先在素材中移除或改用逐镜音频。", "Remove the full narration track or use per-shot audio before retiming."],
  ANIMATION_SPEAKER_BOUND: ["当前人声绑定原模型。请保留原模型或先选择独立配音。", "The speaker is tied to this model. Keep it or choose independent speech first."],
  ANIMATION_MODEL_INCOMPATIBLE: ["新模型不支持当前所需的调研或自查，请选择其他模型。", "Choose another model with the required research and review capability."],
  ANIMATION_STOCK_FAILED: ["图片搜索暂时不可用，请稍后重试。", "Photo search is temporarily unavailable."],
  ANIMATION_CANCELLED: ["本轮已结束，可以发送新指令。", "Run ended. Send a new instruction to continue."],
  MOTION_RENDER_UNAVAILABLE:["音视频检测节点不可用或版本过旧，尚未开始合成。请联系管理员检查服务。","Media inspection is unavailable or outdated. Check the service before synthesis."],
  ANIMATION_EXPORT_UNCONFIRMED:["正在重新核对已提交的导出任务，请确认状态后再导出，避免重复渲染。","Checking for an existing export. Wait for its status before submitting again."],
  ANIMATION_RENDER_UNAVAILABLE: ["渲染服务暂时繁忙，进度已保存，系统稍后会自动再试。", "The renderer is busy. Progress is saved and the step will be tried again automatically."],
  ANIMATION_LIBRARY_CHANGED: ["音色或配音价格已更新，请重新选择音色。", "The voice or price changed. Choose a voice again."],
  VOICEOVER_TEXT_REQUIRED: ["脚本没有解说词，请先让导演补写解说词。", "Ask the director to add spoken copy first."],
  VOICE_PROVIDER_REJECTED: ["配音请求未通过，系统会自动重新录制，已保留脚本和已完成内容。", "The voice request was rejected. Recording is tried again automatically. Saved work is preserved."],
  VOICE_RESULT_INVALID: ["未收到完整的旁白音频，未保存本段。请确认任务状态后再试。", "The narration was incomplete. This clip was not saved. Check the job before retrying."],
  VOICE_RESULT_TOO_LARGE: ["本段录音过大，请缩短文稿或拆分镜头。", "This take is too large. Shorten the script or split the shot."],
  VOICE_UNSUPPORTED: ["当前音色或语速不可用，请重新选择。", "Choose an available voice and speed."],
  VOICE_NOT_CONFIGURED: ["配音服务尚未就绪，就绪后系统会自动继续。", "Narration is not ready. Recording continues automatically once it is."],
  ANIMATION_MANUSCRIPT_INVALID: ["稿件分段或时长有变化，请重新核对原稿和配音设置。", "Review the manuscript, duration and speech settings."],
  ANIMATION_MANUSCRIPT_CHANGED: ["分镜与原稿不一致，请还原锁定段落并保留原顺序。", "Restore the locked lines and original order."],
  ANIMATION_COPY_LONG: ["部分解说词读不完，请缩短对应镜头的文案。", "Shorten the lines that exceed their shot duration."],
  ANIMATION_VOICE_LIMIT: ["配音已暂停，已保存的录音可直接复用。", "Recording paused. Saved takes can be reused."],
  ANIMATION_VOICE_MISSING: ["本段未收到旁白音频，请重新选择音色。", "No audio was returned for this clip. Choose a voice again."],
  ANIMATION_VOICE_REJECTED: ["配音请求被拒绝，系统会自动重新录制，已保留脚本和已完成内容。", "Voice request rejected. Recording is tried again automatically. Saved work is preserved."],
  ANIMATION_LISTEN_REQUIRED:["请先听完并确认标记的旁白，或重录有问题的镜头。","Review the flagged narration or replace the take before delivery."],
  ANIMATION_VOICE_LONG: ["这段旁白比镜头长，而镜头已锁定或影片已到最长时长，无法自动延长。请解锁该镜头或缩短这段文案。", "This narration is longer than its shot, and the shot is locked or the film is at its maximum length. Unlock the shot or shorten the line."],
  ANIMATION_VOICE_INVALID: ["模型未返回可用的 MP3 旁白或时长超过分镜。可跳过，或重新请求并按用量计费。", "Voiceover was missing, invalid or too long. Skip it, or retry as a new billable call."],
  ANIMATION_MEDIA_MISSING: ["部分素材无法加载，请检查素材或更换音轨。", "Media unavailable. Check assets or replace the track."],
  ANIMATION_AUDIO_TRACKS: ["独立音轨超过渲染容量，请改用整轨旁白或减少独立音频片段。", "Too many audio tracks. Use a single narration track or fewer audio clips."],
  ANIMATION_MEDIA_LIMIT: ["工程素材过大，请减少配图或音频。", "Media exceeds the size limit. Reduce images or audio."],
  ANIMATION_TERMS_CHANGED: ["模型或计费配置已变更，请重新确认报价。创建页请刷新后再试。", "Model or billing settings changed. Confirm the new rates or refresh the creation page."],
  PRICE_CHANGED: ["素材价格已变动，请刷新后确认。", "Price changed. Refresh and confirm."],
  INVALID_SOURCE: ["素材已失效或格式不支持。", "Unsupported or missing asset."],
  ANIMATION_INTERRUPTED: ["上一步中断了，进度已保存，系统会自动接着做。", "The last step was interrupted. Progress is saved and production continues automatically."],
  ANIMATION_INVALID_SVG: ["请使用带 viewBox 的独立 SVG，移除脚本、外链和样式标签，大小不超过 100 KB。", "Choose a standalone SVG with a viewBox, no scripts, external links or style tags, up to 100 KB."],
  ANIMATION_INVALID_FILE: ["文件未通过动画检查，请让 Agent 修复。", "The file failed validation. Ask the agent to repair it."],
  ANIMATION_USAGE_MISSING: ["模型未返回计费用量，已停止生成。请联系管理员检查通道。", "Missing billing usage. Generation stopped. Contact the administrator."],
  CREATION_NOT_ENABLED: ["当前账号暂未开通这项创作功能。", "Creation is not enabled for this account."],
  ANIMATION_NOT_CONFIGURED: ["管理员还没有配置可用的动画模型。", "No animation model has been configured yet."],
  INSUFFICIENT_CREDITS: ["积分不足，充值后可以继续。", "Not enough credits to continue."],
  ANIMATION_RUN_BUSY: ["上一步还在处理中，请稍候。", "The previous step is still running."],
  ANIMATION_APPROVAL_PENDING: ["脚本仍待确认，制作尚未开始。请稍后再次点击「确认脚本，开始制作」。", "Your script is still awaiting approval. Production has not started. Try approving it again in a moment."],
  ANIMATION_MODEL_TIMEOUT: ["上一步没有收到完整结果，进度已保存，系统会自动重试。", "The last response was incomplete. Progress is saved and the step is retried automatically."],
  ANIMATION_RETRIES_EXHAUSTED: ["这一步暂时没有成功，进度已保存，系统稍后会自动再试。", "This step has not succeeded yet. Progress is saved and it will be tried again automatically."],
  SPEECH_NETWORK_ERROR: ["配音服务暂时连接不上，进度已保存，系统稍后会自动再试。", "The voice service is unreachable. Progress is saved and the step will be tried again automatically."],
  ANIMATION_MODEL_LIMITED: ["模型通道暂时限流，进度已保存，系统稍后会自动再试。", "The provider is rate limited. Progress is saved and the step will be tried again automatically."],
  ANIMATION_MODEL_REJECTED: ["模型通道拒绝了这次请求，进度已保存，系统稍后会自动再试。持续出现请联系管理员检查通道配置。", "The provider rejected this request. Progress is saved and it will be tried again. Contact the administrator if it persists."],
  ANIMATION_MODEL_FAILED: ["模型这次没有返回结果，进度已保存，系统会自动重试。", "The model returned no result. Progress is saved and the step is retried automatically."],
  EMPTY_PROVIDER_RESULT: ["模型这次没有返回内容，进度已保存，系统会自动重试。", "The model returned nothing. Progress is saved and the step is retried automatically."],
  ANIMATION_FRAME_PENDING: ["正在定位当前帧，请稍后再发送。", "Wait for the player to reach this frame before sending."],
  ANIMATION_FRAME_REFERENCE: ["此帧不可修改。请确认版本、镜头锁定状态和素材，再在预览中重新定位。", "Frame unavailable. Check the version, shot lock and media, then seek again."],
  ANIMATION_SCENE_REFERENCE: ["请确认分镜已加载、编号与选择一致，引用的配图已保存。示例 @分镜2 @素材1 放大标题。", "Check the selected scene and saved image, then add a request, e.g. @scene2 @image1 Enlarge the title."],
  ANIMATION_OUTPUT_LIMIT: ["模型的回复超出了单次输出上限，系统会自动改用更简洁的画法重试。", "The reply exceeded the output limit. The step is retried automatically with simpler artwork."],
  ANIMATION_STEP_LIMIT: ["制作已中断，已完成的内容已保存。", "Production stopped. Finished work is saved."],
  ANIMATION_NO_PROGRESS: ["这一步多次尝试仍未成功，进度已保存，系统会换一种做法自动再试。", "This step has not succeeded after several attempts. Progress is saved and it will be tried again another way."],
  ANIMATION_AGENT_REPORTED: ["Agent 报告无法完成这次请求。", "The agent reported it could not finish this request."],
  ANIMATION_SESSION_NOT_FOUND: ["没有找到这个动画工程。", "This animation project was not found."],
  REQUEST_TIMEOUT: ["请求超时，请重试。", "The request timed out."],
};

const writingPauses={
  plan:["稿件规划暂停","Script planning paused"],
  write:["口播稿撰写暂停","Writing paused"],
  review:["口播稿审校暂停","Script review paused"],
  board:["分镜规划暂停","Storyboarding paused"],
  rebuild:["操作页面重画暂停","Page rebuilding paused"],
};
const writingReasons={
  script_length:["模型多次未能在单次输出上限内返回完整内容","The model repeatedly ran out of output space"],
  script_format:["模型返回的稿件信息不完整","The model returned incomplete script data"],
  script_board:["分镜编号或画面说明还不完整","Some shot numbers or visual directions are missing"],
  ...Object.fromEntries(["board_summary","board_summary_long","board_animation","board_animation_long","board_handoff","board_handoff_long",
    "board_style","board_style_long","board_order"].map(key=>[key,["分镜编号或画面说明还不完整","Some shot numbers or visual directions are missing"]])),
  script_numbers:["稿件中的数字还没和原文核对上","Some figures still need to be checked against the source"],
  script_evidence:["部分要点或引用还需核对","Some claims or citations need checking"],
  script_paragraphs:["段落长度、顺序或数量不符合要求","Paragraph length, order or count needs adjustment"],
  script_duration:["稿件需要调整以适配时长或配音段数","The script needs to fit the duration or voice clip limit"],
};

export function animationMessage(code, zh, usage) {
  // Older projects reported all four writing steps as artwork failures.
  const stage=usage?.writingStage;
  if (code==="ANIMATION_RETRIES_EXHAUSTED" && usage?.artPlanning && !usage.artPlanning.directed && !usage.voicePending) {
    if (stage==="board") return zh?"分镜规划已暂停。定稿已保存，继续制作会沿用这份稿件。":
      "Storyboarding paused. Resume to continue with the approved script.";
    const next=usage.artPlanning.planned+1;
    return zh?`第 ${next} 张插画规划未完成。进度已保存，继续制作会从这张开始。`:
      `Planning paused at picture ${next}. Progress is saved. Resume from this picture.`;
  }
  if (["ANIMATION_PLAN_REVIEW","ANIMATION_ART_REVIEW","ANIMATION_NO_PROGRESS"].includes(code) && Object.hasOwn(writingPauses,stage)) {
    const i=zh?0:1;
    const reason=writingReasons[usage.writingIssue]?.[i] || (zh?"多次自动修正仍未取得进展":"Automatic repairs made no further progress");
    const resume=stage==="review" ? ["初稿已保存，继续制作会从审校开始。","The draft is saved. Resume to retry the review."]
      : stage==="board" ? ["定稿已保留，可继续规划分镜。","The approved script is saved. Resume to continue storyboarding."]
        : ["可从上次保存的位置继续。","Resume from the last saved step."];
    const limit=code==="ANIMATION_NO_PROGRESS"?(zh?"已停止自动重试。":"Automatic retries stopped. "):"";
    return writingPauses[stage][i]+(zh?"，":". ")+reason+(zh?"。":". ")+limit+resume[i];
  }
  const row = MESSAGES[code];
  if (row) return row[zh ? 0 : 1];
  return zh ? "操作未完成，请稍后重试。" : "Could not finish. Please try again.";
}
