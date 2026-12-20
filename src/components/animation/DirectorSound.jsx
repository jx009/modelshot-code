"use client";
import StudioAudio from "./StudioAudio";
import {audioNameHeader} from "@/lib/video/audio-profile";
import PersonalVoices from "./PersonalVoices";
import {SpeakerList} from "../video/LauncherVoices";
import AuditionHistory from "./AuditionHistory";
import LoopPicker from "./LoopPicker";
import MusicBrowser,{songTitle} from "./MusicBrowser";
import RecordingFit from "./RecordingFit";
import { musicChoices } from "@/lib/video/audio-library";
import {scoreLabel,scoreStyleIds} from "@/lib/video/score-styles";
import { DEFAULT_VOICE_SAMPLE, speechReady, rateLabel, speechCredits,offerTerms,speechQuote } from "@/lib/video/speech-selection";
import { Choice, useDecision } from "./DirectorControls";

import { useEffect, useRef, useState } from "react";
import { Captions, Headphones, Mic, Music, Upload } from "lucide-react";
import { api, requestKey } from "@/lib/client-api";
import { generatedSpeech } from "@/lib/video/animation-director";
import { animationMessage } from "./messages";

const assetUrl = id => `/api/assets/${encodeURIComponent(id)}`;

export default function DirectorSound({ refresh,panel, prompt,intent,onAudition,duration,extend,automatic,sampleText,sound, patch, zh, disabled, model, library:offers = [], plan, guest, onBusy, clipCount }) {
  const [ask,decision] = useDecision(zh);
  const t = (cn,en) => zh ? cn : en;
  const [tracks,setTracks] = useState([]), [busy,setBusy] = useState(false), [error,setError] = useState("");
  const [samples,setSamples] = useState(() => new Map());
  const requests = useRef(new Map()), container = useRef(null);
  const voice = sound.voice;
  const showVoice=!panel || panel==="voice",showMusic=!panel || panel==="music";
  const showEffects=!panel || panel==="effects",showCaptions=!panel || panel==="captions";
  useEffect(()=>{
    const node=container.current;
    return ()=>{for (const audio of node.querySelectorAll("audio")) audio.pause();};
  },[panel]);
  const library=offers.map(p=>({...p,voices:p.voices.map((v,i)=>v.label && v.label!==v.id?v:
    {...v,label:t(`音色 ${i+1}`,`Voice ${i+1}`)})}));
  const options = [
    { label:t("默认旁白", "Default voice"), value:{ mode:"auto" } },
    ...library.flatMap(p=>p.voices.map(item=>({label:item.personal?t("我的 · ","My · ")+item.label:item.label,value:{mode:"library",provider:p.provider,id:item.id,...offerTerms(p)}}))),
    { label:t("无人声", "No speech"), value:{ mode:"off" } },
  ];
  const index = automatic ? 0 : options.findIndex(({ value }) => voice.mode === value.mode && value.id === voice.id && value.provider === voice.provider && value.quote === voice.quote);
  const provider=library.find(p=>p.provider===voice.provider);
  const speaker=provider?.voices.find(v=>v.id===voice.id);
  const available=speechReady(voice,model,library);
  const text=Array.from(sampleText?.trim() || "").slice(0,Math.min(120,provider?.textLimit || 120)).join("") || undefined;
  const current = JSON.stringify([voice,zh,text]);
  const sample = samples.get(current);
  const choices=musicChoices(zh,tracks);
  const song = sound.music === "library" ? choices.find(track => track.id === sound.trackId) : null;
  const spoken = generatedSpeech(sound);
  const count = clipCount ?? plan?.scenes.filter(scene => scene.narration).length;
  useEffect(() => {
    if (guest) return;
    const controller = new AbortController();
    api("/api/video/music",{ signal:controller.signal }).then(data => setTracks(data.tracks)).catch(() => {});
    return () => controller.abort();
  },[guest]);
  async function perform(task) {
    if (disabled || busy) return;
    setBusy(true); onBusy(true); setError("");
    try { await task(); }
    catch (failure) { setError(animationMessage(failure.code || failure.message,zh)); }
    finally { setBusy(false); onBusy(false); }
  }
  async function upload(file, forSpeech) {
    if (!file) return;
    if (file.size > 8388608 || !file.name.toLowerCase().endsWith(".mp3")) return setError(t("请选择不超过 8 MB 的 MP3。", "Choose an MP3 up to 8 MB."));
    await perform(async () => {
      const res = await fetch(`/api/video/media?kind=animation&extension=mp3${forSpeech?"&speech=1":""}`,{ method:"POST", headers:audioNameHeader(file.name),body:file });
      const data = await res.json();
      if (!res.ok || !data.id) throw new Error(data.code || "ANIMATION_MEDIA_MISSING");
      patch(forSpeech ? { voice:{ mode:"upload",id:data.id,seconds:data.duration } } : { music:"upload",trackId:data.id,trackSeconds:data.duration,region:undefined });
    });
  }
  async function audition() {
    if (sample) {
      const audio = container.current.querySelector("audio[data-sample]");
      if (audio) { audio.currentTime = 0; audio.play().catch(()=>setError(t("无法自动播放，请点击播放器重试。","Use the player to retry playback."))); }
      return;
    }
    const copy=text || DEFAULT_VOICE_SAMPLE;
    const quote=speechCredits(voice,copy);
    const price=speechQuote(voice,quote,zh)+(voice.meter?.unit==="minutes"?t("，按变速前实际时长结算",", based on the original generated duration"):"");
    const shortened=text && Array.from(sampleText.trim()).length>Array.from(text).length;
    const scope=shortened?t(`仅试听前 ${Array.from(text).length} 字，不影响成片全文。`,`Sample only the first ${Array.from(text).length} characters. Production uses the full text.`):"";
    if (!await ask([scope,copy,t(`单独生成一段试听，${price}。继续吗？`,`Generate a separate sample? ${price}.`)].filter(Boolean).join("\n"))) return;
    void perform(async () => {
      if (!requests.current.has(current)) requests.current.set(current,requestKey());
      const choice = { ...sound, tone:"auto", custom:undefined, voice, music:"off",trackSeconds:undefined,region:undefined,trackId:undefined, effects:false };
      const data = await api("/api/animation/agent?action=audition",{ method:"POST", key:requests.current.get(current), timeoutMs:120000, body:{ reuse:true,text,sound:choice,zh } });
      setSamples(prev => new Map(prev).set(current,data));onAudition?.();
    });
  }
  return <fieldset className="an-sound" disabled={disabled || busy} ref={container} onPlayCapture={event => {
    for (const node of container.current.querySelectorAll("audio")) if (node !== event.target) node.pause();
  }}>
    {decision}
    <div className="an-sound-grid">
      {showVoice && <>
      <label><span><Mic size={14}/>{t("配音音色","Voice")}</span>
        <Choice zh={zh} value={index} onChange={event => patch({ voice:options[Number(event.target.value)].value })}>
          {index === -1 && <option disabled value={-1}>{voice.mode === "upload" ? t("已上传旁白","Uploaded voice") : t("请重新选择","Reselect voice")}</option>}
          {options.map(({label},i) => <option key={i} value={i}>{label}</option>)}
        </Choice>
      </label>
      </>}
      {showMusic && <label><span><Music size={14}/>{t("背景音乐","Music")}</span>
        <Choice zh={zh} aria-label={t("背景音乐","Music")} value={sound.music} onChange={event=>{
          patch({music:event.target.value,trackSeconds:undefined,region:undefined,trackId:undefined});
        }}>
          <option value="original">{t("AI 原创配乐","Original score")}</option><option value="off">{t("无背景音乐","Off")}</option>
          {sound.music==="upload" && <option disabled value="upload">{t("已上传配乐","Uploaded music")}</option>}
          {sound.music==="library" && <option disabled value="library">{song?songTitle(song):t("曲库音乐","Library track")}</option>}
        </Choice>
      </label>}
      {showMusic && sound.music==="original" && <label>
        <span><Music size={14}/>{t("编曲风格","Arrangement")}</span>
        <Choice zh={zh} aria-label={t("编曲风格","Arrangement")} value={sound.scoreStyle || ""} onChange={e=>patch({scoreStyle:e.target.value || undefined})}>
          <option value="">{t("根据内容自动编曲","Match the story")}</option>
          {scoreStyleIds.map(id=><option key={id} value={id}>{scoreLabel(id,zh)}</option>)}
        </Choice>
      </label>}
      {showCaptions && <label><span><Captions size={14}/>{t("同步字幕","Captions")}</span>
        <Choice zh={zh} value={sound.captions} onChange={e => patch({ captions:e.target.value })}>{[["outline","白字描边","Outline"],["panel","半透明底","Panel"],["top","顶部字幕","Top"],["off","不显示","Off"]].map(([id,cn,en]) => <option key={id} value={id}>{t(cn,en)}</option>)}</Choice>
      </label>}
    </div>
    {showVoice && !guest && <PersonalVoices {...{zh,library,refresh}} onListen={()=>container.current.querySelectorAll("audio").forEach(node=>{if(!node.closest(".pv-panel"))node.pause();})}
      onPick={v=>patch({voice:{mode:"library",provider:v.p.provider,id:v.id,...offerTerms(v.p)}})}/>}
    {showVoice && speaker && <div className="space-y-2 vs-audition">
      <div className="vt-section-title"><strong>{speaker.label}</strong><small>{automatic?t("自动推荐","Recommended"):provider.tier==="premium"?t("高品质","Premium"):t("标准","Standard")}</small></div>
      <p>{[provider.language,provider.scenarios,provider.region].filter(Boolean).join(" · ")}</p>
      <div className="vs-sample"><strong>{voice.meter?.unit==="minutes"?t("原始录音 · 免费回听","Original recording · free replay"):t("免费样音","Free sample")}</strong>
        <StudioAudio zh={zh} label={speaker.label} src={speaker.sample}/></div>
      {provider.speed && <label className="vs-voice-speed">{t("语速","Speed")} · {voice.speed || 1}× <input type="range" min={.75} max={1.25} step={.05} value={voice.speed || 1} onChange={e=>patch({voice:{...voice,speed:Number(e.target.value)}})}/></label>}
    </div>}
    {showVoice && !guest && library.length>0 && <SpeakerList {...{library,voice,zh}} select={voice=>patch({voice})}/>}
    <div className="an-audio-actions">
      {showEffects && <label><input type="checkbox" checked={sound.effects} onChange={e => patch({ effects:e.target.checked })}/> {t("动作音效","Effects")}</label>}
      {showVoice && speaker && !guest && <button type="button" disabled={!available || !model || index < 0} onClick={audition}><Headphones size={14}/>{sample ? t("重播","Replay") : t("生成试听 · 单独计费","Generate sample · billed separately")}</button>}
      {!guest && [true,false].filter(v=>v?showVoice:showMusic).map(forSpeech => <label key={String(forSpeech)}><Upload size={13}/>{forSpeech ? t("上传旁白","Voice MP3") : t("上传配乐","Music MP3")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e => { void upload(e.target.files[0],forSpeech); e.target.value=""; }}/></label>)}
    </div>
    {showVoice && speaker && available && <p>{rateLabel(voice,zh)}
      {count > 0 && t(` 共 ${count} 段。`, ` ${count} clips.`)}
      {voice.meter?.unit==="minutes" && t(" 按变速前实际生成时长累计，单独试配另计。"," Billed on total audio before speed changes. Auditions are billed separately.")}</p>}
    {showVoice && spoken && !guest && model && !available && <p role="alert">{t("当前音色不可用，请重新选择已验证的音色。","Choose a verified voice.")}</p>}
    {showVoice && !guest && <AuditionHistory library={library} onRedeem={onAudition} zh={zh} disabled={disabled || busy}/>}
    {sample && <div hidden={!showVoice}><StudioAudio zh={zh} label={t("已生成试听","Generated sample")} data-sample key={sample.id} autoPlay={showVoice} src={assetUrl(sample.id)}/><p>{t(`试听 · ${sample.credits} 积分，重播免费`, `Sample · ${sample.credits} credits, free replay`)}</p></div>}
    {showVoice && voice.mode === "upload" && <><StudioAudio zh={zh} label={t("上传的旁白","Uploaded speech")} duration={voice.seconds} src={assetUrl(voice.id)}/>
      <RecordingFit whole seconds={voice.seconds} slot={duration} total={duration} locked={!extend} value={voice.fit} zh={zh}
        change={fit=>fit.mode==="extend"?extend(Math.ceil(voice.seconds)):patch({voice:{...voice,fit}})}/><p>{t("旁白从片头播放一次。超出片长时请先调整时长或录音，不会自动截断。","Narration starts at zero. Adjust timing before using an overlong recording.")}</p></>}
    {showMusic && <>
    {!!choices.length && <MusicBrowser expanded songs={choices} selected={sound.trackId} zh={zh} context={{duration,spoken,tone:sound.tone,prompt:prompt || plan?.title || (intent?.history?"history":intent?.lesson?"lesson":"")}} choose={(trackId,offset,region)=>patch({music:"library",trackId,trackSeconds:undefined,region})}/>}
    {sound.music==="upload" && sound.trackSeconds>=.5 && <LoopPicker key={sound.trackId} src={assetUrl(sound.trackId)} duration={sound.trackSeconds} initial={sound.region} zh={zh} disabled={busy || disabled} apply={region=>patch({region:region || undefined})}/>}
    {(song || sound.music==="upload") && sound.region && <small>{t("已选原曲循环区间","Selected loop")} · {sound.region.from}–{sound.region.to}s</small>}
    {sound.music === "upload" && <StudioAudio zh={zh} label={t("上传的配乐","Uploaded track")} duration={sound.trackSeconds} src={assetUrl(sound.trackId)}/>}
    </>}
    {busy && <p role="status">{t("正在处理音频…","Processing audio…")}</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
