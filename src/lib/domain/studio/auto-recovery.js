import { clearRetries, artPlanAttempts, recoveryDelay } from "./animation-recovery.js";

// An approved plan must end in a film. These stops come from the platform,
// its model or its providers, never from the author, so the platform resumes
// them itself. A stop that needs the author's money or voice is not listed.
const SYSTEM = new Set([
  "ANIMATION_INTERRUPTED","ANIMATION_RETRIES_EXHAUSTED","ANIMATION_NO_PROGRESS",
  "ANIMATION_MODEL_FAILED","ANIMATION_MODEL_TIMEOUT","ANIMATION_MODEL_LIMITED","ANIMATION_OUTPUT_LIMIT",
  "EMPTY_PROVIDER_RESULT","ANIMATION_RENDER_UNAVAILABLE","ANIMATION_RENDER_BUSY",
  "ILLUSTRATION_FAILED","ILLUSTRATION_PENDING","ILLUSTRATION_OFFLINE","ILLUSTRATION_PLAN_INCOMPLETE","WORKER_UNAVAILABLE",
  "SPEECH_BUSY","SPEECH_NETWORK_ERROR","ANIMATION_VOICE_MISSING","VOICE_RESULT_INVALID",
  "ANIMATION_MODEL_REJECTED","ANIMATION_NOT_CONFIGURED","ANIMATION_USAGE_MISSING",
  // The voice service refusing a request, running out of its daily capacity
  // or not being set up is the platform's to sort out. The author can do
  // nothing about any of them, so the recording is tried again later.
  "VOICE_PROVIDER_REJECTED","ANIMATION_VOICE_REJECTED","SPEECH_QUOTA","VOICE_NOT_CONFIGURED",
  // A take far larger than any approved line can produce is a faulty answer
  // from the voice service, so it is recorded again.
  "VOICE_RESULT_TOO_LARGE",
]);
export const systemStop = code => SYSTEM.has(code);

// The same reset a click on Resume used to apply, scheduled on the durable
// queue instead. The delay grows while nothing is saved and starts over after
// the next saved result, see settledRecovery.
export function autoResume(usage, code, now=Date.now()) {
  if (!usage || !systemStop(code)) return null;
  const count=usage.autoResume?.count || 0;
  const next=clearRetries(usage);
  if (code==="ANIMATION_RETRIES_EXHAUSTED" && artPlanAttempts(usage)) next.artOrder={...next.artOrder,focusNext:true};
  next.stepAttempts=0;
  next.lostAttempts=0;
  next.stalled=0;
  next.rejections=0;
  if (code==="ILLUSTRATION_FAILED" && next.artOrder?.failed) {
    const {failed,attempts={},...order}=next.artOrder;
    const tried={...attempts};
    for (const key of failed) tried[key]=(tried[key] || 0)+1;
    next.artOrder={...order,attempts:tried};
  }
  if (next.visualRecovery) {
    // Do not resend the large scene that already used up this shot's requests.
    next.visualRecovery={...next.visualRecovery,turns:0,afterRead:false,
      omitReference:!!next.visualRecovery.omitReference || code==="ANIMATION_RETRIES_EXHAUSTED"};
  }
  // A closed page must not strand the film. A copy suggestion stays with the
  // page that asked for it.
  if (!next.copyRequest && process.env.ANIMATION_BACKGROUND_DISABLED!=="true") next.background=true;
  next.autoResume={count:count+1,code,at:now};
  next.retryAt=now+recoveryDelay(count);
  return next;
}

// A saved result ends the current streak, so the next failure starts with a
// short delay again.
export function settledRecovery(usage, saved) {
  if (!saved || !usage?.autoResume) return usage;
  const next={...usage};
  delete next.autoResume;
  return next;
}
