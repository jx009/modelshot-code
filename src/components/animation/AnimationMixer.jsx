"use client";
import {ArtEdit,useArtQuote} from "@/components/video/IllustrationControls";
import {scoreLabel,scoreStyleIds} from "@/lib/video/score-styles";
import {planSeconds} from "@/lib/video/shot-plan";
import {alignEffect} from "@/lib/video/motion-edit";
import {audioNameHeader} from "@/lib/video/audio-profile";
import {referencedIds} from "@/lib/video/clip-sources";
import {mixHistory,mixReducer} from "@/lib/video/mix-history";
import {volumeFields} from "@/lib/video/track-volume";
import {canCorrect,spokenCaptions} from "@/lib/video/voice-correction";
import MotionEditor from "./MotionEditor";
import LoopPicker from "./LoopPicker";
import StudioAudio from "./StudioAudio";
import MusicBrowser,{songTitle} from "./MusicBrowser";
import RecordingFit from "./RecordingFit";
import TakePlayer from "./TakePlayer";
import VoicePicker from "./VoicePicker";
import LayerStack from "./LayerStack";
import {layerProblem} from "@/lib/video/scene-layers";
import MediaShelf from "./MediaShelf";
import {TextLayers, ImageLayout,defaultBox} from "./SceneLayers";
import {Level,BedEditor,EffectsEditor,OffsetEditor,VoiceFades} from "./AudioEdits";
import {defaultBed,isEffect,mixProblem} from "@/lib/video/audio-plan";
import {musicChoices,musicURL} from "@/lib/video/audio-library";
import CaptionEditor from "./CaptionEditor";
import { validCaptions } from "@/lib/video/animation-director";
import { Choice, useDecision } from "./DirectorControls";

import { useEffect, useImperativeHandle, useRef, useState, useReducer } from "react";
import { Music, Undo2, Redo2, Upload, ChevronDown, FileText, Eye, Save, Ban, Trash2, Blend } from "lucide-react";
import { api, requestKey, terminalStatus } from "@/lib/client-api";
import { uploadImage } from "@/lib/upload-image";
import { animationMessage } from "./messages";
import { tourLabel } from "@/lib/video/tour-scene";
import { replayLabel } from "@/lib/video/replay-scene";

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

export default function AnimationMixer({ saveArt,ratio,ref,openVoices,library:voiceLibrary,refreshVoices,onListen,combined,correctVoice,recovered,file, width, height, locate, seek, playhead, review, sessionId, runId, usage, zh, save, disabled, onState, active, index, setIndex, targetLane }) {
  const [ask,decision] = useDecision(zh);
  const t = (cn, en) => zh ? cn : en;
  const section=mixerSection(targetLane?.lane);
  const [original] = useState(() => file.scenes.map(scene => ({ labels:[],voiceFade:scene.voiceFade,panels:scene.panels?.map(p=>({imageId:p.imageId ?? null})),layers:scene.layers || [],imageLayout:scene.imageLayout,voiceOffset:scene.voiceOffset||0, voiceGain:scene.voiceGain??1,fx:scene.fx||[], subtitles:scene.subtitles ?? null,captionStyle:scene.captionStyle ?? null,captionsLocked:!!scene.captionsLocked,...(scene.tour?{screenDemo:!scene.tour.off}:{}),narration: scene.narration || "", imageId: scene.imageId || null, voiceId: scene.voiceId || null, transition: scene.transition || "cut" })));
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
  const duration=planSeconds(file.scenes);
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
  useEffect(() => {
    const container=panel.current;
    if (active) container.scrollTop=0;
    return ()=>{for(const audio of container.querySelectorAll("audio"))audio.pause();};
  }, [active,section]);
  useEffect(() => {
    if (!active || !targetLane || (targetLane.index && targetLane.index!==index+1)) return;
    if(file.illustration && ["references","image"].includes(targetLane.lane)) {
      panel.current.scrollTop=0;
      return;
    }
    if (section==="music") {
      panel.current.scrollTop=0;
      if (!targetLane.fromRail) panel.current.querySelector(".vt-soundtrack")?.focus({preventScroll:true});
      return;
    }
    const key=targetLane.lane==="text" && targetLane.slot!=null?`caption-${targetLane.slot || 0}`:targetLane.lane==="layer"?`layer-${targetLane.layerId}`:targetLane.lane==="label"?`label-${targetLane.slot || 0}`:targetLane.lane;
    const control = panel.current?.querySelector(`[data-lane="${key}"]`);
    if (targetLane.lane==="references" && control) control.closest("details").open=true;
    if (targetLane.fromRail) return;
    control?.focus({ preventScroll: true });
    if (control) panel.current.scrollTop = control.getBoundingClientRect().top - panel.current.getBoundingClientRect().top + panel.current.scrollTop - 36;
  }, [active, targetLane,index,section,file.illustration]);
  const options = models.flatMap(model => model.voices.map((item,i) => ({ provider:model.id,voiceRevision:model.revision,voice:item.id,label: `${model.label} · ${item.label && item.label!==item.id?item.label:t(`音色 ${i+1}`,`Voice ${i+1}`)}`, cost: model.cost })));
  const selected = options[voice], scene = scenes[index];
  const songs=musicChoices(zh,library);
  const track=songs.find(s=>s.id===music);
  const textLocked=file.locks?.includes("text"),voiceLocked=file.locks?.includes("voice");
  const musicLocked=file.locks?.includes("music"),scoreLocked=file.locks?.includes("score");
  const {recompose}=history.present;
  const canCompose=!!file.arrangement && !file.manualScore;
  const locked=musicLocked || scoreLocked;
  const blockedScore=locked || file.scenes.some(s=>s.locked);
  const authoredScore=file.hasScore || file.score?.some(c=>!isEffect(c));
  const hasScore=authoredScore || canCompose && !blockedScore && !file.originalMusic;
  const scoreOn=!!(originalMusic && (hasScore || recompose)), songOn=!!(music || musicAsset);
  const chosenStyle=recompose?.style || file.arrangement?.style || "";

  function chooseMusic(id,offset=0,region,upload) {
    if (locked) return;
    // The reducer groups these changes into one undo step. Never touch FX or speech.
    setOriginalMusic(false);
    change("recompose")(undefined);
    setMusic(id);setMusicAsset(upload?.id || null);setMusicDuration(upload?.duration || null);
    if ((id || upload) && volume===0) setVolume(.18);
    editBed({...defaultBed,duck:bed.duck,offset,...(region?{region}:{})});
  }
  function restoreScore() {
    if (locked || !hasScore) return;
    if (songOn) chooseMusic(null);
    setOriginalMusic(true);
    if (scoreVolume===0) setScoreVolume(1);
  }
  function newScore(style) {
    if (blockedScore || !style) return;
    restoreScore();
    change("recompose")({style,take:(recompose?.take || 0)%1000000+1});
  }
  const clip={...file.scenes[index],...scene};
  const [artSelection,selectArt]=useState({});
  const isArt=!!(file.illustration && file.scenes[index]?.panels?.[0]?.illustration && saveArt);
  const artQuote=useArtQuote(ratio,isArt && active && section==="assets");
  const artIndex=artSelection.shot===index && artSelection.target===targetLane ? artSelection.part:
    targetLane?.index===index+1 && file.scenes[index].panels?.[targetLane.part]?targetLane.part:0;
  // Sliced shots can be two halves of one continuous camera move.
  const canDissolve=(item,i)=>i>0 && (item.transition || "cut")==="cut" &&
    [file.scenes[i-1],file.scenes[i]].every(s=>s.ready && !s.locked && !s.panels);
  const cutCount=section==="assets" && !combined?scenes.filter(canDissolve).length:0;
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
  const draft={scenes,...(originalMusic && recompose?{recompose}:{}),speechFit,speechFade,music,musicAsset,speechAsset,effects,originalMusic,volume,scoreVolume,captions,voiceVolume,fxVolume,bed};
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
    if (isArt && "imageId" in change) {
      if(!change.imageId || clip.locked || file.locks?.includes("visual")) return;
      const panels=scene.panels.map((panel,i)=>i===artIndex?{imageId:change.imageId}:panel);
      change={...change,panels,imageId:panels[0].imageId};
    } else if (file.scenes[index].panels && "imageId" in change) visual.panels=file.scenes[index].panels.map(()=>({imageId:change.imageId}));
    setScenes(items=>items.map((item,i)=>i===index?{...item,...visual,...("voiceId" in change?{voiceFit:undefined}:{}),...change}:item));
  }
  // A timeline level edit needs the history but not the asset catalogs.
  useEffect(()=>()=>{controller.current?.abort();controller.current=null;},[]);
  useEffect(() => {
    if (!active || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    api("/api/animation/media", { signal: abort.signal }).then(data => {
      setAfter(data.after);setModels(data.voices); setImageCost(data.imageCost);
      setImages(data.assets.filter(a => a.contentType.startsWith("image/")));
      setSounds(data.assets.filter(a => a.contentType.startsWith("audio/")));
    }).catch(() => { if (!abort.signal.aborted) setError("ANIMATION_MEDIA_MISSING"); });
    api("/api/video/music?type=effect",{signal:abort.signal}).then(data=>setFxLibrary(data.tracks)).catch(()=>{});
    api("/api/video/music", { signal: abort.signal }).then(data => setLibrary(data.tracks)).catch(() => {});
  }, [active]);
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
  const canRecordEdit=changedScript && correctionAvailable && correctionText.length<=400 && validCaptions(scene.subtitles,clip.duration) && canCorrect(history.base,history.present,index);
  const voiceReason=voiceLocked?t("人声轨已锁定，请先在时间轴解锁。","Unlock the voice track first."):
    speechAsset || file.speechAsset?t("请先移除整轨旁白并保存，再逐镜换声。","Remove the full recording and save before replacing individual takes."):
    !scene.narration.trim()?t("本镜还没有旁白，请在下方填写文稿。","Add narration below for this shot."):
    combined || (dirty && !canRecordEdit)?t("可免费听样音。换声前请先保存或撤销其他修改。","Save or undo other edits before replacing speech."):null;
  function correct(initialVoice) {
    panel.current.querySelectorAll("audio").forEach(a=>a.pause());
    correctVoice(index+1,{shotId:clip.shotId,text:correctionText,cues:changedScript?null:scene.subtitles,style:scene.captionStyle},initialVoice);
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
  const invalidCue=scenes.findIndex((s,i)=>!validCaptions(s.subtitles,file.scenes[i].duration));
  const conflictedVoice=Boolean(speechAsset && scenes.some(item=>item.voiceId));
  const blocked=disabled || busy || !!issue || invalidCue>=0 || conflictedVoice;
  useEffect(()=>{onState({id:file.id,busy,dirty,blocked,draft:dirty?history.present:null});},[busy,dirty,blocked,file.id,onState,history.present]);
  useImperativeHandle(ref,()=>({
    id:file.id,
    save(){if (dirty && !blocked) return saveChanges();},
    setLevel(lane,value) {
      if (disabled || busy || file.locks?.includes(lane) || !Object.hasOwn(volumeFields,lane)) return;
      if (!Number.isFinite(value) || value<(lane==="voice" ? .01 : 0) || value>1) return;
      dispatch({key:volumeFields[lane],value,group:{}});
    },
  }));
  const fixCaption=invalidCue>=0 && (section!=="captions" || index!==invalidCue);
  const fixTake=unfit>=0 && (section!=="voice" || index!==unfit);
  const musicTitle=musicAsset?sounds.find(a=>a.id===musicAsset)?.name || t("上传的配乐","Uploaded music"):track?songTitle(track):t("曲库配乐","Library track");
  const scoreTitle=scoreLabel(chosenStyle,zh) || (file.manualScore?t("手动编曲","Custom score"):t("原版乐谱","Original score"));
  const musicEdited=["music","musicAsset","volume","originalMusic","scoreVolume","bed","recompose"].some(k=>history.present[k]!==history.base[k]);
  return <div className="vt-mixer-shell">
  <div onPlayCapture={e=>{for (const node of panel.current.querySelectorAll("audio")) if (node!==e.target) node.pause();}} ref={panel} data-section={section} className="an-mixer min-h-0 flex-1 overflow-y-auto text-xs text-secondary-text">
    {decision}
    {batch && <div className="mb-3 flex items-center justify-between" role="status"><span>{t("批量配音", "Narrating")} · {batch}</span>
      <button type="button" className={button} onClick={() => { stopBatch.current = true; setBatch(t("即将停止", "Stopping")); }}>{t("本段完成后停止", "Stop after this clip")}</button></div>}
    <fieldset disabled={disabled || busy} className="vt-mixer-fields">
      {(dirty || history.past.length>0 || history.future.length>0) && <div className="vt-history">
        <span>{t("编辑记录","History")}</span>
        <button type="button" aria-label={t("撤销","Undo")} title={t("撤销","Undo")} disabled={!history.past.length} onClick={()=>dispatch({type:"undo"})}><Undo2 size={15}/></button>
        <button type="button" aria-label={t("重做","Redo")} title={t("重做","Redo")} disabled={!history.future.length} onClick={()=>dispatch({type:"redo"})}><Redo2 size={15}/></button>
        <button type="button" disabled={!dirty} onClick={async()=>{if(await ask(t("放弃本次素材、声音与字幕修改？已上传素材仍可复用。","Discard media, audio and subtitle edits? Uploads remain available.")))dispatch({type:"reset"});}}>{t("放弃修改","Discard")}</button>
      </div>}
      {section!=="music" && <div className="vt-field"><span>{t("当前分镜","Scene")}</span>
      <Choice zh={zh} className={`${field} w-full`} aria-label={t("当前分镜", "Scene")} value={index} onChange={event => setIndex(Number(event.target.value))}>
        {file.scenes.map((item, i) => <option key={i} value={i}>{i+1} · {item.title}</option>)}
      </Choice></div>}
      {active && section==="voice" && <VoicePicker key={clip.shotId} library={voiceLibrary} {...{zh,onListen}} refresh={refreshVoices} speaker={clip.voiceId===original[index].voiceId?clip.speaker:null}
        reason={voiceReason} correction={canRecordEdit} review={key=>canRecordEdit?correct(key):openVoices(index+1,key)}/>}
      {section==="assets" && file.scenes[index].tour && <div className="vt-field"><span>{t("画面来源","Picture")}</span>
        <Choice zh={zh} aria-label={t("画面来源","Picture")} value={scene.screenDemo===false?"drawing":"screen"} disabled={clip.locked}
          title={tourLabel(file.scenes[index].tour)} onChange={event=>patch({screenDemo:event.target.value==="screen"})}>
          <option value="screen">{t("本站真实页面","Real interface")}</option>
          <option value="drawing">{t("示意图","Illustration")}</option>
        </Choice></div>}
      {section==="assets" && file.scenes[index].replay && <div className="vt-field"><span>{t("画面来源","Picture")}</span>
        <Choice zh={zh} aria-label={t("画面来源","Picture")} value={(scene.screenDemo ?? !file.scenes[index].replay.off)?"screen":"drawing"} disabled={clip.locked}
          title={replayLabel(file.scenes[index].replay,zh)} onChange={event=>patch({screenDemo:event.target.value==="screen"})}>
          <option value="screen">{t("我的操作截图","My screenshots")}</option>
          <option value="drawing">{t("示意图","Illustration")}</option>
        </Choice></div>}
      {section==="assets" && scenes.length>1 && <div>
        {index>0 && <div className="vt-field"><span>{t("画面转场", "Transition")}</span>
          <Choice zh={zh} aria-label={t("画面转场", "Transition")} value={scene.transition || "cut"} disabled={clip.locked} onChange={event=>patch({transition:event.target.value})}>
            <option value="cut">{t("直接切换","Cut")}</option>
            <option value="fade">{t("柔和叠化","Dissolve")}</option>
            <option value="slide">{t("滑入","Slide")}</option>
          </Choice></div>}
        {cutCount>0 && <button type="button" className="vt-link" onClick={()=>setScenes(items=>items.map((item,i)=>canDissolve(item,i)?{...item,transition:"fade"}:item))}>
          <Blend size={15}/>{t(`将 ${cutCount} 处硬切改为叠化`,`Dissolve ${cutCount} ${cutCount===1?"cut":"cuts"}`)}
        </button>}
      </div>}
      {section==="captions" && <fieldset disabled={textLocked} className="vt-presets">
        <legend>{t("全片字幕样式","Film captions")}</legend>
        {[["off","关闭","Off"],["outline","描边","Outline"],["panel","底色","Panel"],["top","顶部","Top"]].map(([key,cn,en])=>
          <button type="button" key={key} data-preset={key} data-lane={captions===key?"text":undefined} aria-pressed={captions===key} onClick={()=>setCaptions(key)}>
            <span aria-hidden="true">{key==="off"?<Ban size={16}/>:<b>Aa</b>}</span>{t(cn,en)}
          </button>)}
      </fieldset>}
      <div className="space-y-3" hidden={section!=="assets"}>
      {isArt && active && section==="assets" && <ArtEdit key={file.id+"-"+index+"-"+artIndex} scene={file.scenes[index]} current={scene.panels} index={artIndex} choose={part=>selectArt({shot:index,part,target:targetLane})}
        {...{file,zh}} quote={artQuote} disabled={disabled || busy || dirty || combined || clip.locked || file.locks?.includes("visual")} seek={at=>seek(index,at)} save={saveArt}/>}
      <MediaShelf picture={isArt?artIndex:undefined} upload={file=>addMedia(null,file)} locate={locate} setScenes={setScenes} protectedIds={new Set([...history.past,...history.future].flatMap(referencedIds))} onRemoved={id=>{
        setImages(items=>items.filter(a=>a.id!==id));setSounds(items=>items.filter(a=>a.id!==id));
      }} original={file.scenes} {...{zh,scenes,images,sounds,patch,speechAsset,musicAsset,audioUse,loadMore}} locks={scoreLocked?[...file.locks,"music"]:file.locks} disabled={disabled || busy} current={index} locked={!!file.scenes[index].locked} more={!!after}/>
      <LayerStack key={`${index}-${targetLane?.layerId || ""}`} scene={clip} {...{zh,images,patch,file,width,height,captions}} target={targetLane?.index===index+1 ? targetLane:null}/>
      {!isArt && <MotionEditor key={`motion-${index}`} source={file.sources?.[`scenes/${index+1}.json`]} scene={clip} edits={scene.motions} {...{patch,zh}}/>}
      <TextLayers scene={file.scenes[index]} edits={scene.labels} {...{patch,zh}}/>
      </div>
      <div className="space-y-3" hidden={section!=="voice" && section!=="captions"}>
      {(textLocked || voiceLocked) && <p role="status">{[textLocked && t("字幕轨已锁定","Captions locked"),voiceLocked && t("人声轨已锁定","Voice locked"),t("请先在时间轴解锁。","Unlock in the timeline to edit.")].filter(Boolean).join(" · ")}</p>}
      {clip.locked && <p role="status">{t("本镜已锁定，请先在时间轴解锁。","Unlock this shot in the timeline to edit.")}</p>}
      <fieldset hidden={section!=="captions"} disabled={textLocked || clip.locked}>
        <CaptionEditor key={`caption-${index}`} scene={clip} {...{patch,width,zh}} mode={captions}
          seek={time=>seek(index,time)} applyAll={captionStyle=>setScenes(items=>items.map((s,i)=>s.captionsLocked || file.scenes[i].locked?s:{...s,captionStyle,subtitles:s.subtitles?.map(c=>({...c,style:undefined})) ?? null}))}/>
      </fieldset>
      <details className="vt-narration" key={`${section}-${index}`} open={section==="voice" || changedScript}>
        <summary className="vt-fold"><FileText size={15}/><span>{t("旁白文稿","Narration")}</span><small>{t("需重新配音","Re-record")}</small><ChevronDown size={15}/></summary>
        <p>{scene.captionsLocked?t("请先解锁本镜字幕。","Unlock this shot’s captions first."):t("修改文稿会移除草稿中本镜的录音。","Editing the script removes this shot’s recording from the draft.")}</p>
        <textarea aria-label={t("旁白文稿","Narration")} disabled={textLocked || voiceLocked || clip.locked || scene.captionsLocked} data-lane="voice" className="w-full" rows={4} value={scene.narration} maxLength={400} onChange={event=>patch({narration:event.target.value,voiceId:null,voiceOffset:0})}/>
      </details>
      {correctionAvailable && !(section==="voice" && canRecordEdit && voiceLibrary?.length) && <section className="an-script-note">
        <p>{changedScript?t("用修改后的朗读稿重新生成本镜字幕与人声；手改分句和逐句样式保留在原版。","Use the revised script for new speech and captions. Manual breaks and per-line styles stay in the original."):t("也可以按修改后的字幕重录这一镜。保留断句与样式，按新录音对齐时间。","Re-record this shot from the captions. Keep breaks and styles and align to the new take.")}</p>
        {correctionText.length>400 || !validCaptions(scene.subtitles,clip.duration)?<p role="alert">{t("请检查字幕时间和字数，朗读稿最多 400 字。","Check cue timing and the 400-character script limit.")}</p>:
          !canCorrect(history.base,history.present,index)?<p>{t("请先保存或撤销其他编辑，避免覆盖。","Save or undo unrelated edits first.")}</p>:
          <button type="button" className="text-primary" onClick={()=>correct()}>{t("同时修正朗读 · 先试听与核价","Correct speech too · review price")}</button>}
      </section>}
      </div>
      <div className="space-y-3" hidden={section!=="voice"}>
      <fieldset disabled={voiceLocked} className="space-y-3">
      <div className="an-mix-options">
        <Level label={t("全片人声音量","Narration volume")} value={voiceVolume} min={.01} change={setVoiceVolume}/>
        {scene.voiceId && <><OffsetEditor key={`${index}-${scene.voiceId}`} voice={clip} patch={patch} zh={zh}/>
          <VoiceFades value={scene.voiceFade || (clip.takes?.length?{fadeIn:clip.takes[0].fadeIn || 0,fadeOut:clip.takes.at(-1).fadeOut || 0}:undefined)} change={voiceFade=>patch({voiceFade})} zh={zh} locked={file.locks?.includes("voice")}/></>}
        {speechAsset && <VoiceFades value={speechFade} change={setSpeechFade} zh={zh} locked={file.locks?.includes("voice")}/>}
        <div className="vt-actions">
          {!speechAsset && <label className="vt-upload"><Upload size={14}/>{t("本镜录音","Shot recording")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e=>{uploadAudio(e.target.files?.[0],a=>patch({voiceId:a.id,voiceOffset:0}),true);e.target.value="";}}/></label>}
          <label className="vt-upload"><Upload size={14}/>{t("整轨旁白","Full narration")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={async e=>{
            const file=e.target.files?.[0];e.target.value="";
            if (!file || (scenes.some(s=>s.voiceId) && !await ask(t("整轨录音会替代所有逐镜人声，原版仍保留。继续吗？","Replace all per-shot voices with one recording? The original version will remain.")))) return;
            uploadAudio(file,fullRecording,true);
          }}/></label>
        </div>
      </div>
      {!speechAsset && <div className="vt-stack">
        {selected && <details className="vt-narration">
          <summary className="vt-fold"><span>{t("单独生成配音","Generate speech separately")}</span><ChevronDown size={15}/></summary>
          <div className="vt-stack"><Choice zh={zh} aria-label={t("工具音色", "Tool voice")} className={field} value={voice} onChange={event => setVoice(Number(event.target.value))}>{options.map((item, i) => <option key={i} value={i}>{item.label}</option>)}</Choice>
          <button type="button" className={button} disabled={!scene.narration.trim()} onClick={() => addMedia("tts")}>{t("生成配音", "Generate voice")} · {selected.cost} {t("积分", "credits")}</button>
        {missingVoices.length > 1 && <button type="button" className={button} onClick={narrateAll}>{t(`补齐 ${missingVoices.length} 段旁白 · 最多 ${missingVoices.length * selected.cost} 积分`, `Narrate ${missingVoices.length} clips · up to ${missingVoices.length * selected.cost} credits`)}</button>}
          </div>
        </details>}
        <div className="vt-field"><span>{t("复用音频","Reuse audio")}</span>
        <Choice zh={zh} aria-label={t("复用音频", "Reuse audio")} className={field} value={scene.voiceId || ""} onChange={event => patch({ voiceId: event.target.value || null,voiceOffset:0 })}><option value="">{t("无配音", "No voice")}</option>{[...new Set([...sounds.map(s => s.id), scene.voiceId].filter(Boolean))].map(id => <option value={id} key={id}>{assetLabel(sounds, id, t("音频", "Audio"))}</option>)}</Choice></div>
      </div>}
      {scene.voiceId && <>{scene.voiceId===original[index].voiceId?<TakePlayer scene={clip} file={{voiceVolume}} zh={zh} active={active && section==="voice"}/>:<StudioAudio zh={zh} label={t("本镜录音","Shot recording")} preload="metadata" src={assetUrl(scene.voiceId)} onLoadedMetadata={e=>metadata(e,scene.voiceId)}/>}{scene.voiceId!==original[index].voiceId && <RecordingFit seconds={lengthOf(scene.voiceId)} slot={clip.duration-clip.voiceOffset} total={duration} locked={file.locks?.length || file.scenes.slice(index).some(s=>s.locked || s.captionsLocked)} value={scene.voiceFit} change={voiceFit=>patch({voiceFit})} zh={zh}/>}</>}
      </fieldset>
      </div>
      <div className="space-y-3" hidden={section!=="assets"}>
      <fieldset disabled={file.scenes[index].locked} className="space-y-2 border-t border-divider pt-3">
        {!isArt && <ImageLayout scene={file.scenes[index]} value={imageLayout} {...{patch,zh}}/>}
        {usage.sources?.length > 0 && <details className="py-2"><summary className="cursor-pointer text-primary">{t("联网调研来源", "Research sources")} ({usage.sources.length})</summary>{usage.sources.map(source => <a className="mt-2 block underline" rel="noreferrer" target="_blank" href={source.url} key={source.url}>{source.title}</a>)}</details>}
        {usage.stockEnabled && <details className="py-2">
          <summary className="cursor-pointer text-primary">{t("网络素材", "Stock photos")} · Pexels ({stock.length})</summary>
          <div className="my-2 flex gap-2"><input className={`${field} flex-1`} value={query} placeholder={t("搜索公共图库", "Search public photos")} onChange={e => setQuery(e.target.value)} maxLength={100} /><button className={button} disabled={!query.trim()} onClick={() => photo()}>{t("搜索", "Search")}</button></div>
          <div className="flex gap-2 overflow-x-auto">{stock.map((item, i) => <div key={`${item.id}-${i}`} className="w-28 shrink-0">
            <button className="h-20 w-full rounded-lg bg-cover bg-center" title={item.alt} aria-label={item.alt || String(item.id)} onClick={() => photo(item.id)} style={{ backgroundImage: `url(/api/animation/stock?runId=${runId}&id=${item.id})` }} />
            <a className="block truncate underline" target="_blank" rel="noreferrer" href={`https://www.pexels.com/photo/${item.id}/`}>{item.photographer} · Pexels</a>
          </div>)}</div>
        </details>}
        {!isArt && imageCost !== null && <div className="flex gap-2"><input className={`${field} flex-1`} placeholder={t("描述要生成的图片", "Describe an image")} value={prompt} maxLength={1500} onChange={event => setPrompt(event.target.value)} /><button className={button} disabled={!prompt.trim()} onClick={() => addMedia("generate")}>{t("生成配图", "Generate image")} · {imageCost} {t("积分", "credits")}</button></div>}
      </fieldset>
      </div>
      <div className="vt-stack" hidden={section!=="effects"}>
        <label className="vt-toggle">{t("启用动作音效","Motion effects")}<input type="checkbox" checked={effects} disabled={file.locks?.includes("effects")} onChange={e=>setEffects(e.target.checked)}/></label>
        {(file.locks?.includes("effects") || clip.locked) && <p role="status">{t("音效轨或本镜已锁定，请先在时间轴解锁。","Unlock the effects lane or this shot in the timeline.")}</p>}
      <fieldset disabled={file.locks?.includes("effects") || file.scenes[index].locked}><EffectsEditor key={`fx-${index}`} source={file.sources?.[`scenes/${index+1}.json`]} {...{zh,patch,playhead,fxVolume,setFxVolume,fxLibrary,seek}} scene={clip} enable={()=>setEffects(true)} upload={uploadAudio}/></fieldset>
      </div>
      <div className="space-y-3" hidden={section!=="voice"}>
      {speechAsset && <div><StudioAudio zh={zh} label={t("整轨旁白","Full narration")} preload="metadata" src={assetUrl(speechAsset)} onLoadedMetadata={e=>metadata(e,speechAsset)}/>
        {speechAsset!==file.speechAsset && <RecordingFit whole seconds={lengthOf(speechAsset)} slot={duration} total={duration} locked={file.locks?.length || file.scenes.at(-1).locked || file.scenes.at(-1).captionsLocked} value={speechFit} change={setSpeechFit} zh={zh}/>}<button type="button" className={button} disabled={voiceLocked} onClick={() => {setSpeechAsset(null);setSpeechFit(undefined);setSpeechFade(undefined);}}>{t("移除整片旁白后可逐镜配音", "Remove full voice track for per-shot speech")}</button></div>}
      </div>
      <div className="vt-stack" hidden={section!=="music"}>
        <section className="vt-current vt-soundtrack" tabIndex={-1} aria-label={t("当前配乐","Current music")}>
          <div className="vt-section-title">
            <span><Music size={14}/>{musicEdited?t("草稿配乐","Draft music"):t("当前配乐","Current music")}</span>
            {(scoreOn || songOn) && <button type="button" className="vt-remove" disabled={locked} onClick={()=>chooseMusic(null)}><Trash2 size={14}/>{t("移除配乐","Remove music")}</button>}
          </div>
          <div className="vt-stack" aria-live="polite">
            {!scoreOn && !songOn && <strong>{t("无背景音乐","No background music")}</strong>}
            {scoreOn && <div className="vt-now">
              <strong>{scoreTitle}</strong>
              <small>{[t("原创配乐 · 随片编曲","Original score · Composed for this video"),recompose?t(`第 ${recompose.take} 版`,`Take ${recompose.take}`):file.arrangement?.bpm && `${file.arrangement.bpm} BPM`,`${duration}s`,scoreVolume===0 && t("已静音","Muted")].filter(Boolean).join(" · ")}</small>
            </div>}
            {songOn && <div className="vt-now">
              <strong>{musicTitle}</strong>
              <small>{[musicAsset?t("我的上传","Upload"):t("配乐库","Library"),track?.author,track?.bpm && `${track.bpm} BPM`,`${Number(((bed.end ?? duration)-bed.start).toFixed(2))}s`,volume===0 && t("已静音","Muted")].filter(Boolean).join(" · ")}</small>
            </div>}
          </div>
          {scoreOn && songOn && <p>{t("两首配乐正在叠加，换曲将替换两首。","Two tracks are layered. Choosing new music replaces both.")}</p>}
          {scoreOn && <Level lane="score" disabled={scoreLocked} label={songOn?t("原创配乐音量","Score volume"):t("配乐音量","Music volume")} value={scoreVolume} change={setScoreVolume}/>}
          {songOn && <Level disabled={musicLocked} label={scoreOn?t("自选配乐音量","Track volume"):t("配乐音量","Music volume")} value={volume??.18} change={setVolume}/>}
          {musicEdited && <small>{t("当前曲目音量可实时试听。换曲或剪辑后，请用「预览草稿」检查完整混音。","Current track levels update live. Preview the draft to hear replacements and trims.")}</small>}
        </section>
        {locked && <p role="status">{t("有配乐轨已锁定，换曲或移除前请先在时间轴解锁。","Unlock the music tracks before replacing or removing music.")}</p>}
        <fieldset disabled={locked} className="vt-stack">
          <div className="vt-replace">
            <label className="vt-upload"><Upload size={15}/>{t("上传配乐 MP3","Upload music MP3")}<input className="sr-only" type="file" accept="audio/mpeg,.mp3" onChange={e=>{
              uploadAudio(e.target.files?.[0],a=>chooseMusic(null,0,null,a));e.target.value="";
            }}/></label>
            {hasScore && (!scoreOn || songOn) && <button type="button" className={button} onClick={restoreScore}>{authoredScore?t("恢复原创配乐","Restore score"):t("生成原创配乐","Create score")}</button>}
            {canCompose && scoreOn && !songOn && <button type="button" className={button} disabled={blockedScore || !chosenStyle} onClick={()=>newScore(chosenStyle)}>{t("换一版","New variation")}</button>}
          </div>
          {songOn && <details className="vt-arrange">
            <summary className="vt-fold"><span>{t("曲目试听与剪辑","Preview & trim track")}</span><ChevronDown size={15}/></summary>
            <div className="vt-stack">
              {(musicAsset || track) && <StudioAudio zh={zh} label={musicTitle} src={musicAsset?assetUrl(musicAsset):musicURL(track.id)} duration={musicDuration || track?.duration}/>}
            <BedEditor value={bed} change={editBed} duration={duration} sourceDuration={track?.duration || musicDuration} zh={zh}/>
            {musicAsset && musicDuration>=.5 && <LoopPicker key={musicAsset} src={assetUrl(musicAsset)} duration={musicDuration} initial={bed.region} zh={zh} apply={region=>editBed({...bed,region:region || undefined,loop:true,offset:region?.from || 0})}/>}
            </div>
          </details>}
          {canCompose && scoreOn && <details className="vt-arrange">
            <summary className="vt-fold"><span>{t("编曲风格","Arrangement")}</span><small>{scoreTitle}</small><ChevronDown size={15}/></summary>
            <div className="vt-stack">
              <Choice zh={zh} disabled={blockedScore} aria-label={t("编曲风格","Arrangement")} value={chosenStyle} onChange={e=>newScore(e.target.value)}>
                {!file.arrangement.style && <option value="" disabled>{t("旧版合成配乐","Legacy score")}</option>}
                {scoreStyleIds.map(id=><option key={id} value={id}>{scoreLabel(id,zh)}</option>)}
              </Choice>
              {!recompose && file.arrangement.peakPhrase && <p>{t("音乐重音","Musical accent")} · {file.arrangement.peakPhrase}</p>}
              {blockedScore && <p>{t("解锁全部分镜后可重新编曲。","Unlock all shots to recompose.")}</p>}
            </div>
          </details>}
          <div className="vt-field"><span>{t("配乐与音效","Music & FX")}</span>
            <div className="vt-scope" role="group" aria-label={t("配乐与音效","Music & FX")}>
              <button type="button" aria-pressed={!bed.duck} title={t("不随旁白调低音量","Keep levels steady during narration")}
                onClick={()=>{if(bed.duck) editBed({...bed,duck:false});}}>{t("恒定音量","Steady")}</button>
              <button type="button" aria-pressed={!!bed.duck} title={t("旁白时降低配乐和音效，短暂停顿保持配乐稳定","Lower music and effects for speech, keeping the music steady through short pauses")}
                onClick={()=>{if(!bed.duck) editBed({...bed,duck:true});}}>{t("旁白优先","Voice first")}</button>
            </div>
          </div>
          <p>{t("上传或使用曲库音乐会替换当前配乐，保留旁白和音效。","Uploading or applying a track replaces the music and keeps narration and effects.")}</p>
          <MusicBrowser expanded {...{songs,zh}} selected={music} allowOffset context={{duration,prompt:[file.title,...file.scenes.map(s=>s.title)].join(" "),tone:file.directionTone,spoken:!!speechAsset || scenes.some(s=>s.voiceId)}} choose={chooseMusic}/>
        </fieldset>
      </div>
      {combined && <p role="status">{t("分镜也有修改。素材按原镜头编辑，预览和保存时跟随新顺序，一起生成一个版本。","Board edits pending. Edit media on the original shots; preview and save the new order and mix in one version.")}</p>}
    </fieldset>
  </div>
  <div className="vs-apply-mix" data-dirty={dirty}>
    {(error || issue || conflictedVoice || fixCaption || fixTake) && <div className="vt-preflight">
      {error && <p role="alert">{animationMessage(error,zh)} <button type="button" onClick={()=>setError("")}>{t("关闭","Dismiss")}</button></p>}
      {issue && <p role="alert">{animationMessage(issue,zh)}</p>}
      {conflictedVoice && <p role="alert">{t("整轨旁白和逐镜配音只能保留一种。","Use either full narration or shot recordings, not both.")}</p>}
      {fixCaption && <button type="button" disabled={disabled || busy} onClick={()=>locate({lane:"text",index:invalidCue})}>{t(`检查第 ${invalidCue+1} 镜字幕`,`Check captions in shot ${invalidCue+1}`)}</button>}
      {fixTake && <button type="button" disabled={disabled || busy} onClick={()=>locate({lane:"voice",index:unfit})}>{t(`处理第 ${unfit+1} 镜超长录音`,`Resolve long take in shot ${unfit+1}`)}</button>}
    </div>}
    <button type="button" className={button} disabled={blocked} onClick={()=>{panel.current.querySelectorAll("audio").forEach(a=>a.pause());review(draft,index);}}><Eye size={15}/>{t("预览草稿","Preview")}</button>
    <button type="button" disabled={blocked || !dirty} className="an-save bg-primary px-3 py-2 text-primary-btn-text" onClick={saveChanges}><Save size={15}/>{busy?t("处理中…","Processing…"):combined && dirty?t("一起保存分镜和混剪","Save board and mix"):t("保存为新版","Save version")}</button>
  </div>
  </div>;
}
