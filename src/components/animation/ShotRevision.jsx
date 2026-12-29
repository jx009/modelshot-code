"use client";

import {requestKey} from "@/lib/client-api";
import {revisionImpact} from "@/lib/video/production-revision";
import {compositions} from "@/lib/video/shot-composition";
import {SHOT_TEXT_LIMIT} from "@/lib/video/shot-plan";
import {narrationFits} from "@/lib/video/animation-director";
import {speechTotal,speechQuote} from "@/lib/video/speech-selection";
import Modal from "@/components/ui/Modal";
import {Choice} from "./DirectorControls";
import {animationMessage} from "./messages";

export function ShotRevision({draft,update,close,save,zh,busy,error}) {
  const t=(cn,en)=>zh?cn:en;
  const title=t(`修订第 ${draft.index} 镜`,`Revise shot ${draft.index}`);
  const nonce=draft.nonce;
  const {original,shotId,base,transition,composition}=draft;
  const changes={nonce,shotId,base,original,description:draft.description.trim(),title:draft.title.trim(),narration:draft.narration.trim(),transition,composition};
  const spoken=original.narration.trim()!==changes.narration;
  if (draft.verbatim && spoken && draft.reviseSource) changes.reviseSource=true;
  const changed=spoken || changes.description!==base || changes.title!==original.title || transition!==original.transition || composition!==original.composition;
  const field=(key,value)=>update({...draft,[key]:value,nonce:requestKey()});
  return <Modal label={title} className="ad-confirm an-revision-dialog" onClose={()=>{if(!busy)close();}}>
    <h2>{title} · {draft.duration}s</h2>
    <fieldset disabled={busy} className="grid gap-3 my-3">
      <label>{t("镜头标题","Shot title")}<input type="text" maxLength={80} value={draft.title} onChange={e=>field("title",e.target.value)}/></label>
      <div className="an-shot-tools">
        <Choice zh={zh} aria-label={t("构图","Composition")} value={composition} onChange={e=>field("composition",e.target.value)}>
          <option value="auto">{t("自动构图","Auto layout")}</option>
          {compositions.map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
        </Choice>
        <Choice zh={zh} aria-label={t("转场","Transition")} value={transition} onChange={e=>field("transition",e.target.value)}>
          <option value="cut">{t("切入","Cut")}</option><option value="fade">{t("淡入","Fade")}</option><option value="slide">{t("滑入","Slide")}</option>
        </Choice>
      </div>
      <label>{t("画面和运镜","Visual direction")}<textarea rows={4} maxLength={SHOT_TEXT_LIMIT} value={draft.description} onChange={e=>field("description",e.target.value)}/></label>
      {draft.verbatim && draft.canChangeLine && <label>
        <input type="checkbox" checked={!!draft.reviseSource} onChange={event=>update({...draft,reviseSource:event.target.checked,narration:original.narration,nonce:requestKey()})}/>
        {t("修订本段原稿并另存新版，保留初稿","Revise this source passage in a new version and retain the original")}
      </label>}
      {draft.canChangeLine && (!draft.verbatim || draft.reviseSource)?<label>{draft.spoken?t("朗读稿与自动字幕","Narration and automatic captions"):t("字幕稿","Caption script")}
        <textarea rows={3} maxLength={400} value={draft.narration} onChange={e=>field("narration",e.target.value)}/>
      </label>:<p>{t("保留现有文稿，仅调整画面。","Keep the existing wording while editing visuals.")}</p>}
      {spoken && draft.spoken && !narrationFits(changes.narration,draft.duration) && <p>{t("文稿可能超时，建议精简。不会截掉尾音。","This may overrun the shot. Consider shortening the script.")}</p>}
    </fieldset>
    <p>{t("保存修订会暂停后续制作。在途结果按原版本结算，等保存完毕后再确认应用。","Saving pauses further work. In-flight results settle in the original version before you decide.")}</p>
    {spoken && <p>{t("本镜字幕会跟随新稿。需要重录时会先列出范围和费用，原录音保留在旧版。","Captions will follow this script. Review the scope and cost before recording. Old audio stays in the original version.")}</p>}
    {error && <p role="alert">{animationMessage(error,zh)}</p>}
    <footer><button type="button" disabled={busy} onClick={close}>{t("返回","Back")}</button>
      <button type="button" disabled={busy || !changed || !changes.title || !changes.description || (spoken && !changes.narration)} onClick={()=>save(changes)}>{t("保存修订并暂停","Save & pause")}</button></footer>
  </Modal>;
}

export function PendingRevision({run,file,resolve,busy,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const edit=run.pendingEdit;
  const impact=revisionImpact(file?.scenes || [],edit,run.usage);
  const waiting=busy || run.busy || !!run.usage.pendingCost;
  const speaker=edit.retake?.voice || run.usage.recording;
  const missing=impact?.missing.map(i=>i===impact.target.index?{narration:impact.narration}:file.scenes[i-1]) || [];
  const calls=impact && (impact.pending.length || missing.length);
  return <div className="an-script-note">
    <strong>{impact?.retakes.length?t(`第 ${impact.retakes.join("、")} 镜 · 已选择重绘`,`Shots ${impact.retakes.join(", ")} · redraw selected`):t(`第 ${edit.index} 镜 · 修订已保存`,`Shot ${edit.index} · revision saved`)}</strong>
    {run.busy?<p role="status">{t("等待在途请求结束…","Waiting for the current call…")}</p>:impact?<>
      {impact.retakes.length?<p>{t("仅重绘选中镜头，并继续未完成的制作。已录旁白、原乐谱和字幕不变。","Redraw selected shots and finish pending work. Recorded speech, existing score and captions stay intact.")}</p>:<p>{impact.title} · {impact.description}</p>}
      {impact.speech && <><p>{t("原稿：","Before: ")}{impact.target.narration}</p><p>{t("新稿：","After: ")}{impact.narration}</p></>}
      {impact.transition!==(impact.target.transition || 'cut') && <p>{t("新转场：","New transition: ")}{impact.transition}</p>}
      <p>{impact.pending.length?t(`制作画面：第 ${impact.pending.join("、")} 镜，其余画面不变。`,`Draw shots ${impact.pending.join(", ")} only.`):t("保留全部原画面。","Keep all artwork.")}</p>
      <p>{missing.length?t(`录制旁白：第 ${impact.missing.join("、")} 镜。`,`Record shots ${impact.missing.join(", ")}. `):t("保留已有录音，不重新配音。","Keep all saved speech without re-recording.")}
        {!!missing.length && (speaker?t("配音","Speech · ")+speechQuote(speaker,speechTotal(speaker,missing),zh):t("按当前模型实际用量计费。","Token pricing applies."))}</p>
      <p>{calls?t("先保存为暂停的新版，不自动扣费。恢复前确认费用。","Save a paused version. Review costs before resuming."):t("只更新本地编排，另存新版，0 积分。","Only the arrangement changes. Save as a new version for free.")}</p>
    </>:file?<p role="alert">{animationMessage("ANIMATION_REVISION_STALE",zh)}</p>:null}
    {run.usage.pendingCost>0?<p>{t("先结算已返回的结果，修订会保留。","Release the held result first. The revision is saved.")}</p>:run.usage.timing?<p>{t("先处理超长录音，再核对本次修订。","Resolve the long recording before applying changes.")}</p>:null}
    <div className="an-shot-tools">
      <button type="button" disabled={waiting} onClick={()=>resolve(false)}>{t("不应用修订","Discard revision")}</button>
      <button type="button" disabled={waiting || !!run.usage.timing || !impact || !["paused","completed","waiting_input","failed"].includes(run.status)} onClick={()=>resolve(true)}>{t("应用到新版","Apply to new version")}</button>
    </div>
  </div>;
}
