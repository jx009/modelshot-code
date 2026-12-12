"use client";

import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { api, requestKey, terminalStatus } from "@/lib/client-api";
import { uploadImage } from "@/lib/upload-image";
import { animationMessage } from "./messages";

const field = "min-w-0 rounded-lg border border-divider bg-bg-page px-3 py-2 text-primary-text";
const button = "rounded-lg border border-divider px-3 py-2 text-primary disabled:opacity-40";
const assetUrl = id => `/api/assets/${encodeURIComponent(id)}`;

export function AnimationSource({ sources, zh }) {
  const [path, setPath] = useState(Object.keys(sources)[0]);
  const code = path.endsWith(".json") ? JSON.stringify(JSON.parse(sources[path]), null, 2) : sources[path];
  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <select className={field} value={path} onChange={event => setPath(event.target.value)} aria-label={zh ? "工程文件" : "Source file"}>{Object.keys(sources).map(key => <option key={key}>{key}</option>)}</select>
    <pre className="min-h-0 flex-1 overflow-auto rounded-xl bg-bg-canvas p-4 text-xs leading-6 text-primary-text"><code>{code}</code></pre>
  </div>;
}

export default function AnimationMixer({ file, sessionId, runId, usage, zh, save, disabled, onState, active, index, setIndex, targetLane }) {
  const t = (cn, en) => zh ? cn : en;
  const [original] = useState(() => file.scenes.map(scene => ({ narration: scene.narration || "", imageId: scene.imageId || null, voiceId: scene.voiceId || null, transition: scene.transition || "cut" })));
  const [scenes, setScenes] = useState(original);
  const [captions, setCaptions] = useState(file.captions);
  const [scoreVolume, setScoreVolume] = useState(file.scoreVolume ?? 1);
  const [musicAsset, setMusicAsset] = useState(file.musicAsset), [speechAsset, setSpeechAsset] = useState(file.speechAsset);
  const [effects, setEffects] = useState(file.effects), [originalMusic, setOriginalMusic] = useState(file.originalMusic);
  const [music, setMusic] = useState(file.music), [volume, setVolume] = useState(file.volume);
  const [library, setLibrary] = useState([]), [models, setModels] = useState([]), [images, setImages] = useState([]), [sounds, setSounds] = useState([]);
  const [imageCost, setImageCost] = useState(null), [voice, setVoice] = useState(0), [prompt, setPrompt] = useState("");
  const [stock, setStock] = useState(usage.photos || []), [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const controller = useRef(null), requests = useRef(new Map()), panel = useRef(null), stopBatch = useRef(false);
  const [batch, setBatch] = useState(null);
  const missingVoices = scenes.flatMap((item, i) => item.narration.trim() && !item.voiceId ? [i] : []);
  const dirty = effects !== file.effects || originalMusic !== file.originalMusic || musicAsset !== file.musicAsset || speechAsset !== file.speechAsset || scenes !== original || captions !== file.captions || music !== file.music || volume !== file.volume || scoreVolume !== (file.scoreVolume ?? 1);
  useEffect(() => { onState({ id: file.id, busy, dirty }); }, [busy, dirty, file.id, onState]);
  useEffect(() => {
    if (!active) panel.current?.querySelectorAll("audio").forEach(audio => audio.pause());
  }, [active]);
  useEffect(() => {
    if (!active || !targetLane) return;
    const control = panel.current?.querySelector(`[data-lane="${targetLane.lane}"]`);
    control?.focus({ preventScroll: true });
    if (control) panel.current.scrollTop = control.getBoundingClientRect().top - panel.current.getBoundingClientRect().top + panel.current.scrollTop - 36;
  }, [active, targetLane]);
  const options = models.flatMap(model => model.voices.map(item => ({ provider: model.id, voice: item.id, label: `${model.label} · ${item.label}`, cost: model.cost })));
  const selected = options[voice], scene = scenes[index];
  function patch(change) { setScenes(items => items.map((item, i) => i === index ? { ...item, ...change } : item)); }
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    api("/api/animation/media", { signal: abort.signal }).then(data => {
      setModels(data.voices); setImageCost(data.imageCost);
      setImages(data.assets.filter(a => a.contentType.startsWith("image/")));
      setSounds(data.assets.filter(a => a.contentType.startsWith("audio/")));
    }).catch(() => { if (!abort.signal.aborted) setError("ANIMATION_MEDIA_MISSING"); });
    api("/api/video/music", { signal: abort.signal }).then(data => setLibrary(data.tracks)).catch(() => {});
    return () => abort.abort();
  }, []);
  async function photo(id) {
    setBusy(true); setError("");
    try {
      const result = await api("/api/animation/stock", { method: "POST", body: { runId, ...(id ? { id } : { query }) }, signal: controller.current.signal });
      if (id) { patch({ imageId: result.id }); setImages(items => [result, ...items]); }
      else setStock(result.items);
    } catch { setError("ANIMATION_STOCK_FAILED"); }
    finally { setBusy(false); }
  }
  async function generateAsset(tool, target, signal) {
    const body = { sessionId, runId, tool, ...(tool === "tts" ? { prompt: scenes[target].narration, voice: selected.voice, provider: selected.provider, expectedCost: selected.cost } : { prompt, expectedCost: imageCost }) };
    const digest = JSON.stringify([target, body]);
    if (!requests.current.has(digest)) requests.current.set(digest, requestKey());
    let job = await api("/api/animation/media", { method: "POST", key: requests.current.get(digest), body, signal, timeoutMs: 30000 });
    for (let i = 0; i < 120 && !terminalStatus(job.status); i++) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      signal.throwIfAborted();
      job = await api(`/api/studio/jobs/${job.id}`, { signal });
    }
    if (!terminalStatus(job.status)) throw new Error("REQUEST_TIMEOUT");
    requests.current.delete(digest);
    const asset = job.resultData?.assets?.[0];
    if (!asset?.id) throw new Error(job.errorCode || "ANIMATION_MEDIA_MISSING");
    if (tool === "tts") { setScenes(items => items.map((item, i) => i === target ? { ...item, voiceId: asset.id } : item)); setSounds(items => [asset, ...items]); }
    else { patch({ imageId: asset.id }); setImages(items => [asset, ...items]); }
  }
  async function narrateAll() {
    if (busy || !selected || !missingVoices.length) return;
    const count = missingVoices.length, cost = count * selected.cost;
    if (!window.confirm(t(`用「${selected.label}」依次生成 ${count} 段缺失旁白，最多 ${cost} 积分。已配音的镜头不会覆盖。`, `Generate ${count} missing clips with ${selected.label} for up to ${cost} credits? Existing clips will not change.`))) return;
    const signal = controller.current.signal;
    stopBatch.current = false;
    setBusy(true); setError("");
    try {
      for (const [i, target] of missingVoices.entries()) {
        if (stopBatch.current || signal.aborted) break;
        setBatch(`${i + 1} / ${count}`);
        await generateAsset("tts", target, signal);
      }
    } catch (failure) { if (!signal.aborted) setError(failure.code || failure.message); }
    finally { setBusy(false); setBatch(null); }
  }
  async function addMedia(tool, upload) {
    if (busy) return;
    setBusy(true); setError("");
    const signal = controller.current.signal;
    try {
      if (upload) {
        const { assetId } = await uploadImage(upload);
        patch({ imageId: assetId }); setImages(items => [{ id: assetId, name: upload.name }, ...items.filter(item => item.id !== assetId)]);
        return;
      }
      await generateAsset(tool, index, signal);
    } catch (failure) { if (!signal.aborted) setError(failure.code || failure.message); }
    finally { setBusy(false); }
  }
  function assetLabel(items, id, fallback) {
    const i = items.findIndex(item => item.id === id);
    const asset = items[i];
    return asset?.name || asset?.title || `${fallback} ${String(i < 0 ? items.length + 1 : i + 1).padStart(2, "0")}`;
  }
  return <div ref={panel} className="an-mixer min-h-0 flex-1 overflow-y-auto text-xs text-secondary-text">
    {batch && <div className="mb-3 flex items-center justify-between" role="status"><span>{t("批量配音", "Narrating")} · {batch}</span>
      <button type="button" className={button} onClick={() => { stopBatch.current = true; setBatch(t("即将停止", "Stopping")); }}>{t("本段完成后停止", "Stop after this clip")}</button></div>}
    <fieldset disabled={disabled || busy} className="space-y-4 pb-3">
      <select className={`${field} w-full`} aria-label={t("当前分镜", "Scene")} value={index} onChange={event => setIndex(Number(event.target.value))}>
        {file.scenes.map((item, i) => <option key={i} value={i}>{i+1} · {item.title}</option>)}
      </select>
      <div className="flex flex-wrap gap-3">
        <label>{t("入场", "Entrance")} <select className={field} value={scene.transition} onChange={event => patch({ transition: event.target.value })}>{[["cut", "切入"], ["fade", "淡入"], ["slide", "滑入"]].map(([key, name]) => <option key={key} value={key}>{t(name, key)}</option>)}</select></label>
        <label>{t("全片字幕", "Captions")} <select data-lane="text" className={field} value={captions} onChange={event => setCaptions(event.target.value)}>{[["off", "关闭"], ["outline", "白字描边"], ["panel", "半透明底"], ["top", "顶部"]].map(([key, name]) => <option key={key} value={key}>{t(name, key)}</option>)}</select></label>
      </div>
      <label className="block">{t("旁白和字幕", "Narration and subtitles")} · {file.scenes[index].duration}s<textarea data-lane="voice" className={`${field} mt-2 w-full`} rows={3} value={scene.narration} maxLength={400} onChange={event => patch({ narration: event.target.value, voiceId: null })} /></label>
      {!speechAsset && <div className="flex flex-wrap gap-2">
        {selected ? <><select aria-label={t("音色", "Voice")} className={field} value={voice} onChange={event => setVoice(Number(event.target.value))}>{options.map((item, i) => <option key={i} value={i}>{item.label}</option>)}</select>
          <button className={button} disabled={!scene.narration.trim()} onClick={() => addMedia("tts")}>{t("生成配音", "Generate voice")} · {selected.cost} {t("积分", "credits")}</button></> : <span>{t("未配置额外的定制音色。自动旁白由动画模型生成。", "No extra custom voices. Automatic narration uses the animation model.")}</span>}
        {selected && missingVoices.length > 1 && <button type="button" className={button} onClick={narrateAll}>{t(`补齐 ${missingVoices.length} 段旁白 · 最多 ${missingVoices.length * selected.cost} 积分`, `Narrate ${missingVoices.length} clips · up to ${missingVoices.length * selected.cost} credits`)}</button>}
        <select aria-label={t("复用音频", "Reuse audio")} className={field} value={scene.voiceId || ""} onChange={event => patch({ voiceId: event.target.value || null })}><option value="">{t("无配音", "No voice")}</option>{[...new Set([...sounds.map(s => s.id), scene.voiceId].filter(Boolean))].map(id => <option value={id} key={id}>{assetLabel(sounds, id, t("音频", "Audio"))}</option>)}</select>
      </div>}
      {scene.voiceId && <><audio controls src={assetUrl(scene.voiceId)} className="h-9 w-full min-w-0" /><p>{t("配音在分镜结束时截断，请试听确认时长。", "Audio stops at the scene boundary. Check the duration.")}</p></>}
      <div className="space-y-2 border-t border-divider pt-3">
        <p>{t("右侧配图 · 请在画面右侧留白", "Image overlay · reserve space on the right")}</p>
        <div className="an-images"><button className={`${button} shrink-0`} onClick={() => patch({ imageId: null })}>{t("移除", "Remove")}</button>
          {[...new Set([scene.imageId, ...images.map(item => item.id)].filter(Boolean))].map(id => <button key={id} title={assetLabel(images, id, t("我的配图", "Image"))} aria-label={assetLabel(images, id, t("我的配图", "Image"))} aria-pressed={scene.imageId === id} className="h-16 w-20 shrink-0 rounded-lg border-2 border-divider bg-contain bg-center bg-no-repeat aria-pressed:border-primary" style={{ backgroundImage: `url("${assetUrl(id)}?preview=320")` }} onClick={() => patch({ imageId: id })} />)}
        </div>
        <label className="an-file"><Upload size={14}/>{t("上传配图", "Upload image")}<input className="sr-only" type="file" accept="image/jpeg,image/webp,image/png" aria-label={t("上传配图", "Upload image")} onChange={event => { const file = event.target.files?.[0]; if (file) void addMedia(null, file); event.target.value = ""; }} /></label>
        {usage.sources?.length > 0 && <details className="py-2"><summary className="cursor-pointer text-primary">{t("联网调研来源", "Research sources")} ({usage.sources.length})</summary>{usage.sources.map(source => <a className="mt-2 block underline" rel="noreferrer" target="_blank" href={source.url} key={source.url}>{source.title}</a>)}</details>}
        {usage.stockEnabled && <details className="py-2">
          <summary className="cursor-pointer text-primary">{t("网络素材", "Stock photos")} · Pexels ({stock.length})</summary>
          <div className="my-2 flex gap-2"><input className={`${field} flex-1`} value={query} placeholder={t("搜索公共图库", "Search public photos")} onChange={e => setQuery(e.target.value)} maxLength={100} /><button className={button} disabled={!query.trim()} onClick={() => photo()}>{t("搜索", "Search")}</button></div>
          <div className="flex gap-2 overflow-x-auto">{stock.map((item, i) => <div key={`${item.id}-${i}`} className="w-28 shrink-0">
            <button className="h-20 w-full rounded-lg bg-cover bg-center" title={item.alt} aria-label={item.alt || String(item.id)} onClick={() => photo(item.id)} style={{ backgroundImage: `url(/api/animation/stock?runId=${runId}&id=${item.id})` }} />
            <a className="block truncate underline" target="_blank" rel="noreferrer" href={`https://www.pexels.com/photo/${item.id}/`}>{item.photographer} · Pexels</a>
          </div>)}</div>
        </details>}
        {imageCost !== null && <div className="flex gap-2"><input className={`${field} flex-1`} placeholder={t("描述要生成的图片", "Describe an image")} value={prompt} maxLength={1500} onChange={event => setPrompt(event.target.value)} /><button className={button} disabled={!prompt.trim()} onClick={() => addMedia("generate")}>{t("生成配图", "Generate image")} · {imageCost} {t("积分", "credits")}</button></div>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs">
        <label><input type="checkbox" checked={originalMusic} onChange={e => setOriginalMusic(e.target.checked)}/> {t("原创配乐", "Original score")}</label>
        <label><input type="checkbox" checked={effects} onChange={e => setEffects(e.target.checked)}/> {t("动作音效", "Effects")}</label>
      </div>
      {speechAsset && <div><audio controls className="w-full" src={assetUrl(speechAsset)}/><button type="button" className={button} onClick={() => setSpeechAsset(null)}>{t("移除整片旁白后可逐镜配音", "Remove full voice track for per-shot speech")}</button></div>}
      {musicAsset && <div><audio controls className="w-full" src={assetUrl(musicAsset)}/><button type="button" className={button} onClick={() => setMusicAsset(null)}>{t("移除上传的背景音乐", "Remove uploaded music")}</button></div>}
      {file.score?.length > 0 && <label className="flex items-center gap-3 border-t border-divider pt-3 text-xs">
        {t("原创配乐与音效", "Original score & effects")}
        <input data-lane="score" className="min-w-0 flex-1" type="range" min={0} max={1} step={0.01} value={scoreVolume} onChange={event => setScoreVolume(Number(event.target.value))} />
        {Math.round(scoreVolume * 100)}%
      </label>}
      <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-3"><select data-lane="music" aria-label={t("背景音乐", "Music")} className={field} value={music || ""} onChange={event => { setMusicAsset(null); setMusic(event.target.value || null); }}><option value="">{t("无背景音乐", "No music")}</option>{library.map(track => <option key={track.id} value={track.id}>{track.name}</option>)}</select>
        {(music || musicAsset) && <>{music && <audio className="h-9 w-full min-w-0" controls src={`/api/video/music/${music}/audio`} />}<input type="range" aria-label={t("音乐音量", "Music volume")} min={0} max={1} step={0.01} value={volume} onChange={event => setVolume(Number(event.target.value))} />{Math.round(volume*100)}%</>}
      </div>
      <button disabled={!dirty || busy || Boolean(speechAsset && scenes.some(item => item.voiceId))} className="an-save rounded-lg bg-primary px-4 py-2 text-primary-btn-text disabled:opacity-50" onClick={() => save({ scenes, music, musicAsset, speechAsset, effects, originalMusic, volume, scoreVolume, captions })}>{busy ? t("正在处理素材…", "Processing media…") : t("保存为新版本并预览", "Save a new version and preview")}</button>
      {error && <p role="alert">{animationMessage(error, zh)}</p>}
    </fieldset>
  </div>;
}
