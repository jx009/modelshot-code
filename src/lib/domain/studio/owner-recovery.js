import {AppError} from "../../http.js";

// What an operator may do to restart someone else's film. Each step is one of
// the owner's own controls, so the owner's balance, voice and revision guards
// still decide whether it runs. The one thing done on the owner's behalf is
// accepting the current quote. A choice only the owner can make stays refused.
export function recoveryStep(run,quote,shots) {
  const usage=run.tokenUsage || {};
  if (!["paused","failed"].includes(run.status) || run.lockedUntil>new Date()) throw new AppError("ANIMATION_RUN_BUSY",409);
  if (usage.timing) throw new AppError("ANIMATION_VOICE_LONG",409);
  if (run.pendingEdit || (usage.operation==="productionEdit" && !run.eventSequence)) throw new AppError("ANIMATION_EDIT_PENDING",409);
  // Any control retires a lease whose holder disappeared, then returns.
  if (run.status==="paused" && run.lockedUntil) return {action:"resume",data:{}};
  if (run.status==="paused" && usage.pendingSettlement) return {action:"settle",data:{}};
  // A failed film and a finished partial fill have no step to continue. Their
  // recovery is the owner's own: draw every shot that is still missing.
  if (run.status==="failed" || usage.awaitingShots) {
    if (!shots.length) throw new AppError("ANIMATION_REVISION_STALE",409);
    return {action:"fillShots",data:{...quote,shotIds:shots},done:true};
  }
  // A voice-only pass keeps its director and never takes a new quote.
  if (usage.operation==="revoice") return {action:"resume",data:{},done:true};
  if (usage.terms!==quote.terms) return {action:"director",data:quote};
  return {action:"resume",data:{terms:quote.terms},done:true};
}
