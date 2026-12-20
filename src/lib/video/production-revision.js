import {reviseManuscript,sourceText} from "./manuscript.js";

// Both the paused-version confirmation and server write derive their impact
// from the latest settled shot, not the shot displayed when the dialog opened.
export function revisionImpact(shots,edit,previous={}) {
  const target=shots.find(s=>s.shotId===edit.shotId);
  if (!target || target.locked || target.description!==edit.base) return null;
  const source=edit.original;
  if (source && (source.title!==target.title || source.narration!==(target.narration || '') ||
      source.transition!==(target.transition || 'cut') || source.composition!==(target.composition || 'auto'))) return null;
  const redraw=new Set(edit.redraw || []);
  const retakes=shots.filter(s=>redraw.has(s.shotId));
  if (redraw.size && (!redraw.has(target.shotId) || retakes.length!==redraw.size || retakes.some(s=>!s.ready || s.locked))) return null;
  const narration=target.sourcePart && edit.narration===target.narration?.trim()
    ? target.narration : edit.narration ?? target.narration ?? '';
  const title=edit.title ?? target.title;
  const transition=edit.transition ?? target.transition ?? 'cut';
  const composition=edit.composition ?? target.composition ?? 'auto';
  if (redraw.size && (edit.original || edit.description!==target.description || edit.narration!=null || edit.title!=null || edit.transition!=null || edit.composition!=null)) return null;
  const speech=narration!==(target.narration || '');
  if (speech && target.verbatim && !edit.reviseSource) return null;
  const visual=(edit.retake?edit.retake.visual:speech && !!target.sourcePart) || edit.description!==target.description || title!==target.title || composition!==(target.composition || 'auto');
  if (!redraw.size && !visual && !speech && transition===(target.transition || 'cut')) return null;
  const pending=shots.filter(s=>!s.ready || redraw.has(s.shotId) || visual && target.shotId===s.shotId || previous.pendingVisuals?.includes(s.index)).map(s=>s.index);
  // A chat correction authorizes a quote for one shot only. Missing voice
  // clips elsewhere in a finished project do not expand that scope.
  if (edit.retake && (!source || !target.ready || !speech || !narration.trim() || redraw.size ||
      title!==target.title || transition!==(target.transition || "cut") || composition!==(target.composition || "auto") ||
      pending.some(index=>index!==target.index) || visual!==edit.retake.visual)) return null;
  const missing=edit.retake?[target]:previous.recordingEnabled && !previous.waived?shots.filter(s=>s.shotId===target.shotId?narration.trim() && (speech || !s.voiceId):s.narration?.trim() && !s.voiceId):[];
  return {target,description:edit.description,retakes:retakes.map(s=>s.index),pending,missing:missing.map(s=>s.index),speech,visual,narration,title,transition,composition};
}

// A delivery obligation can survive a restore or manual edit. It is not a
// license to discard the recording or start another paid synthesis.
export function canReviseLine(shot,plan,usage,reviseSource=false) {
  return !!plan && (!shot.verbatim || reviseSource) && !shot.locked && !shot.captionsLocked && !plan.speechAsset && !usage.waived &&
    (usage.recordingEnabled || (!shot.voiceId && !usage.fullNarration)) &&
    !plan.locks?.some(key=>key==='voice' || key==='text');
}

export function revisionWork({pending,missing}) {
  const voicePending=missing.length>0;
  return {voicePending,voiceLead:voicePending && pending.length>0,
    ...(pending.length?{onlyScene:pending}:{}),written:!pending.length};
}

export function applyRevision(plan,impact,edit) {
  if (impact.retakes?.length) return;
  const scene=plan.scenes[impact.target.index-1];
  Object.assign(scene,{title:impact.title,description:edit.description,transition:impact.transition});
  if (impact.visual || impact.speech) {
    delete scene.sources;
    delete scene.beat;
    delete scene.focusPhrase;
  }
  if (impact.visual) for (const key of ['handoff','layout','animation','imagePlan','acceptance']) delete scene[key];
  if (impact.speech || impact.visual) delete scene.waypoints;
  if (impact.composition==='auto') delete scene.composition;
  else scene.composition=impact.composition;
  if (impact.speech) {
    delete scene.sourceParts;
    if (scene.verbatim) {
      const updated=reviseManuscript(plan.manuscript,scene,impact.narration);
      if (!edit.reviseSource || !updated) throw new Error("Cannot revise this manuscript range");
      plan.manuscript=updated;
      scene.narration=sourceText(updated,updated.parts[scene.sourcePart-1]);
    } else scene.narration=impact.narration;
    for (const key of ['voiceId','voiceTempo','speaker','voiceReview','voiceTiming','voiceDuration','voiceSourceOffset','voiceOffset','voiceFade','takes','subtitles','autoCuts','alignPending']) delete scene[key];
  }
}

export function pendingVisuals(usage) {
  // Frame edits and legacy single-shot requests copy the old drawing into
  // the new run before the first write. It is not the requested revision.
  if (Number.isSafeInteger(usage?.onlyScene) && usage.onlyScene > 0 && usage.operation === "shot") {
    return usage.written || usage.revised?.includes(usage.onlyScene) ? [] : [usage.onlyScene];
  }
  if (!Array.isArray(usage?.onlyScene)) return [];
  return [...usage.onlyScene.filter(i=>!usage.revised?.includes(i)),...(usage.deferredVisuals || [])];
}

// Work from settled storyboard identities, never from a position supplied by the client.
// A pending retake may still have its old file. It cannot be silently marked finished.
export function fillableShots(run,file) {
  if (file?.mode!=="scenes" || !["paused","failed","cancelled"].includes(run?.status) || run.busy || run.pendingEdit) return [];
  const usage=run.usage;
  if (usage.pendingCost || usage.timing || ["revoice","nativeBackfill"].includes(usage.operation) ||
      (usage.scoped && !["productionEdit","fillShots"].includes(usage.operation))) return [];
  return file.scenes.filter(s=>!s.locked && (!s.ready || usage.pendingVisuals?.includes(s.index)));
}

export function fillWork(run,file,shotIds) {
  const selected=new Set(shotIds);
  const onlyScene=fillableShots(run,file).filter(s=>selected.has(s.shotId)).map(s=>s.index);
  if (!onlyScene.length || onlyScene.length!==shotIds.length || selected.size!==shotIds.length) return null;
  const deferredVisuals=file.scenes.filter(s=>!selected.has(s.shotId) &&
    (!s.ready || run.usage.pendingVisuals?.includes(s.index))).map(s=>s.index);
  return {operation:"fillShots",onlyScene,deferredVisuals,nativeVoice:false,voicePending:false,voiceLead:false};
}
