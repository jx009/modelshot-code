"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Headphones, Mic, Music, Radio, Upload } from "lucide-react";
import { api, requestKey } from "@/lib/client-api";
import { deliveries, deliveryBrief, generatedSpeech } from "@/lib/video/animation-director";
import { animationMessage } from "./messages";

const assetUrl = id => `/api/assets/${encodeURIComponent(id)}`;

export default function DirectorSound({ sound, patch, zh, disabled, model, library = [], plan, guest, onBusy, intent, clipCount }) {
  const t = (cn,en) => zh ? cn : en;
  const [tracks,setTracks] = useState([]), [busy,setBusy] = useState(false), [error,setError] = useState("");
  const [samples,setSamples] = useState(() => new Map());
  const requests = useRef(new Map()), container = useRef(null);
  const voice = sound.voice;
  const options = [
    { label:t("AI 默认音色", "AI default"), value:{ mode:"auto" } },
    ...(model?.voices || []).map(item => ({ label:item.label, value:{ mode:"native", id:item.id } })),
    ...library.flatMap(({ provider,voices,label,quote,cost }) => voices.map(item => ({ label:`${item.label} · ${label}`, value:{ mode:"library", provider, id:item.id, cost, quote } }))),
    { label:t("无人声", "No speech"), value:{ mode:"off" } },
  ];
  const index = options.findIndex(({ value }) => voice.mode === value.mode && value.id === voice.id && value.provider === voice.provider && value.quote === voice.quote);
  const proposed = voice.mode === "auto" && model?.voices?.find(item => item.id === plan?.suggestedVoice);
  const delivery = deliveryBrief(sound,intent,plan?.delivery);
  const current = JSON.stringify([model?.terms, voice, proposed?.id, delivery,zh]);
  const sample = samples.get(current);
  const song = sound.music === "library" ? tracks.find(track => track.id === sound.trackId) : null;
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
      const res = await fetch("/api/video/media?kind=animation&extension=mp3",{ method:"POST", body:file });
      const data = await res.json();
      if (!res.ok || !data.id) throw new Error(data.code || "ANIMATION_MEDIA_MISSING");
      patch(forSpeech ? { voice:{ mode:"upload",id:data.id } } : { music:"upload",trackId:data.id });
    });
  }
  function audition() {
    if (sample) {
      const audio = container.current.querySelector("audio[data-sample]");
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
      return;
    }
    const rates = model.pricing;
    const price = voice.mode === "library" ? t(`${voice.cost} 积分`,`${voice.cost} credits`) : t(`按实际 token 计费，每百万输入 / 缓存 / 输出 ${rates.inputTokensPer1M} / ${rates.cachedInputTokensPer1M} / ${rates.outputTokensPer1M} 积分`, `Token billing: ${rates.inputTokensPer1M} / ${rates.cachedInputTokensPer1M} / ${rates.outputTokensPer1M} credits per million input / cached / output tokens`);
    if (!window.confirm(t(`单独生成一段试听，${price}。继续吗？`,`Generate a separate sample? ${price}.`))) return;
    void perform(async () => {
      if (!requests.current.has(current)) requests.current.set(current,requestKey());
      const choice = { ...sound, tone:"custom", custom:delivery, voice: proposed ? { mode:"native", id:proposed.id } : voice, music:"off", trackId:undefined, effects:false };
      const data = await api("/api/animation/agent?action=audition",{ method:"POST", key:requests.current.get(current), timeoutMs:90000, body:{ model:model.id,terms:model.terms,sound:choice,zh } });
      setSamples(prev => new Map(prev).set(current,data));
    });
  }
  return <fieldset className="an-sound" disabled={disabled || busy} ref={container} onPlayCapture={event => {
    for (const node of container.current.querySelectorAll("audio")) if (node !== event.target) node.pause();
  }}>
    <div className="an-sound-grid">
      <label><span><Mic size={14}/>{t("配音音色","Voice")}</span>
        <select value={index} onChange={event => patch({ voice:options[Number(event.target.value)].value })}>
          {index === -1 && <option disabled value={-1}>{voice.mode === "upload" ? t("已上传旁白","Uploaded voice") : t("请重新选择","Reselect voice")}</option>}
          {options.map(({label},i) => <option key={i} value={i}>{label}</option>)}
        </select>
      </label>
      <label><span><Radio size={14}/>{t("说话风格","Delivery")}</span>
        <select disabled={!spoken || voice.mode === "library"} value={voice.mode === "library" ? "auto" : sound.tone} onChange={event => patch({ tone:event.target.value })}>
          {deliveries.map(([id,cn,en]) => <option key={id} value={id}>{t(cn,en)}</option>)}
        </select>
      </label>
      {spoken && voice.mode !== "library" && sound.tone === "custom" && <input className="an-tone" maxLength={140} aria-label={t("自定义语气","Custom delivery")} value={sound.custom || ""} placeholder={t("例如：语速适中，年代之间稍作停顿", "Measured pace, pause between dates")} onChange={event => patch({ custom:event.target.value })}/>}
      <label><span><Music size={14}/>{t("背景音乐","Music")}</span>
        <select value={sound.music === "library" ? `track:${sound.trackId}` : sound.music} onChange={event => {
          const key = event.target.value;
          patch(key.startsWith("track:") ? { music:"library",trackId:key.slice(6) } : { music:key,trackId:undefined });
        }}>
          <option value="original">{t("AI 原创配乐","Original score")}</option><option value="off">{t("无背景音乐","Off")}</option>
          {sound.music === "upload" && <option value="upload">{t("已上传配乐","Uploaded music")}</option>}
          {sound.music === "library" && !song && <option disabled value={`track:${sound.trackId}`}>{t("曲库音乐","Library track")}</option>}
          {tracks.length > 0 && <optgroup label={t("音乐库","Library")}>{tracks.map(track => <option key={track.id} value={`track:${track.id}`}>{track.name}</option>)}</optgroup>}
        </select>
      </label>
      <label><span><Captions size={14}/>{t("同步字幕","Captions")}</span>
        <select value={sound.captions} onChange={e => patch({ captions:e.target.value })}>{[["outline","白字描边","Outline"],["panel","半透明底","Panel"],["top","顶部字幕","Top"],["off","不显示","Off"]].map(([id,cn,en]) => <option key={id} value={id}>{t(cn,en)}</option>)}</select>
      </label>
    </div>
    <div className="an-audio-actions">
      <label><input type="checkbox" checked={sound.effects} onChange={e => patch({ effects:e.target.checked })}/> {t("动作音效","Effects")}</label>
      {spoken && !guest && <button type="button" disabled={!model?.nativeVoice || index < 0} onClick={audition}><Headphones size={14}/>{sample ? t("重播","Replay") : t("试听 · 单独计费","Sample · billed separately")}</button>}
      {!guest && [true,false].map(forSpeech => <label key={String(forSpeech)}><Upload size={13}/>{forSpeech ? t("上传旁白","Voice MP3") : t("上传配乐","Music MP3")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e => { void upload(e.target.files[0],forSpeech); e.target.value=""; }}/></label>)}
    </div>
    {spoken && <p>{voice.mode === "library" ? t(`定制配音 · 每段 ${voice.cost} 积分，沿用音色默认语气`, `Library voice · ${voice.cost} credits per clip, preset delivery`) : t("当前动画模型朗读，每段单独按 token 计费。","Same-model speech, billed per clip by token.")}
      {proposed && t(` 导演推荐：${proposed.label}`, ` Suggested: ${proposed.label}`)}
      {count > 0 && t(` 共 ${count} 段。`, ` ${count} clips.`)}</p>}
    {spoken && !guest && model && !model.nativeVoice && <p role="alert">{t("媒体检测未配置，暂不能生成人声。","Audio validation not configured.")}</p>}
    {sample && <><audio data-sample key={sample.id} controls autoPlay src={assetUrl(sample.id)}/><p>{t(`试听 · ${sample.credits} 积分，重播免费`, `Sample · ${sample.credits} credits, free replay`)}</p></>}
    {voice.mode === "upload" && <><audio controls src={assetUrl(voice.id)}/><p>{t("旁白从片头播放一次，超出片长的部分不播放。字幕仍取自脚本。","Voice starts at zero, stops at the end. Captions use the script.")}</p></>}
    {(song || sound.music === "upload") && <audio controls src={song?.previewUrl || assetUrl(sound.trackId)}/>}
    {busy && <p role="status">{t("正在处理音频…","Processing audio…")}</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
