"use client";
import {alignEffect} from "@/lib/video/motion-edit";
import {audioNameHeader} from "@/lib/video/audio-profile";
import {referencedIds} from "@/lib/video/clip-sources";
import {mixHistory,mixReducer} from "@/lib/video/mix-history";
import {canCorrect,spokenCaptions} from "@/lib/video/voice-correction";
import MotionEditor from "./MotionEditor";
import LoopPicker from "./LoopPicker";
import MusicBrowser from "./MusicBrowser";
import RecordingFit from "./RecordingFit";
import TakePlayer from "./TakePlayer";
import LayerStack from "./LayerStack";
import {layerProblem} from "@/lib/video/scene-layers";
import MediaShelf from "./MediaShelf";
import {TextLayers, ImageLayout,defaultBox} from "./SceneLayers";
import {BedEditor,EffectsEditor,OffsetEditor,VoiceFades} from "./AudioEdits";
import {defaultBed,isEffect,mixProblem} from "@/lib/video/audio-plan";
import {musicChoices,musicURL} from "@/lib/video/audio-library";
import CaptionEditor from "./CaptionEditor";
import { validCaptions } from "@/lib/video/animation-director";
import { Choice, useDecision } from "./DirectorControls";

import { useEffect, useRef, useState, useReducer } from "react";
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
    <Choice zh={zh} className={field} value={path} onChange={event => setPath(event.target.value)} aria-label={zh ? "工程文件" : "Source file"}>{Object.keys(sources).map(key => <option key={key}>{key}</option>)}</Choice>
    <pre className="min-h-0 flex-1 overflow-auto rounded-xl bg-bg-canvas p-4 text-xs leading-6 text-primary-text"><code>{code}</code></pre>
  </div>;
}

export function mixerSection(lane) {
  return lane==="text"?"captions":["voice","speech"].includes(lane)?"voice":lane==="effects"?"effects":["music","score"].includes(lane)?"music":"assets";
}

export default function AnimationMixer({ openVoices,combined,correctVoice,recovered,file, width, height, locate, seek, playhead, review, sessionId, runId, usage, zh, save, disabled, onState, active, index, setIndex, targetLane }) {
  const [ask,decision] = useDecision(zh);
  const t = (cn, en) => zh ? cn : en;
  const section=mixerSection(targetLane?.lane);
  const [original] = useState(() => file.scenes.map(scene => ({ labels:[],voiceFade:scene.voiceFade,panels:scene.panels?.map(p=>({imageId:p.imageId ?? null})),layers:scene.layers || [],imageLayout:scene.imageLayout,voiceOffset:scene.voiceOffset||0, voiceGain:scene.voiceGain??1,fx:scene.fx||[], subtitles:scene.subtitles ?? null,captionStyle:scene.captionStyle ?? null,captionsLocked:!!scene.captionsLocked,narration: scene.narration || "", imageId: scene.imageId || null, voiceId: scene.voiceId || null, transition: scene.transition || "cut" })));
  const [history,dispatch]=useReducer(mixReducer,null,()=>mixHistory({scenes:original,captions:file.captions,speechFade:file.speechFade,
    scoreVolume:file.scoreVolume ?? 1,bed:file.bed || defaultBed,fxVolume:file.fxVolume ?? 1,voiceVolume:file.voiceVolume ?? 1,
    musicDuration:file.musicDuration,musicAsset:file.musicAsset,speechAsset:file.speechAsset,effects:file.effects,
    originalMusic:file.originalMusic,music:file.music,volume:file.volume},recovered));
  const {scenes,captions,scoreVolume,bed,fxVolume,voiceVolume,musicDuration,musicAsset,speechAsset,effects,originalMusic,music,volume,speechFit,speechFade}=history.present;
  const [change]=useState(()=>{
    let group;
    return key=>value=>{
      if (!group) {
        group={};
        queueMicrotask(()=>{group=null;});
      }
      dispatch({key,value,group});
    };
  });
  const setScenes=change("scenes"),setCaptions=change("captions"),setScoreVolume=change("scoreVolume"),editBed=change("bed");
  const setFxVolume=change("fxVolume"),setVoiceVolume=change("voiceVolume"),setSpeechFit=change("speechFit");
  const setSpeechFade=change("speechFade");
  const setMusicDuration=change("musicDuration"),setMusicAsset=change("musicAsset"),setSpeechAsset=change("speechAsset");
  const setEffects=change("effects"),setOriginalMusic=change("originalMusic"),setMusic=change("music"),setVolume=change("volume");
  const duration=Math.round(file.scenes.reduce((sum,s)=>sum+s.duration,0));
  const [measured,measure]=useState({});
  const [after,setAfter]=useState(null);
  const [fxLibrary,setFxLibrary]=useState([]);
  const [library, setLibrary] = useState([]), [models, setModels] = useState([]), [images, setImages] = useState([]), [sounds, setSounds] = useState([]);
  const [imageCost, setImageCost] = useState(null), [voice, setVoice] = useState(0), [prompt, setPrompt] = useState("");
  const [stock, setStock] = useState(usage.photos || []), [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const controller = useRef(null), requests = useRef(new Map()), panel = useRef(null), stopBatch = useRef(false);
  const [batch, setBatch] = useState(null);
  const missingVoices = scenes.flatMap((item, i) => item.narration.trim() && !item.voiceId ? [i] : []);
  const dirty=history.present!==history.base;
  useEffect(()=>{onState({id:file.id,busy,dirty,draft:dirty?history.present:null});},[busy,dirty,file.id,onState,history.present]);
  useEffect(() => {
    const container=panel.current;
    if (active) container.scrollTop=0;
    return ()=>{for(const audio of container.querySelectorAll("audio"))audio.pause();};
  }, [active,section]);
  useEffect(() => {
    if (!active || !targetLane || (targetLane.index && targetLane.index!==index+1)) return;
    const key=targetLane.lane==="text" && targetLane.slot!=null?`caption-${targetLane.slot || 0}`:targetLane.lane==="layer"?`layer-${targetLane.layerId}`:targetLane.lane==="label"?`label-${targetLane.slot || 0}`:targetLane.lane;
    const control = panel.current?.querySelector(`[data-lane="${key}"]`);
    if (targetLane.lane==="references" && control) control.closest("details").open=true;
    if (targetLane.fromRail) return;
    control?.focus({ preventScroll: true });
    if (control) panel.current.scrollTop = control.getBoundingClientRect().top - panel.current.getBoundingClientRect().top + panel.current.scrollTop - 36;
  }, [active, targetLane,index]);
  const options = models.flatMap(model => model.voices.map(item => ({ provider:model.id,voiceRevision:model.revision,voice:item.id,label: `${model.label} · ${item.label}`, cost: model.cost })));
  const selected = options[voice], scene = scenes[index];
  const songs=musicChoices(zh,library);
  const track=songs.find(s=>s.id===music);
  const textLocked=file.locks?.includes("text"),voiceLocked=file.locks?.includes("voice");
  const musicLocked=file.locks?.includes("music"),scoreLocked=file.locks?.includes("score");
  const hasScore=file.score?.some(c=>!isEffect(c));
  const [layerScore,setLayerScore]=useState(()=>!!(file.music || file.musicAsset) && !!file.originalMusic);
  function chooseMusic(id,offset=0,region,upload) {
    if (musicLocked) return;
    // Synchronous changes share one undo group. Replacing music must not
    // silence the independent Foley stem or erase the source score.
    if ((id || upload) && hasScore && !scoreLocked) setOriginalMusic(layerScore);
    setMusic(id);setMusicAsset(upload?.id || null);setMusicDuration(upload?.duration || null);
    editBed({...defaultBed,offset,...(region?{region}:{})});
  }
  const clip={...file.scenes[index],...scene};
  if (clip.voiceId!==file.scenes[index].voiceId) {
    delete clip.voiceReview;delete clip.voiceTiming;delete clip.takes;delete clip.voiceDuration;delete clip.voiceTempo;delete clip.voiceSourceOffset;
  }
  const lengthOf=id=>sounds.find(a=>a.id===id)?.duration || measured[id];
  function fullRecording(a) {
    setSpeechFit(undefined);setSpeechFade({fadeIn:0,fadeOut:0});setSpeechAsset(a.id);
    setScenes(items=>items.map(s=>({...s,voiceId:null,voiceFit:undefined,voiceFade:undefined,voiceOffset:0})));
  }
  function audioUse(item,lane) {
    if (disabled || busy || file.locks?.includes(lane) || !item.duration) return;
    measure(previous=>({...previous,[item.id]:item.duration}));setError("");
    if (lane==="music") chooseMusic(null,0,null,item);
    else if (lane==="voice") fullRecording(item);
    else if (lane==="effects") {
      const at=Math.max(0,Math.min(clip.duration-.025,playhead()-clip.start));
      const placement=alignEffect(item,at,clip.duration);
      if (!placement || clip.locked || scene.fx.length>=12) return setError("ANIMATION_EFFECT_RANGE");
      setEffects(true);patch({fx:[...scene.fx,{asset:item.id,...placement,fadeIn:0,fadeOut:0,gain:.65}]});
    }
  }
  function metadata(event,id) {
    const seconds=event.currentTarget.duration;
    if (Number.isFinite(seconds)) measure(previous=>({...previous,[id]:seconds}));
  }
  const draft={scenes,speechFit,speechFade,music,musicAsset,speechAsset,effects,originalMusic,volume,scoreVolume,captions,voiceVolume,fxVolume,bed};
  const unfit=scenes.findIndex((s,i)=>s.voiceId && s.voiceId!==original[i].voiceId && lengthOf(s.voiceId)>file.scenes[i].duration-s.voiceOffset && !s.voiceFit);
  const unresolved=unfit>=0 || (speechAsset && speechAsset!==file.speechAsset && lengthOf(speechAsset)>duration && !speechFit);
  const issue=unresolved ? "ANIMATION_VOICE_LONG" : scenes.map((s,i)=>layerProblem(s.layers,file.scenes[i].duration)).find(Boolean) || mixProblem({...draft,musicDuration,speechDuration:speechAsset===file.speechAsset?file.speechDuration:undefined,scenes:scenes.map((s,i)=>({...file.scenes[i],...s,...(file.scenes[i].voiceId===s.voiceId?{}:{voiceDuration:null,takes:null})}))},duration);
  async function uploadAudio(file,accept,speech=false) {
    if (busy || !file) return;
    if (file.size>8388608 || !/\.mp3$/i.test(file.name)) {setError("ANIMATION_MEDIA_LIMIT");return;}
    const signal=controller.current.signal;
    setBusy(true);setError("");
    try {
      const response=await fetch(`/api/video/media?kind=animation&extension=mp3${speech?"&speech=1":""}`,{method:"POST",headers:audioNameHeader(file.name),body:file,signal});
      const data=await response.json();
      if (!response.ok || !data.id) throw new Error(data.code || "ANIMATION_MEDIA_MISSING");
      if (!signal.aborted) {accept(data);setSounds(list=>[{...data,kind:"upload",name:file.name},...list]);}
    } catch(error) {if (!signal.aborted) setError(error.message);}
    finally {if (!signal.aborted) setBusy(false);}
  }
  const pickedLayer=targetLane?.index===index+1 && targetLane.lane==="image" ? targetLane.layer:null;
  const imageLayout=scene.imageLayout || (pickedLayer?{...defaultBox,layer:pickedLayer,fit:pickedLayer==="background"?"cover":"contain"}:undefined);
  function patch(change) {
    const visual=change.imageId && imageLayout ? {imageLayout} : {};
    if (file.scenes[index].panels && "imageId" in change) visual.panels=file.scenes[index].panels.map(()=>({imageId:change.imageId}));
    setScenes(items=>items.map((item,i)=>i===index?{...item,...visual,...("voiceId" in change?{voiceFit:undefined}:{}),...change}:item));
  }
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    api("/api/animation/media", { signal: abort.signal }).then(data => {
      setAfter(data.after);setModels(data.voices); setImageCost(data.imageCost);
      setImages(data.assets.filter(a => a.contentType.startsWith("image/")));
      setSounds(data.assets.filter(a => a.contentType.startsWith("audio/")));
    }).catch(() => { if (!abort.signal.aborted) setError("ANIMATION_MEDIA_MISSING"); });
    api("/api/video/music?type=effect",{signal:abort.signal}).then(data=>setFxLibrary(data.tracks)).catch(()=>{});
    api("/api/video/music", { signal: abort.signal }).then(data => setLibrary(data.tracks)).catch(() => {});
    return () => abort.abort();
  }, []);
  async function loadMore() {
    if (!after || busy) return;
    setBusy(true);
    const signal=controller.current.signal;
    try {
      const result=await api(`/api/animation/media?after=${encodeURIComponent(after)}`,{signal});
      if (signal.aborted) return;
      const append=(items,kind)=>[...items,...result.assets.filter(a=>a.contentType.startsWith(kind) && !items.some(row=>row.id===a.id))];
      setAfter(result.after);setImages(items=>append(items,"image/"));setSounds(items=>append(items,"audio/"));
    } catch { if (!signal.aborted) setError("ANIMATION_MEDIA_MISSING"); }
    finally {if (!signal.aborted)setBusy(false);}
  }
  async function photo(id) {
    setBusy(true); setError("");
    try {
      const result = await api("/api/animation/stock", { method: "POST", body: { runId, ...(id ? { id } : { query }) }, signal: controller.current.signal });
      if (id) { patch({ imageId: result.id }); setImages(items => [{...result,kind:"stock",name:stock.find(s=>s.id===id)?.alt},...items]); }
      else setStock(result.items);
    } catch { setError("ANIMATION_STOCK_FAILED"); }
    finally { setBusy(false); }
  }
  async function generateAsset(tool, target, signal) {
    const body = { sessionId, runId, tool, ...(tool === "tts" ? { prompt: scenes[target].narration, voice:selected.voice,provider:selected.provider,voiceRevision:selected.voiceRevision,expectedCost: selected.cost } : { prompt, expectedCost: imageCost }) };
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
    if (tool === "tts") { setScenes(items => items.map((item, i) => i === target ? { ...item, voiceFit:undefined,voiceId: asset.id,voiceOffset:0 } : item)); setSounds(items => [asset, ...items]); }
    else { patch({ imageId: asset.id }); setImages(items => [asset, ...items]); }
  }
  async function narrateAll() {
    if (voiceLocked || busy || !selected || !missingVoices.length) return;
    const count = missingVoices.length, cost = count * selected.cost;
    if (!await ask(t(`用「${selected.label}」依次生成 ${count} 段缺失旁白，最多 ${cost} 积分。已配音的镜头不会覆盖。`, `Generate ${count} missing clips with ${selected.label} for up to ${cost} credits? Existing clips will not change.`))) return;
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
    if (busy || (tool==="tts" && voiceLocked)) return;
    if (!upload && !await ask(tool==="tts" ? t(`生成第 ${index+1} 镜录音，使用 ${selected.label}，消耗 ${selected.cost} 积分。仅保存到素材，应用前可试听。`,`Record shot ${index+1} with ${selected.label} for ${selected.cost} credits. Listen before applying.`) : t(`为第 ${index+1} 镜生成配图，消耗 ${imageCost} 积分，其他镜头不变。`,`Create an image for shot ${index+1} for ${imageCost} credits. Other shots will not change.`))) return;
    setBusy(true); setError("");
    const signal = controller.current.signal;
    try {
      if (upload) {
        const { assetId } = await uploadImage(upload);
        patch({ imageId: assetId }); setImages(items => [{ id: assetId,kind:"upload", name: upload.name }, ...items.filter(item => item.id !== assetId)]);
        return;
      }
      await generateAsset(tool, index, signal);
    } catch (failure) { if (!signal.aborted) setError(failure.code || failure.message); }
    finally { setBusy(false); }
  }
  const changedScript=scene.narration!==original[index].narration;
  const correctionText=changedScript?scene.narration.trim():spokenCaptions(scene.subtitles);
  const correctionAvailable=correctVoice && !speechAsset && !file.speechAsset && !scene.captionsLocked && !clip.locked && !file.scenes[index].captionsLocked &&
    !file.locks?.some(l=>l==="text" || l==="voice") && !!correctionText && correctionText!==original[index].narration;
  function correct() {
    panel.current.querySelectorAll("audio").forEach(a=>a.pause());
    correctVoice(index+1,{shotId:clip.shotId,text:correctionText,cues:changedScript?null:scene.subtitles,style:scene.captionStyle});
  }
  async function saveChanges() {
    if (scenes.some(s=>s.labels.some(label=>!label.text.trim()))) return setError("ANIMATION_INVALID_FILE");
    const waiveSpeech=!speechAsset && (!!file.speechAsset || scenes.some((s,i)=>!s.voiceId && !!original[i].voiceId));
    if (waiveSpeech && !await ask(t("本次修改会移除已有旁白。要把剩余人声和画面另存为部分配音或无人声版本吗？原版仍可恢复。","Some speech will be removed. Save a partial or unvoiced copy? The previous version remains available."),t("确认移除旁白","Remove narration?"))) return;
    save({...draft,waiveSpeech});
  }
  function assetLabel(items, id, fallback) {
    const i = items.findIndex(item => item.id === id);
    const asset = items[i];
    return asset?.name || asset?.title || `${fallback} ${String(i < 0 ? items.length + 1 : i + 1).padStart(2, "0")}`;
  }
  return <div onPlayCapture={e=>{for (const node of panel.current.querySelectorAll("audio")) if (node!==e.target) node.pause();}} ref={panel} className="an-mixer min-h-0 flex-1 overflow-y-auto text-xs text-secondary-text">
    {decision}
    {batch && <div className="mb-3 flex items-center justify-between" role="status"><span>{t("批量配音", "Narrating")} · {batch}</span>
      <button type="button" className={button} onClick={() => { stopBatch.current = true; setBatch(t("即将停止", "Stopping")); }}>{t("本段完成后停止", "Stop after this clip")}</button></div>}
    <fieldset disabled={disabled || busy} className="space-y-4 pb-3">
      <div className="an-shot-tools">
        <button type="button" disabled={!history.past.length} onClick={()=>dispatch({type:"undo"})}>{t("撤销","Undo")}</button>
        <button type="button" disabled={!history.future.length} onClick={()=>dispatch({type:"redo"})}>{t("重做","Redo")}</button>
        <button type="button" disabled={!dirty} onClick={async()=>{if(await ask(t("放弃本次素材、声音与字幕修改？已上传素材仍可复用。","Discard media, audio and subtitle edits? Uploads remain available.")))dispatch({type:"reset"});}}>{t("放弃修改","Discard edits")}</button>
      </div>
      <Choice zh={zh} className={`${field} w-full`} aria-label={t("当前分镜", "Scene")} value={index} onChange={event => setIndex(Number(event.target.value))}>
        {file.scenes.map((item, i) => <option key={i} value={i}>{i+1} · {item.title}</option>)}
      </Choice>
      {section==="voice" && <button type="button" className="an-primary-action" onClick={()=>openVoices(index+1)}>{t("试听音色与选择换声范围","Preview voices & choose scope")}</button>}
      <div className="space-y-3" hidden={section!=="assets" && section!=="captions"}>
      <div className="flex flex-wrap gap-3">
        <label hidden={section!=="assets"}>{t("入场", "Entrance")} <Choice zh={zh} className={field} value={scene.transition} disabled={file.scenes[index].locked} onChange={event => patch({ transition: event.target.value })}>{[["cut", "切入"], ["fade", "淡入"], ["slide", "滑入"]].map(([key, name]) => <option key={key} value={key}>{t(name, key)}</option>)}</Choice></label>
        <label hidden={section!=="captions"}>{t("全片字幕", "Captions")} <Choice zh={zh} data-lane="text" disabled={textLocked} className={field} value={captions} onChange={event => setCaptions(event.target.value)}>{[["off", "关闭"], ["outline", "白字描边"], ["panel", "半透明底"], ["top", "顶部"]].map(([key, name]) => <option key={key} value={key}>{t(name, key)}</option>)}</Choice></label>
      </div>
      </div>
      <div className="space-y-3" hidden={section!=="assets"}>
      <MediaShelf locate={locate} setScenes={setScenes} protectedIds={new Set([...history.past,...history.future].flatMap(referencedIds))} onRemoved={id=>{
        setImages(items=>items.filter(a=>a.id!==id));setSounds(items=>items.filter(a=>a.id!==id));
      }} original={file.scenes} {...{zh,scenes,images,sounds,patch,speechAsset,musicAsset,audioUse,loadMore}} locks={file.locks} disabled={disabled || busy} current={index} locked={!!file.scenes[index].locked} more={!!after}/>
      <LayerStack key={`${index}-${targetLane?.layerId || ""}`} scene={clip} {...{zh,images,patch,file,width,height,captions}} target={targetLane?.index===index+1 ? targetLane:null}/>
      <MotionEditor key={`motion-${index}`} source={file.sources?.[`scenes/${index+1}.json`]} scene={clip} edits={scene.motions} {...{patch,zh}}/>
      <TextLayers scene={file.scenes[index]} edits={scene.labels} {...{patch,zh}}/>
      </div>
      <div className="space-y-3" hidden={section!=="voice" && section!=="captions"}>
      {(textLocked || voiceLocked) && <p role="status">{[textLocked && t("字幕轨已锁定","Captions locked"),voiceLocked && t("人声轨已锁定","Voice locked"),t("请先在时间轴解锁。","Unlock in the timeline to edit.")].filter(Boolean).join(" · ")}</p>}
      <fieldset hidden={section!=="captions"} disabled={textLocked}><CaptionEditor key={`caption-${index}`} scene={clip} {...{patch,width,zh}} mode={captions}
        seek={time=>seek(index,time)} applyAll={captionStyle=>setScenes(items=>items.map(s=>s.captionsLocked?s:{...s,captionStyle,subtitles:s.subtitles?.map(c=>({...c,style:undefined})) ?? null}))}/></fieldset>
      <label className="block">{t("修改朗读稿 · 需重新配音", "Narration edits require new speech")} · {file.scenes[index].duration}s<textarea disabled={textLocked || voiceLocked} data-lane="voice" className={`${field} mt-2 w-full`} rows={3} value={scene.narration} maxLength={400} onChange={event => patch({ narration: event.target.value, voiceId: null,voiceOffset:0 })} /></label>
      {correctionAvailable && <section className="an-script-note">
        <p>{changedScript?t("用修改后的朗读稿重新生成本镜字幕与人声；手改分句和逐句样式保留在原版。","Use the revised script for new speech and captions. Manual breaks and per-line styles stay in the original."):t("也可以按修改后的字幕重录这一镜。保留断句与样式，按新录音对齐时间。","Re-record this shot from the captions. Keep breaks and styles and align to the new take.")}</p>
        {correctionText.length>400 || !validCaptions(scene.subtitles,clip.duration)?<p role="alert">{t("请检查字幕时间和字数，朗读稿最多 400 字。","Check cue timing and the 400-character script limit.")}</p>:
          !canCorrect(history.base,history.present,index)?<p>{t("请先保存或撤销其他编辑，避免覆盖。","Save or undo unrelated edits first.")}</p>:
          <button type="button" className="text-primary" onClick={correct}>{t("同时修正朗读 · 先试听与核价","Correct speech too · review price")}</button>}
      </section>}
      </div>
      <div className="space-y-3" hidden={section!=="voice"}>
      <fieldset disabled={voiceLocked} className="space-y-3">
      <div className="an-mix-options">
        <label>{t("全片人声音量","Voice bus")} · {Math.round(voiceVolume*100)}%<input type="range" min={.01} max={1} step={.01} value={voiceVolume} onChange={e=>setVoiceVolume(Number(e.target.value))}/></label>
        {scene.voiceId && <><OffsetEditor voice={clip} patch={patch} zh={zh}/>
          <VoiceFades value={scene.voiceFade || (clip.takes?.length?{fadeIn:clip.takes[0].fadeIn || 0,fadeOut:clip.takes.at(-1).fadeOut || 0}:undefined)} change={voiceFade=>patch({voiceFade})} zh={zh} locked={file.locks?.includes("voice")}/></>}
        {speechAsset && <VoiceFades value={speechFade} change={setSpeechFade} zh={zh} locked={file.locks?.includes("voice")}/>}
        <div className="an-shot-tools">
          {!speechAsset && <label className="an-file">{t("本镜录音","Shot recording")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e=>{uploadAudio(e.target.files?.[0],a=>patch({voiceId:a.id,voiceOffset:0}),true);e.target.value="";}}/></label>}
          <label className="an-file">{t("整轨旁白","Full narration")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={async e=>{
            const file=e.target.files?.[0];e.target.value="";
            if (!file || (scenes.some(s=>s.voiceId) && !await ask(t("整轨录音会替代所有逐镜人声，原版仍保留。继续吗？","Replace all per-shot voices with one recording? The original version will remain.")))) return;
            uploadAudio(file,fullRecording,true);
          }}/></label>
        </div>
      </div>
      {!speechAsset && <div className="flex flex-wrap gap-2">
        {selected && <details className="w-full"><summary>{t("使用单独的配音工具","Use the separate speech tool")}</summary><Choice zh={zh} aria-label={t("工具音色", "Tool voice")} className={field} value={voice} onChange={event => setVoice(Number(event.target.value))}>{options.map((item, i) => <option key={i} value={i}>{item.label}</option>)}</Choice>
          <button className={button} disabled={!scene.narration.trim()} onClick={() => addMedia("tts")}>{t("生成配音", "Generate voice")} · {selected.cost} {t("积分", "credits")}</button>
        {missingVoices.length > 1 && <button type="button" className={button} onClick={narrateAll}>{t(`补齐 ${missingVoices.length} 段旁白 · 最多 ${missingVoices.length * selected.cost} 积分`, `Narrate ${missingVoices.length} clips · up to ${missingVoices.length * selected.cost} credits`)}</button>}
        </details>}
        <Choice zh={zh} aria-label={t("复用音频", "Reuse audio")} className={field} value={scene.voiceId || ""} onChange={event => patch({ voiceId: event.target.value || null,voiceOffset:0 })}><option value="">{t("无配音", "No voice")}</option>{[...new Set([...sounds.map(s => s.id), scene.voiceId].filter(Boolean))].map(id => <option value={id} key={id}>{assetLabel(sounds, id, t("音频", "Audio"))}</option>)}</Choice>
      </div>}
      {scene.voiceId && <>{scene.voiceId===original[index].voiceId?<TakePlayer scene={clip} file={{voiceVolume}} zh={zh} active={active && section==="voice"}/>:<audio controls preload="metadata" src={assetUrl(scene.voiceId)} onLoadedMetadata={e=>metadata(e,scene.voiceId)} className="h-9 w-full min-w-0" />}{scene.voiceId!==original[index].voiceId && <RecordingFit seconds={lengthOf(scene.voiceId)} slot={clip.duration-clip.voiceOffset} total={duration} locked={file.locks?.length || file.scenes.slice(index).some(s=>s.locked || s.captionsLocked)} value={scene.voiceFit} change={voiceFit=>patch({voiceFit})} zh={zh}/>}</>}
      </fieldset>
      </div>
      <div className="space-y-3" hidden={section!=="assets"}>
      <fieldset disabled={file.scenes[index].locked} className="space-y-2 border-t border-divider pt-3">
        <ImageLayout scene={file.scenes[index]} value={imageLayout} {...{patch,zh}}/>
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
      </fieldset>
      </div>
      <div className="space-y-3" hidden={section!=="effects" && section!=="music"}>
      <div className="flex flex-wrap gap-3 text-xs">
        <label hidden={section!=="music"}><input type="checkbox" checked={originalMusic} disabled={scoreLocked} onChange={e=>{setOriginalMusic(e.target.checked);setLayerScore(e.target.checked);}}/> {t("原创配乐", "Original score")}</label>
        <label hidden={section!=="effects"}><input type="checkbox" checked={effects} disabled={file.locks?.includes("effects")} onChange={e => setEffects(e.target.checked)}/> {t("动作音效", "Effects")}</label>
      </div>
      </div>
      <div className="space-y-3" hidden={section!=="effects"}>
      <fieldset disabled={file.locks?.includes("effects") || file.scenes[index].locked}><EffectsEditor key={`fx-${index}`} source={file.sources?.[`scenes/${index+1}.json`]} {...{zh,patch,playhead,fxVolume,setFxVolume,fxLibrary,seek}} scene={clip} enable={()=>setEffects(true)} upload={uploadAudio}/></fieldset>
      </div>
      <div className="space-y-3" hidden={section!=="voice"}>
      {speechAsset && <div><audio controls preload="metadata" className="w-full" src={assetUrl(speechAsset)} onLoadedMetadata={e=>metadata(e,speechAsset)}/>
        {speechAsset!==file.speechAsset && <RecordingFit whole seconds={lengthOf(speechAsset)} slot={duration} total={duration} locked={file.locks?.length || file.scenes.at(-1).locked || file.scenes.at(-1).captionsLocked} value={speechFit} change={setSpeechFit} zh={zh}/>}<button type="button" className={button} disabled={voiceLocked} onClick={() => {setSpeechAsset(null);setSpeechFit(undefined);setSpeechFade(undefined);}}>{t("移除整片旁白后可逐镜配音", "Remove full voice track for per-shot speech")}</button></div>}
      </div>
      <div className="space-y-3" hidden={section!=="music"}>
      {musicAsset && <div><audio controls className="w-full" src={assetUrl(musicAsset)}/><button type="button" className={button} disabled={musicLocked} onClick={()=>chooseMusic(null)}>{t("移除上传的背景音乐", "Remove uploaded music")}</button></div>}
      {file.score?.length > 0 && <label className="flex items-center gap-3 border-t border-divider pt-3 text-xs">
        {t("原创配乐与音效", "Original score & effects")}
        <input data-lane="score" disabled={scoreLocked} className="min-w-0 flex-1" type="range" min={0} max={1} step={0.01} value={scoreVolume} onChange={event => setScoreVolume(Number(event.target.value))} />
        {Math.round(scoreVolume * 100)}%
      </label>}
      {musicLocked && <p>{t("配乐轨已锁定，请先在时间轴解锁。","Unlock the music lane in the timeline to edit.")}</p>}
      <fieldset disabled={musicLocked} className="space-y-2">
      {hasScore && (scoreLocked?<p>{t("原创乐谱已锁定。新配乐不会改变原轨的开关。","The score is locked and will keep its current state.")}</p>:
        <label className="flex flex-wrap items-center gap-2">{t("选新配乐时","When selecting music")}
          <Choice zh={zh} value={layerScore?"layer":"replace"} onChange={e=>setLayerScore(e.target.value==="layer")}>
            <option value="replace">{t("替换原创配乐，保留音效","Replace score, keep effects")}</option>
            <option value="layer">{t("与原创配乐叠加","Layer with score")}</option>
          </Choice>
        </label>)}
      {hasScore && originalMusic && (music || musicAsset) && <small>{t("两轨配乐同时播放，请试听音量。","Both music tracks are active. Check levels in preview.")}</small>}
      <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-3"><Choice zh={zh} data-lane="music" aria-label={t("背景音乐", "Music")} className={field} value={music || ""} onChange={event=>chooseMusic(event.target.value || null)}><option value="">{t("无背景音乐", "No music")}</option>{songs.map(track => <option key={track.id} value={track.id}>{track.name}</option>)}</Choice>
        {(music || musicAsset) && <>{music && <audio className="h-9 w-full min-w-0" controls src={musicURL(music)} />}<input type="range" aria-label={t("音乐音量", "Music volume")} min={0} max={1} step={0.01} value={volume} onChange={event => setVolume(Number(event.target.value))} />{Math.round(volume*100)}%</>}
      </div>
      <MusicBrowser expanded {...{songs,zh}} selected={music} allowOffset context={{duration,prompt:[file.title,...file.scenes.map(s=>s.title)].join(" "),tone:file.directionTone,spoken:!!speechAsset || scenes.some(s=>s.voiceId)}} choose={chooseMusic}/>
      <label className="an-file"><Upload size={14}/>{t("上传配乐 MP3","Upload music MP3")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e=>{
        uploadAudio(e.target.files?.[0],a=>chooseMusic(null,0,null,a));e.target.value="";
      }}/></label>
      {musicAsset && musicDuration>=.5 && <LoopPicker key={musicAsset} src={assetUrl(musicAsset)} duration={musicDuration} initial={bed.region} zh={zh} apply={region=>editBed({...bed,region:region || undefined,loop:true,offset:region?.from || 0})}/>}
      {(music || musicAsset) && <BedEditor value={bed} change={editBed} duration={duration} sourceDuration={track?.duration || musicDuration} zh={zh}/>}
      <label className="block"><input type="checkbox" checked={bed.duck} onChange={e=>editBed({...bed,duck:e.target.checked})}/> {t("人声出现时降低配乐和音效","Duck music and effects under speech")}</label>
      </fieldset>
      </div>
      {issue && <p role="alert">{animationMessage(issue,zh)}</p>}
      {unfit>=0 && index!==unfit && <button type="button" className={button} onClick={()=>setIndex(unfit)}>{t(`处理第 ${unfit+1} 镜超长录音`,`Resolve long take in shot ${unfit+1}`)}</button>}
      {combined && <p role="status">{t("分镜也有修改。素材按原镜头编辑，预览和保存时跟随新顺序，一起生成一个版本。","Board edits pending. Edit media on the original shots; preview and save the new order and mix in one version.")}</p>}
      <button type="button" className={button} disabled={!!issue || busy} onClick={()=>{panel.current.querySelectorAll("audio").forEach(a=>a.pause());review(draft,index);}}>{t("试听混音与字幕 · 不保存","Preview edits without saving")}</button>
      <button disabled={!!issue || !dirty || busy || scenes.some((s,i)=>!validCaptions(s.subtitles,file.scenes[i].duration)) || Boolean(speechAsset && scenes.some(item => item.voiceId))} className="an-save rounded-lg bg-primary px-4 py-2 text-primary-btn-text disabled:opacity-50" onClick={saveChanges}>{busy ? t("正在处理素材…", "Processing media…") : combined && dirty?t("一起保存分镜和混剪","Save board and mix"):t("保存为新版本并预览", "Save a new version and preview")}</button>
      {error && <p role="alert">{animationMessage(error, zh)}</p>}
    </fieldset>
  </div>;
}
