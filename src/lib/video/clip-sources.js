import {replayImages} from "./replay-scene.js";

// 操作演示镜头里的截图也是这一镜的图片素材：和其他图片一样核对归属、计入容量、随成片下发。
export function visualSources(scene) {
  return [scene,...(scene.panels || []),...(scene.layers || []),...replayImages(scene).map(imageId=>({imageId}))];
}
export function speechSlices(scene) {
  if (!scene.voiceId) return [];
  const takes=scene.takes?.length?scene.takes:[{asset:scene.voiceId,...(scene.voiceReview?{review:scene.voiceReview}:{}),start:0,offset:scene.voiceSourceOffset || 0,tempo:scene.voiceTempo || 1,gain:1,
    duration:Math.min(scene.duration-(scene.voiceOffset || 0),scene.voiceDuration || scene.duration)}];
  if (!scene.voiceFade) return takes;
  return takes.map((take,i)=>({...take,...(i===0?{fadeIn:scene.voiceFade.fadeIn}:{}),...(i===takes.length-1?{fadeOut:scene.voiceFade.fadeOut}:{})}));
}
export function referencedIds(plan) {
  return [...new Set([plan.musicAsset,plan.speechAsset,plan.illustration?.supplied?.id,...Object.values(plan.illustration?.anchors || {}),...plan.scenes.flatMap(scene=>[
    ...visualSources(scene).map(s=>s.imageId),...speechSlices(scene).map(s=>s.asset),...(scene.fx||[]).map(s=>s.asset),
  ])].filter(Boolean))];
}

// Delivery is a property of the saved film, not an authorization for another
// synthesis call. A selective re-record must not relax a full-film requirement.
export function fullNarration(usage) {
  return !usage?.waived && (usage?.fullNarration ?? Boolean(usage?.nativeVoice && !usage.voiceTargets));
}
export function narrationMissing(plan,usage) {
  if (plan?.speechAsset || usage?.waived) return false;
  const all=fullNarration(usage);
  const targets=usage?.voiceTargets;
  if (!all && !targets?.length) return false;
  if (!Array.isArray(plan?.scenes)) return true;
  const lines=plan.scenes.filter(s=>s.narration?.trim());
  if (targets?.some(id=>!lines.some(s=>s.shotId===id && s.voiceId))) return true;
  return all && (!lines.length || lines.some(s=>!s.voiceId));
}

// Counts for operations staff contain no script text or private asset IDs.
// Never infer demand from the number of requests: a paused film may still
// have several unsubmitted lines, and a retried line is not a second shot.
export function speechProgress(plan,usage) {
  if (!plan?.scenes || plan.speechAsset || !usage.nativeVoice) return undefined;
  const lines=plan.scenes.filter((s,i)=>s.narration?.trim() && !usage.reusedShots?.includes(i+1) && (!usage.voiceTargets || usage.voiceTargets.includes(s.shotId)));
  const provider=usage.sound?.voice?.provider || usage.channel;
  if (!lines.length || !provider) return undefined;
  return {provider,requested:lines.length,ready:lines.filter(s=>s.voiceId).length};
}

const listenKey=(s,t)=>JSON.stringify([s.shotId,t.asset,t.offset,t.duration,t.tempo]);
// Opt in only on newly chosen recordings. Do not invalidate previously
// released legacy projects simply because they lack review metadata.
const wholeKey=plan=>JSON.stringify(['full',plan.speechAsset,plan.speechSourceOffset || 0,plan.speechDuration,plan.speechTempo || 1]);
const identified=(s,i)=>s.shotId?s:{...s,shotId:`legacy-${i+1}`};
export function reviewedWindows(plan) {
  if (plan.speechAsset) return new Set([wholeKey(plan)]);
  return new Set(plan.scenes.flatMap((s,i)=>speechSlices(s).map(t=>listenKey(identified(s,i),t))));
}
export function speechWarnings(plan,usage) {
  if (!plan) return [];
  if (plan.speechAsset) {
    if (!plan.speechReview || usage?.heard?.includes(wholeKey(plan))) return [];
    const scene={shotId:'full-recording',title:plan.title || 'MP3',start:plan.speechStart || 0,
      duration:plan.speechDuration,narration:(plan.scenes || []).map(s=>s.narration).filter(Boolean).join(' ')};
    return [{index:1,whole:true,manual:true,scene,keys:[wholeKey(plan)]}];
  }
  return (plan.scenes || []).flatMap((row,i)=>{
    const s=identified(row,i);
    const takes=speechSlices(s);
    // Only a take the review actually heard as different is marked. A review
    // service that did not answer, or a take reused from an audition, says
    // nothing about the recording and is not the viewer's job to make up for.
    const suspect=t=>t.review?.pauseIssue || t.review?.status==='review' && t.review.reason!=='audition';
    const warnings=takes.filter(t=>suspect(t) && !usage?.heard?.includes(listenKey(s,t)));
    return warnings.length?[{index:i+1,scene:s,keys:warnings.map(t=>listenKey(s,t)),
      pauseIssue:warnings.some(t=>t.review.pauseIssue),manual:warnings.some(t=>t.review.reason==='manual'),audition:warnings.some(t=>t.review.reason==='audition'),unavailable:warnings.some(t=>t.review.status==='unavailable'),tail:warnings.some(t=>t.review.tail)}]:[];
  });
}
