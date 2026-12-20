"use client";

import {useState} from "react";
import {AudioLines,Clapperboard,Layers} from "lucide-react";
import Modal from "@/components/ui/Modal";
import {canReviseLine} from "@/lib/video/production-revision";
import {proposedCopy} from "@/lib/video/edit-intent";
import {spokenSeconds} from "@/lib/video/manuscript";
import {offerTerms,speechQuote,speechTotal} from "@/lib/video/speech-selection";
import {voiceOptions} from "./VoicePicker";
import {animationMessage} from "./messages";
import "./chat-shot-edit.css";

export default function ChatShotEdit({intent,file,run,zh,catalog,director,busy,error,close,submit}) {
  const t=(cn,en)=>zh?cn:en;
  const [index,locate]=useState(intent.index || 0);
  const [choice,choose]=useState(intent.scope);
  const [draft,edit]=useState(null);
  const [direction,describe]=useState(null);
  const [picked,pick]=useState(null);
  const [confirmed,confirm]=useState(false);
  const scene=file.scenes[index-1];
  const original=scene?.narration?.trim() || "";
  const text=draft ?? (scene?proposedCopy(scene,intent):"");
  const visual=choice==="visual";
  const redraw=choice==="both";
  const speech=choice && !visual;
  const revision=redraw || speech && scene?.verbatim;
  const allowed=scene?.ready && !scene.locked && (!speech || canReviseLine(scene,file,{recordingEnabled:true},true));
  const options=voiceOptions(catalog?.voices,zh);
  const current=scene?.speaker || run.usage.recording;
  const prior=options.find(v=>v.p.provider===current?.provider && v.id===current?.id);
  const selected=picked==null?prior:options.find(v=>v.key===picked);
  const voice=selected && {mode:"library",id:selected.id,provider:selected.p.provider,...offerTerms(selected.p),
    ...(prior===selected && selected.p.speed && current.speed?{speed:current.speed}:{})};
  const description=direction ?? (intent.visual || (redraw?scene?.description:intent.prompt) || "");
  const invalid=speech && (!text.trim() || text.trim()===original || text.length>400 ||
    revision && (!voice || !director || scene?.verbatim && !confirmed || Array.from(text.trim()).length>(selected?.p.textLimit || 400)));
  const title=intent.operation==="replace"?t("要修改哪些内容？","What should change?"):t("这句话加在哪里？","Where should the edit go?");
  return <Modal className="ad-confirm an-revision-dialog vs-chat-edit" label={title} onClose={()=>{if (!busy) close();}}>
    <h2>{title}</h2>
    <fieldset className="grid gap-3 my-3" disabled={busy}>
      {intent.index?<p>{t("第 "+index+" 镜","Shot "+index)} · {scene?.title}</p>:
        <label>{t("选择一个镜头","Choose a shot")}<select value={index} onChange={e=>{locate(Number(e.target.value));edit(null);pick(null);confirm(false);describe(null);}}>
          <option value={0}>{t("请选择镜头","Choose a shot")}</option>
          {file.scenes.map(s=><option key={s.shotId} disabled={!s.ready || s.locked} value={s.index}>{s.index} · {s.title}</option>)}
        </select></label>}
      <div className="vs-chat-edit-choices" role="group" aria-label={t("修改范围","Scope")}>
        {[["voice",AudioLines,t("只改旁白","Narration")],["visual",Clapperboard,t("只改画面","Visuals")],["both",Layers,t("声画一起改","Both")]].map(([key,Icon,label])=>
          <button key={key} type="button" aria-pressed={choice===key} onClick={()=>{choose(key);describe(null);}}><Icon size={16}/>{label}</button>)}
      </div>
      {!choice && <p>{t("先选择修改范围。改旁白会同步更新这一镜的字幕。","Choose a scope. Narration changes update this shot’s captions.")}</p>}
      {scene && !allowed && <p role="alert">{file.speechAsset?t("视频使用整轨录音，无法单独重录这一镜。","This film uses one full-length recording."):t("请先解除镜头、旁白或字幕锁定。","Unlock the shot, narration or captions first.")}</p>}
      {scene && allowed && speech && <>
        <p>{t("原旁白","Original")} · {original || t("无","None")}</p>
        {intent.find && draft==null && text===original && <p role="alert">{t("未能唯一定位「"+intent.find+"」，请在下方直接改稿。","Could not locate a unique match for “"+intent.find+"”. Edit the text below.")}</p>}
        <label>{t("修改后的完整旁白","Revised narration")}<textarea rows={4} value={text} maxLength={400} onChange={e=>edit(e.target.value)}/></label>
        {text.length>400?<p role="alert">{t("合并后超过 400 字，请精简。","Shorten the combined line to 400 characters.")}</p>:
          !text.trim() || text.trim()===original?<p>{t("请输入想让配音读出的完整内容。","Enter the revised wording to be spoken.")}</p>:
          <p>{t("预计口播 ","Estimated speech ")}{Math.ceil(spokenSeconds(text))}s · {t("重录本镜并同步字幕，保留原版。","Re-record this shot and align captions. The original is kept.")}</p>}
        {scene.subtitles?.length>0 && !scene.autoCuts && <p>{t("这会替换本镜的手动字幕。","This replaces manually edited captions for this shot.")}</p>}
        {scene.verbatim && <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{t("确认修订本段锁定原稿，初稿保留","Revise this locked passage and retain the original")}</label>}
        {revision && <>
          <label>{t("本镜音色","Voice for this shot")}<select value={selected?.key || ""} onChange={e=>pick(e.target.value)}>
            <option value="">{t("选择音色","Choose a voice")}</option>
            {options.map(v=><option key={v.key} value={v.key}>{v.label}{v===prior?t(" · 原音色"," · current"):""}</option>)}
          </select></label>
          {!director && <p role="alert">{t("请先选择可用的导演模型。","Select an available director first.")}</p>}
          {voice && <p>{t("配音","Speech")} · {speechQuote(voice,speechTotal(voice,[{narration:text}]),zh)}</p>}
          {selected && Array.from(text.trim()).length>(selected.p.textLimit || 400) && <p role="alert">{t("超过音色字数限制，请精简或换音色。","Shorten the text or choose another voice.")}</p>}
        </>}
      </>}
      {scene && allowed && (visual || redraw) && <label>{visual?t("画面修改要求","Visual change"):t("按新旁白重绘本镜，可补充画面要求","Redraw to match the new narration. Adjust visual direction below.")}
        <textarea rows={3} value={description} maxLength={visual?2000:500} onChange={e=>describe(e.target.value)}/></label>}
    </fieldset>
    {revision && <p>{t("先保存修订。核对本镜费用并确认后才开始制作。","Save for review. Production starts only after confirming the cost.")}</p>}
    {error && <p role="alert">{animationMessage(error,zh)}</p>}
    <footer><button type="button" disabled={busy} onClick={close}>{t("返回","Back")}</button>
      <button type="button" disabled={busy || !choice || !allowed || !!invalid || (visual || redraw) && (!description.trim() || description.trim().length>(visual?2000:500))}
        onClick={()=>submit({scene,choice,text:text.trim(),voice,description:description.trim(),initialVoice:prior?.key})}>
        {visual?t("核对画面与费用","Review visual cost"):revision?t("保存修订","Save for review"):t("试听并核价","Review voice & cost")}</button></footer>
  </Modal>;
}
