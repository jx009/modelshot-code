// 动画模块的错误码文案：[中文, English]。未收录的错误码原样带出，便于排查。
const MESSAGES = {
  ANIMATION_NOT_CONFIGURED: ["管理员还没有配置可用的动画模型。", "No animation model has been configured yet."],
  INSUFFICIENT_CREDITS: ["积分不足，充值后可以继续。", "Not enough credits to continue."],
  ANIMATION_RUN_BUSY: ["上一步还在处理中，请稍候。", "The previous step is still running."],
  ANIMATION_MODEL_FAILED: ["模型调用失败，可以重试这一步。", "The model call failed. You can retry this step."],
  EMPTY_PROVIDER_RESULT: ["模型没有返回内容，可以重试这一步。", "The model returned nothing. You can retry this step."],
  ANIMATION_STEP_LIMIT: ["这一版已达到步数上限，发送新的修改要求可以继续。", "This version reached its step limit. Send a new request to continue."],
  ANIMATION_AGENT_REPORTED: ["Agent 报告无法完成这次请求。", "The agent reported it could not finish this request."],
  ANIMATION_SESSION_NOT_FOUND: ["没有找到这个动画工程。", "This animation project was not found."],
  REQUEST_TIMEOUT: ["请求超时，请重试。", "The request timed out."],
};

export function animationMessage(code, zh) {
  const row = MESSAGES[code];
  if (row) return row[zh ? 0 : 1];
  return zh ? `操作失败（${code || "UNKNOWN"}）` : `Request failed (${code || "UNKNOWN"})`;
}
