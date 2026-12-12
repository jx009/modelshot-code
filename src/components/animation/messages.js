// 动画模块的错误码文案：[中文, English]。未收录的错误码原样带出，便于排查。
const MESSAGES = {
  ANIMATION_STOCK_FAILED: ["图片搜索暂时不可用，请稍后重试。", "Photo search is temporarily unavailable."],
  ANIMATION_CANCELLED: ["本轮已结束，可以发送新指令。", "Run ended. Send a new instruction to continue."],
  ANIMATION_RENDER_UNAVAILABLE: ["渲染服务繁忙或不可用，请稍后重试。", "Renderer busy or unavailable. Try again later."],
  ANIMATION_VOICE_LIMIT: ["本版步数不足以生成剩余旁白。可保留已有声音并完成。", "Not enough steps for narration. Finish with existing audio."],
  ANIMATION_VOICE_INVALID: ["模型未返回可用的 MP3 旁白或时长超过分镜。可跳过，或重新请求并按用量计费。", "Voiceover was missing, invalid or too long. Skip it, or retry as a new billable call."],
  ANIMATION_MEDIA_MISSING: ["部分素材无法加载，请检查素材或更换音轨。", "Media unavailable. Check assets or replace the track."],
  ANIMATION_MEDIA_LIMIT: ["工程素材过大，请减少配图或音频。", "Media exceeds the size limit. Reduce images or audio."],
  ANIMATION_TERMS_CHANGED: ["模型或计费配置已变更，请重新确认报价。创建页请刷新后再试。", "Model or billing settings changed. Confirm the new rates or refresh the creation page."],
  PRICE_CHANGED: ["素材价格已变动，请刷新后确认。", "Price changed. Refresh and confirm."],
  INVALID_SOURCE: ["素材已失效或格式不支持。", "Unsupported or missing asset."],
  ANIMATION_INTERRUPTED: ["上次请求中断，结果未知。请确认后继续。", "The previous request was interrupted. Confirm to resume."],
  ANIMATION_INVALID_SVG: ["请使用带 viewBox 的独立 SVG，移除脚本、外链和样式标签，大小不超过 100 KB。", "Choose a standalone SVG with a viewBox, no scripts, external links or style tags, up to 100 KB."],
  ANIMATION_INVALID_FILE: ["文件未通过动画检查，请让 Agent 修复。", "The file failed validation. Ask the agent to repair it."],
  ANIMATION_USAGE_MISSING: ["模型未返回计费用量，已停止生成。请联系管理员检查通道。", "Missing billing usage. Generation stopped. Contact the administrator."],
  CREATION_NOT_ENABLED: ["当前账号暂未开通这项创作功能。", "Creation is not enabled for this account."],
  ANIMATION_NOT_CONFIGURED: ["管理员还没有配置可用的动画模型。", "No animation model has been configured yet."],
  INSUFFICIENT_CREDITS: ["积分不足，充值后可以继续。", "Not enough credits to continue."],
  ANIMATION_RUN_BUSY: ["上一步还在处理中，请稍候。", "The previous step is still running."],
  ANIMATION_MODEL_TIMEOUT: ["模型响应超时，已暂停。上一步结果未知，继续会重新请求并按用量计费。", "Response timed out. The last result is unknown. Resuming makes a new billable request."],
  ANIMATION_MODEL_LIMITED: ["模型通道限流或额度不足，已暂停。请稍后继续或联系管理员。", "Provider rate or quota limit reached. Resume later or contact the administrator."],
  ANIMATION_MODEL_REJECTED: ["模型通道拒绝了请求，已暂停。请联系管理员检查模型与工具调用配置。", "The provider rejected this request. Ask the administrator to check the model and tool settings."],
  ANIMATION_MODEL_FAILED: ["模型调用失败，可以重试这一步。", "The model call failed. You can retry this step."],
  EMPTY_PROVIDER_RESULT: ["模型没有返回内容，可以重试这一步。", "The model returned nothing. You can retry this step."],
  ANIMATION_SCENE_REFERENCE: ["请确认分镜已加载、编号与选择一致，引用的配图已保存。示例 @分镜2 @素材1 放大标题。", "Check the selected scene and saved image, then add a request, e.g. @scene2 @image1 Enlarge the title."],
  ANIMATION_OUTPUT_LIMIT: ["模型连续两次超出输出上限，已暂停。继续将尝试简化并按实际用量计费。", "Two consecutive responses were truncated. Resume to retry with simpler artwork and token billing."],
  ANIMATION_STEP_LIMIT: ["这一版已达到步数上限，发送新的修改要求可以继续。", "This version reached its step limit. Send a new request to continue."],
  ANIMATION_AGENT_REPORTED: ["Agent 报告无法完成这次请求。", "The agent reported it could not finish this request."],
  ANIMATION_SESSION_NOT_FOUND: ["没有找到这个动画工程。", "This animation project was not found."],
  REQUEST_TIMEOUT: ["请求超时，请重试。", "The request timed out."],
};

export function animationMessage(code, zh) {
  const row = MESSAGES[code];
  if (row) return row[zh ? 0 : 1];
  return zh ? "操作未完成，请稍后重试。" : "Could not finish. Please try again.";
}
