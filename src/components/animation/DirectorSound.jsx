"use client";
import {audioNameHeader} from "@/lib/video/audio-profile";
import {SpeakerList} from "../video/LauncherVoices";
import AuditionHistory from "./AuditionHistory";
import LoopPicker from "./LoopPicker";
import MusicBrowser from "./MusicBrowser";
import RecordingFit from "./RecordingFit";
import { musicChoices } from "@/lib/video/audio-library";
import { speechReady, rateLabel, speechCredits,offerTerms } from "@/lib/video/speech-selection";
import { Choice, useDecision } from "./DirectorControls";

import { useEffect, useRef, useState } from "react";
import { Captions, Headphones, Mic, Music, Upload } from "lucide-react";
import { api, requestKey } from "@/lib/client-api";
import { generatedSpeech } from "@/lib/video/animation-director";
import { animationMessage } from "./messages";

const assetUrl = id => `/api/assets/${encodeURIComponent(id)}`;

export default function DirectorSound({ panel, prompt,onAudition,duration,extend,automatic,sampleText,sound, patch, zh, disabled, model, library = [], plan, guest, onBusy, clipCount }) {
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
  const options = [
    { label:t("默认旁白", "Default voice"), value:{ mode:"auto" } },
    ...library.flatMap(p=>p.voices.map(item=>({label:item.label,value:{mode:"library",provider:p.provider,id:item.id,...offerTerms(p)}}))),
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
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
      return;
    }
    const quote=speechCredits(voice,text || t("翻开时间的长卷，故事从这里开始。","Turn back the pages of time. Our story starts here."));
    const price=t(`最多 ${quote} 积分`,`up to ${quote} credits`);
    const shortened=text && Array.from(sampleText.trim()).length>Array.from(text).length;
    const scope=shortened?t(`仅试听前 ${Array.from(text).length} 字，不影响成片全文。`,`Sample only the first ${Array.from(text).length} characters. Production uses the full text.`):"";
    if (!await ask([scope,text,t(`单独生成一段试听，${price}。继续吗？`,`Generate a separate sample? ${price}.`)].filter(Boolean).join("\n"))) return;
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
        <Choice zh={zh} value={sound.music === "library" ? `track:${sound.trackId}` : sound.music} onChange={event => {
          const key = event.target.value;
          patch(key.startsWith("track:") ? { music:"library",trackId:key.slice(6),trackSeconds:undefined,region:undefined } : { music:key,trackSeconds:undefined,region:undefined,trackId:undefined });
        }}>
          <option value="original">{t("AI 原创配乐","Original score")}</option><option value="off">{t("无背景音乐","Off")}</option>
          {sound.music === "upload" && <option value="upload">{t("已上传配乐","Uploaded music")}</option>}
          {sound.music === "library" && !song && <option disabled value={`track:${sound.trackId}`}>{t("曲库音乐","Library track")}</option>}
          {choices.length > 0 && <optgroup label={t("音乐库","Library")}>{choices.map(track => <option key={track.id} value={`track:${track.id}`}>{track.name}</option>)}</optgroup>}
        </Choice>
      </label>}
      {showCaptions && <label><span><Captions size={14}/>{t("同步字幕","Captions")}</span>
        <Choice zh={zh} value={sound.captions} onChange={e => patch({ captions:e.target.value })}>{[["outline","白字描边","Outline"],["panel","半透明底","Panel"],["top","顶部字幕","Top"],["off","不显示","Off"]].map(([id,cn,en]) => <option key={id} value={id}>{t(cn,en)}</option>)}</Choice>
      </label>}
    </div>
    {showVoice && speaker && <div className="space-y-2">
      <p>{automatic && t("自动推荐 · ","Recommended · ")}{speaker.label} · {provider.language} · {provider.tier==="premium" ? t("高品质","Premium") : t("标准","Standard")} {provider.scenarios} {provider.region}</p>
      <label>{t("预制样音 · 免费","Voice sample · free")}<audio className="h-9 w-full" preload="none" controls src={speaker.sample}/></label>
      {provider.speed && <label className="vs-voice-speed">{t("语速","Speed")} · {voice.speed || 1}× <input type="range" min={.75} max={1.25} step={.05} value={voice.speed || 1} onChange={e=>patch({voice:{...voice,speed:Number(e.target.value)}})}/></label>}
    </div>}
    {showVoice && !guest && library.length>0 && <SpeakerList {...{library,voice,zh}} select={voice=>patch({voice})}/>}
    <div className="an-audio-actions">
      {showEffects && <label><input type="checkbox" checked={sound.effects} onChange={e => patch({ effects:e.target.checked })}/> {t("动作音效","Effects")}</label>}
      {showVoice && speaker && !guest && <button type="button" disabled={!available || !model || index < 0} onClick={audition}><Headphones size={14}/>{sample ? t("重播","Replay") : t("生成试听 · 单独计费","Generate sample · billed separately")}</button>}
      {!guest && [true,false].filter(v=>v?showVoice:showMusic).map(forSpeech => <label key={String(forSpeech)}><Upload size={13}/>{forSpeech ? t("上传旁白","Voice MP3") : t("上传配乐","Music MP3")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e => { void upload(e.target.files[0],forSpeech); e.target.value=""; }}/></label>)}
    </div>
    {showVoice && speaker && available && <p>{rateLabel(voice,zh)}
      {count > 0 && t(` 共 ${count} 段。`, ` ${count} clips.`)}</p>}
    {showVoice && spoken && !guest && model && !available && <p role="alert">{t("当前音色不可用，请重新选择已验证的音色。","Choose a verified voice.")}</p>}
    {showVoice && !guest && <AuditionHistory onRedeem={onAudition} zh={zh} disabled={disabled || busy}/>}
    {sample && <div hidden={!showVoice}><audio data-sample key={sample.id} controls autoPlay={showVoice} src={assetUrl(sample.id)}/><p>{t(`试听 · ${sample.credits} 积分，重播免费`, `Sample · ${sample.credits} credits, free replay`)}</p></div>}
    {showVoice && voice.mode === "upload" && <><audio controls src={assetUrl(voice.id)}/>
      <RecordingFit whole seconds={voice.seconds} slot={duration} total={duration} locked={!extend} value={voice.fit} zh={zh}
        change={fit=>fit.mode==="extend"?extend(Math.ceil(voice.seconds)):patch({voice:{...voice,fit}})}/><p>{t("旁白从片头播放一次。超出片长时请先调整时长或录音，不会自动截断。","Narration starts at zero. Adjust timing before using an overlong recording.")}</p></>}
    {showMusic && <>
    {!!choices.length && <MusicBrowser expanded songs={choices} selected={sound.trackId} zh={zh} context={{duration,spoken,tone:sound.tone,prompt:prompt || plan?.title || (intent?.history?"history":intent?.lesson?"lesson":"")}} choose={(trackId,offset,region)=>patch({music:"library",trackId,trackSeconds:undefined,region})}/>}
    {sound.music==="upload" && sound.trackSeconds>=.5 && <LoopPicker key={sound.trackId} src={assetUrl(sound.trackId)} duration={sound.trackSeconds} initial={sound.region} zh={zh} disabled={busy || disabled} apply={region=>patch({region:region || undefined})}/>}
    {(song || sound.music==="upload") && sound.region && <small>{t("已选原曲循环区间","Selected loop")} · {sound.region.from}–{sound.region.to}s</small>}
    {(song || sound.music === "upload") && <audio controls src={song?.previewUrl || assetUrl(sound.trackId)}/>}
    </>}
    {busy && <p role="status">{t("正在处理音频…","Processing audio…")}</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
