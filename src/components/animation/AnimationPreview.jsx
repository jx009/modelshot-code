"use client";
import {frameClock,frameScene} from "@/lib/video/frame-reference";
import {playableWindow,retainPlayhead} from "@/lib/video/preview-window";
import {MAX_FILM_SECONDS,TIMELINE_SLOTS} from "@/lib/video/shot-plan";
import {shotCaptions} from "@/lib/video/animation-director";
import { Choice } from "./DirectorControls";

import { useCallback, useImperativeHandle, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { downloadBlob, recordStage, recordingType } from "@/lib/video/export";
import { Flyout } from "./AnimationWorkspace";
import AnimationTimeline from "./AnimationTimeline";
import { soundtrack } from "@/lib/video/animation-media";
import { trackVolumes } from "@/lib/video/track-volume";
import { Scissors, Scan, SkipBack,SkipForward, PanelBottom, Volume2, VolumeX, Pause, Play, RotateCcw, Repeat, Maximize, Minimize, PencilLine, LoaderCircle } from "lucide-react";

const clock = seconds => frameClock(seconds).slice(1);
// 沙箱 iframe 没有同源身份，只能用 "*" 作为目标源；消息里只有播放指令，不含任何用户数据。
const post = (frame, message) => frame.current?.contentWindow?.postMessage(message, "*");

/**
 * 作品预览与播放控制。
 * preview 是服务端拼好运行时脚本的完整文档，放进只允许脚本、不带 allow-same-origin 的沙箱 iframe；
 * 时间以 iframe 回报的为准，父页面不自己计时。更换文件时由父组件用 key 重建本组件。
 */
export default function AnimationPreview({ ref,loadingAudio=false,onFrame,autoPlay=true,onVectorPick,onStart,playRequest, onPlayed, safeArea=false, initialTime = 0, preview, width, height, duration, zh, scenes = [], sources, pictures, captions, svg, demo = false, watch = false, onEdit, selectedScene, selectedIds, editTimeline, onSplice, onLane,locks, onSelectScene, exportName, tracks, onMix, onRecording, obscured = false, savedMix, draftMix, onLevel, levelBusy }) {
  const t = (cn, en) => zh ? cn : en;
  const frame = useRef(null), stage = useRef(null);
  const sequence=useRef(0), requested=useRef(null), scrubbing=useRef(false);
  const jump = useRef(retainPlayhead(scenes,initialTime,duration));
  const playingWindow=useRef(null),captureClock=useRef(null);
  const canvas = useRef(null), capture = useRef(null);
  const player = useRef(null);
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [monitor,setMonitor]=useState({mutes:[],solo:null});
  const [audition,setAudition]=useState({});
  const [dragLevel,setDragLevel]=useState(null);
  const overrides=onLevel ? dragLevel : audition;
  const mix=useMemo(()=>trackVolumes(savedMix,draftMix,overrides),[savedMix,draftMix,overrides]);
  const saved=useMemo(()=>trackVolumes(savedMix).levels,[savedMix]);
  function changeLevel(lane,value,finished) {
    if (!onLevel) {
      setAudition(old=>({...old,[lane]:value}));
    } else if (!finished) {
      setDragLevel({[lane]:value});
    } else {
      setDragLevel(null);
      if (!levelBusy && !locks?.includes(lane) && value!=null) onLevel(lane,value);
    }
  }
  const [muted, setMuted] = useState(demo);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(Boolean(svg) && !watch), [background, setBackground] = useState("white");
  const [recording, setRecording] = useState(false), [captureError, setCaptureError] = useState(false);
  const [fitScale, setScale] = useState(1);
  const [magnification,zoom]=useState(1),[guides,showGuides]=useState(safeArea);
  const scale=fitScale*(recording?1:magnification);
  const [timelineSize,resizeTimeline]=useState(1);
  const [trackHeight,setTrackHeight]=useState(null);
  const grip=useRef(null), timelineBox=useRef(null);
  // Leave a usable stage when a tall custom timeline is carried into a short
  // window, a split screen or a phone rotated into landscape.
  useEffect(()=>{
    const root=player.current,box=timelineBox.current;
    if (!root || !box) return;
    const transport=root.querySelector(":scope > .an-transport");
    if (!transport) return;
    const measure=()=>{
      const available=root.clientHeight-transport.offsetHeight-16;
      box.style.setProperty("--vs-track-limit",`${Math.max(0,Math.floor(available*.58))}px`);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(root);observer.observe(transport);measure();
    return ()=>observer.disconnect();
  },[watch]);
  const [enterTime,setEnterTime]=useState(false);
  const fit=()=>{
    zoom(1);
    if (stage.current) { stage.current.scrollLeft=0; stage.current.scrollTop=0; }
  };
  function resizeTracks(event) {
    if (event.pointerId!==grip.current?.id) return;
    const {height,y}=grip.current;
    setTrackHeight(Math.max(84,Math.min(window.innerHeight*.48,height+y-event.clientY)));
  }
  const [interval,setIntervalLoop]=useState(null);
  const range=interval && scenes.find(s=>s.index===interval);
  function playFrom(value) {
    const start=range && (value<range.start || value>=range.start+range.duration)?range.start:value>=total?0:value;
    playingWindow.current=playableWindow(scenes,start);
    return retainPlayhead(scenes,start,total);
  }
  const [state, setState] = useState({ ready: false, controllable: false, total: 0, time: 0, playing: false });
  const total = state.total > 0 ? state.total : duration;
  const time = Math.min(state.time, total);
  const audio = useRef(null), startup=useRef(null);
  const [preparing,setPreparing]=useState(false);
  const type = state.ready && recordingType(Boolean(tracks?.length));
  const cancelStartup=useCallback(()=>{
    if (!startup.current) return;
    startup.current.controller.abort();
    startup.current=null;
    setPreparing(false);
  },[]);
  function audioFailed() {
    setAudioError(true);
    capture.current?.abort();
    post(frame,{type:"pause"});
    audio.current?.close();
    audio.current=null;
  }
  function configureAudio(silent) {
    const bus=audio.current ??= soundtrack(tracks,audioFailed);
    post(frame,{type:"audio-clock",enabled:true});
    bus.mute(silent);
    bus.listen(monitor.mutes,monitor.solo,mix.ratios);
    return bus;
  }
  async function startPlayback(start) {
    if (loadingAudio || capture.current || document.hidden || obscured) return;
    cancelStartup();
    requested.current=null;scrubbing.current=false;onFrame?.(null);
    setAudioError(false);
    if (tracks?.length && !muted) {
      const controller=new AbortController();
      startup.current={controller,start};
      setPreparing(true);
      // An external "play shot" can replace a film that's already running.
      // Hold both clocks on the new frame until its opening mix is playable.
      audio.current?.sync(0,false);
      if (state.playing || time!==start) {
        post(frame,{type:"seek",time:start});
        setState(current=>({...current,time:start,playing:false}));
      }
      try {
        await configureAudio(false).prepare(start,speed,{signal:controller.signal,end:playingWindow.current?.end});
      } catch {
        if (!controller.signal.aborted) audioFailed();
        return;
      } finally {
        if (startup.current?.controller===controller) {
          startup.current=null;
          setPreparing(false);
        }
      }
      if (controller.signal.aborted || document.hidden) return;
    }
    post(frame,{type:"play",time:start});
  }
  function toggleMute() {
    setMuted(!muted);
    setAudioError(false);
    if (!muted) {
      audio.current?.mute(true);
      if (startup.current) {
        const {start}=startup.current;
        cancelStartup();
        post(frame,{type:"play",time:start});
      }
    } else if (state.playing) {
      try {
        const bus=configureAudio(false);
        void bus.unlock().catch(()=>{if (audio.current===bus) audioFailed();});
      } catch {audioFailed();}
    }
  }
  useEffect(()=>{audio.current?.listen(monitor.mutes,monitor.solo,mix.ratios);},[monitor,mix]);
  useEffect(() => () => {
    cancelStartup();
    capture.current?.abort();
    if (audio.current) {
      post(frame,{type:"pause"});
      audio.current.close();audio.current=null;
    }
  }, [tracks,cancelStartup]);
  // Opening a tool never interrupts the film. Actually starting a sample does:
  // the film and audition must not talk over one another. Ignore modal players.
  const auditions=useRef(null);
  useEffect(()=>{
    const root=player.current.closest('.an-output')?.parentElement;
    const tools=root?.querySelector(':scope > .vs-inspector');
    if (!tools || player.current.closest('dialog')) return;
    auditions.current=tools;
    const listen=event=>{
      if (event.target.matches('audio') && !capture.current) {cancelStartup();post(frame,{type:"pause"});}
    };
    tools.addEventListener('play',listen,true);
    return ()=>{tools.removeEventListener('play',listen,true);auditions.current=null;};
  },[cancelStartup]);
  const started=useEffectEvent(()=>{
    for (const node of auditions.current?.querySelectorAll('audio') || []) node.pause();
    onStart?.();
  });
  useEffect(()=>{if (state.playing) started();},[state.playing]);
  const syncClock=useEffectEvent((at,playing,ended=false)=>{
    if (!Number.isFinite(at) || at<0 || at>total+.1) return;
    if (startup.current || (capture.current && !captureClock.current)) return;
    if (captureClock.current && (playing || ended)) captureClock.current.time=at;
    const play=playing && (!muted || capture.current) && !document.hidden && !obscured && at<total && at<(playingWindow.current?.end ?? total);
    audio.current?.sync(at,play,capture.current ? 1 : speed);
  });
  const active=frameScene(scenes,time,total);
  // Acknowledge a deliberate pause or settled seek, including a re-seek to
  // the same frame. Ignore probes, background pauses and stale drag replies.
  const receiveFrame=useEffectEvent(data=>{
    if (!requested.current || data.request!==requested.current.id || data.playing || data.ended) return;
    const {focus}=requested.current;
    requested.current=null;
    if (Number.isFinite(data.time) && !obscured && !document.hidden && !capture.current) onFrame?.(data.time,focus);
  });

  useEffect(() => {
    const cancel = () => { if (document.hidden) { cancelStartup(); capture.current?.abort(); post(frame, { type: "pause" }); } };
    document.addEventListener("visibilitychange", cancel);
    return () => { document.removeEventListener("visibilitychange", cancel); capture.current?.abort(); };
  }, [cancelStartup]);

  async function record(format) {
    if (capture.current) { capture.current.abort(); return; }
    cancelStartup();
    requested.current=null;scrubbing.current=false;onFrame?.(null);
    const controller = new AbortController();
    capture.current = controller;playingWindow.current=null;
    setCaptureError(false); setRecording(true);
    post(frame, { type: "speed", value: 1 });
    post(frame, { type: "seek", time: 0 });
    try {
      const silentGif=format==="image/gif";
      // A previous preview's played ranges must not certify a new recording.
      audio.current?.close();audio.current=null;
      // Keep getDisplayMedia in the user gesture. Prepare the mix alongside
      // the tab picker, then gate the recorder rather than the permission UI.
      setAudioError(false);
      const audioReady=!silentGif && tracks?.length
        ? configureAudio(muted).prepare(0,1,{signal:controller.signal,recording:true}).catch(()=>{
          if (!controller.signal.aborted) audioFailed();
        }) : null;
      controller.signal.throwIfAborted();
      const blob = await recordStage({audio:audio.current?.stream,audioReady,stage:canvas.current,type:format,duration:total,signal:controller.signal,
        play:()=>{captureClock.current={time:0};post(frame,{type:"play",time:0});},
        complete:()=>captureClock.current?.time>=total-.15 && (silentGif || !tracks?.length || audio.current?.recorded())});
      downloadBlob(blob, `${exportName}.${format.split("/")[1].split(";")[0]}`);
    } catch { if (!controller.signal.aborted) setCaptureError(true); }
    finally { controller.abort();captureClock.current=null;audio.current?.sync(0, false); post(frame, { type: "pause" }); post(frame, { type: "speed", value: speed }); capture.current = null; setRecording(false); }
  }

  // Only restart on a natural end. Scrubbing to the last frame should hold it.
  const picked=useEffectEvent(data=>{
    if (svg && onVectorPick && !full && !expanded && !recording && !obscured && data.lane==="vector") {
      if (Number.isInteger(data.shape) && data.shape>=0) onVectorPick(data.shape,data.group);
      return;
    }
    const scene=scenes[data.index-1];
    if (!scene?.ready || !onMix || !Number.isInteger(data.index) || full || expanded || recording || obscured) return;
    onSelectScene?.(data.index);
    if (data.lane==="layer" && scene.layers?.some(l=>l.id===data.layerId)) onMix(data.index,"layer",{layerId:data.layerId});
    if (data.lane==="label" && Number.isInteger(data.slot) && scene.labels?.[data.slot]) onMix(data.index,"label",{slot:data.slot});
    if (data.lane==="text") {
      const at=(Number.isFinite(data.time)?data.time:time)-scene.start;
      const slot=shotCaptions(scene,width).findIndex(c=>c.start<=at && at<c.end);
      onMix(data.index,"text",{slot:Math.max(0,slot)});
    }
    if (data.lane==="image" && ["background","icon","overlay"].includes(data.layer)) onMix(data.index,"image",{layer:data.layer});
    if (data.lane==="shot") {
      if (onFrame && data.index===active?.index) position({type:"pause"},true,true);
      else onEdit?.(data.index);
    }
  });
  const onInterval=useEffectEvent((time,playing,ended)=>{
    if (range && (playing || ended) && time>=range.start+range.duration-.001 && !capture.current && !obscured && !document.hidden) {
      post(frame,{type:"play",time:range.start});return true;
    }
    const stop=playingWindow.current?.end;
    if (playing && stop && time>=stop-.001 && stop<total) {
      post(frame,{type:"seek",time:Math.max(0,stop-.025)});audio.current?.sync(0,false);return true;
    }
    return false;
  });
  const onEnded = useEffectEvent(() => {
    if (loop && !playingWindow.current && !capture.current && !document.hidden && !obscured && stage.current?.clientWidth) {
      post(frame, { type: "play", time: 0 });
    }
  });
  useEffect(() => {
    const timer = setTimeout(() => setState(current => current.ready ? current : { ...current, ready: true }), 10000);
    let autoplay = autoPlay && !watch && !jump.current && (demo || (svg && !tracks?.length)) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onMessage = event => {
      const data = event.data;
      if (event.source !== frame.current?.contentWindow || data?.source !== "animation-preview") return;
      if (data.type==="audio-clock") {
        if (!requested.current && !scrubbing.current) syncClock(data.time,true);
        return;
      }
      if (data.type==="picked") {picked(data);return;}
      if (jump.current > 0 && data.type === "ready" && data.controllable) {
        autoplay = false;
        post(frame, { type:"seek", time:jump.current });
        jump.current = 0;
      }
      if (autoplay && !document.hidden && stage.current?.clientWidth && data.type === "ready" && data.controllable) {
        autoplay = false;
        post(frame, { type: "play", time: 0 });
      }
      if (data.type === "ready") setState(current => ({ ...current, ready:true,overlap:Array.isArray(data.overlap)?data.overlap.filter(n=>Number.isInteger(n) && n>=1 && n<=TIMELINE_SLOTS).slice(0,TIMELINE_SLOTS):[], overflow: Array.isArray(data.overflow) ? data.overflow.filter(n => Number.isInteger(n) && n >= 1 && n <= TIMELINE_SLOTS).slice(0, TIMELINE_SLOTS) : [], controllable: Boolean(data.controllable), total: Number.isFinite(data.duration) && data.duration > 0 && data.duration <= MAX_FILM_SECONDS ? data.duration : 0 }));
      else if (data.type === "time") {
        // During a drag the UI already tracks the pointer. Queued replies to
        // old seeks must neither rewind it nor restart a loop or its audio.
        if (startup.current || scrubbing.current || (data.request || requested.current) && data.request!==requested.current?.id) return;
        const time = Number.isFinite(data.time) ? Math.max(0, data.time) : 0;
        const playing = Boolean(data.playing);
        if (data.request) receiveFrame(data);
        syncClock(time,playing,data.ended);
        setState(current => current.playing === playing && current.time === time ? current : { ...current, time, playing });
        if (!onInterval(time,playing,data.ended) && data.ended) onEnded();
      }
    };
    window.addEventListener("message", onMessage);
    post(frame, { type: "probe" });
    return () => { clearTimeout(timer); window.removeEventListener("message", onMessage); };
  }, [svg, demo, tracks, watch, autoPlay]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let hidden = !node.clientWidth;
    const observer = new ResizeObserver(([{ contentRect: rect }]) => {
      if (!rect.width || !rect.height) {
        cancelStartup();
        post(frame, { type: "pause" });
        capture.current?.abort();
        hidden = true;
      } else {
        setScale(Math.min(rect.width / width, rect.height / height));
        if (node.dataset.pan!=="true") {node.scrollLeft=0;node.scrollTop=0;}
        // Mobile starts on the chat tab. A ready event may have arrived offscreen.
        if (hidden) post(frame, { type: "probe" });
        hidden = false;
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height,cancelStartup]);

  const startRequested=useEffectEvent(request=>{
    if (Number.isFinite(request.time)) {
      setIntervalLoop(null);
      const start=retainPlayhead(scenes,request.time,total);
      playingWindow.current=playableWindow(scenes,start);
      void startPlayback(start);
    } else void startPlayback(playFrom(time));
  });
  const played=useRef(null);
  useEffect(()=>{
    if (playRequest && played.current!==playRequest && !loadingAudio && !obscured && state.controllable) {
      played.current=playRequest; startRequested(playRequest); onPlayed?.(null);
    }
  },[playRequest,loadingAudio,obscured,state.controllable,onPlayed]);
  function position(message,reference,focus=false) {
    cancelStartup();
    const request=reference && onFrame && state.controllable && !capture.current ? ++sequence.current : null;
    requested.current=request ? {id:request,focus} : null;
    post(frame,request?{...message,request}:message);
  }
  const toggle = () => {
    scrubbing.current=false;
    if (state.playing || startup.current) position({type:"pause"},true);
    else void startPlayback(playFrom(time));
  };
  const seek = (value,reference=false,drag=false) => {
    if (drag && !scrubbing.current) audio.current?.sync(time,false);
    scrubbing.current=drag;
    value=retainPlayhead(scenes,value,total);
    if (!reference) onFrame?.(null);
    if (range && (value<range.start || value>=range.start+range.duration)) setIntervalLoop(null);
    setState(current => ({ ...current, time: value, playing: false }));
    position({type:"seek",time:value},reference);
  };

  useEffect(() => {
    if (obscured) {cancelStartup();scrubbing.current=false;requested.current=null;capture.current?.abort();post(frame, { type: "pause" });}
  }, [obscured,cancelStartup]);
  useEffect(() => {
    onRecording?.(recording);
    return () => { if (recording) onRecording?.(false); };
  }, [onRecording, recording]);
  useEffect(() => {
    const change = () => { fit(); setFull(document.fullscreenElement === player.current); };
    const escape = e => {
      if (e.key !== "Escape" || e.isComposing || !expanded || e.defaultPrevented || player.current?.querySelector(".an-fly[open],.ad-options")) return;
      e.preventDefault();
      setExpanded(false);
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  async function toggleFull() {
    fit();
    if (expanded) return setExpanded(false);
    try {
      if (full) await document.exitFullscreen();
      else await player.current.requestFullscreen();
    } catch { setExpanded(!full); }
  }
  useImperativeHandle(ref, () => ({ seek, pendingFrame:()=>!!(requested.current || scrubbing.current), reference:()=>position({type:"pause"},true), pause:()=>{cancelStartup();post(frame,{type:"pause"});},time:()=>time, record(gif=false) {
    if (type && exportName && state.controllable && !recording && !obscured && (!gif || total<=15)) void record(gif?"image/gif":type);
  } }));
  const partial=playableWindow(scenes,time);
  const disabled = loadingAudio || recording || !state.controllable || partial?.end===0;
  const jumpShot=delta=>{
    const next=scenes[(active?.index || 1)-1+delta];
    if (next?.ready) {seek(next.start,!!onFrame);if (!onFrame) onSelectScene?.(next.index);}
  };
  const artwork = <iframe ref={frame} title={watch ? t("视频作品", "Shared film") : t("动画预览", "Animation preview")} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} width={width} height={height} style={{ width, height, maxWidth: "none", maxHeight:"none", display:"block", pointerEvents: "none", border: 0, position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />;
  // The public viewer uses the same sandbox, audio clock, seek and fullscreen
  // behavior, without loading a project into the timeline or editor controls.
  const playLabel = preparing ? t("正在准备声音，点击取消","Preparing audio. Click to cancel.") : state.playing ? t("暂停", "Pause") : time >= total ? t("重播", "Replay") : t("播放", "Play");
  const playIcon = size => preparing ? <LoaderCircle className="animate-spin" size={size}/> : state.playing ? <Pause size={size} fill="currentColor"/> : <Play size={size} fill="currentColor"/>;
  const soundIssue=t("声音未能启动，请重新播放，或静音预览。","Audio could not start. Try playing again or mute the preview.");
  if (watch) {
    return <div ref={player} className="film-watch" data-expanded={expanded}>
      <div ref={stage} className="film-screen">
        <div style={{ width: width * scale, height: height * scale }}>{artwork}</div>
        {disabled ? <span role="status">{state.ready ? t("播放器未就绪，请刷新重试", "Player unavailable. Refresh to retry.") : t("正在准备画面…", "Preparing film…")}</span>
          : <button type="button" aria-label={playLabel} onClick={toggle}>{!state.playing && <span>{!preparing && time >= total ? <RotateCcw size={26}/> : playIcon(26)}</span>}</button>}
      </div>
      <div className="film-controls">
        <button type="button" disabled={disabled} onClick={toggle} aria-label={playLabel} title={playLabel}>{playIcon(17)}</button>
        <time>{clock(time)} / {clock(total)}</time>
        <input aria-label={t("播放进度", "Seek")} type="range" min="0" max={total} step="0.01" value={time} disabled={disabled} onChange={event => seek(Number(event.target.value))}/>
        {tracks?.length > 0 && <button type="button" aria-label={muted ? t("开启声音", "Unmute") : t("静音", "Mute")} disabled={disabled} onClick={toggleMute}>{muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>}
        <button type="button" aria-label={full || expanded ? t("退出全屏", "Exit fullscreen") : t("全屏", "Fullscreen")} onClick={toggleFull}>{full || expanded ? <Minimize size={17}/> : <Maximize size={17}/>}</button>
      </div>
      {audioError && <p role="alert">{soundIssue}</p>}
    </div>;
  }
  return <div ref={player} className="an-player" data-expanded={expanded}>
    <div ref={stage} className="an-stage" data-pan={!recording && magnification>1}>
      <div ref={canvas} style={{ flex:"none", minWidth:0, minHeight:0, width: width * scale, height: height * scale, background: background === "grid" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 / 20px 20px" : background }} className="relative overflow-hidden shadow-lg">
        {(onMix || onVectorPick) && !full && !expanded && !recording && !obscured && <button type="button" className="an-pick-layer" disabled={disabled}
          aria-label={onVectorPick?t("点选矢量图形，回车选择画布中央的图形","Pick a vector shape. Enter picks the center."):t("点选文字、图片或字幕，回车编辑当前镜头","Pick text, artwork or captions. Enter edits this shot")}
          onClick={e=>{
            cancelStartup();
            if (!e.detail) {if (onVectorPick) post(frame,{type:"pick",x:width/2,y:height/2});else if (active) onMix(active.index,"label");return;}
            const rect=e.currentTarget.getBoundingClientRect();
            post(frame,{type:"pick",x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height});
          }}/>}
        {guides && !recording && <div aria-hidden="true" className="pointer-events-none absolute inset-[6%] z-10 border border-dashed border-white/80"/>}
        {artwork}
      </div>
    </div>

    {partial && <p role="status" className="text-xs text-secondary-text">{t(`已完成片段 ${partial.start.toFixed(1)}–${partial.end.toFixed(1)} 秒 · 未完成处自动暂停`,`Saved range ${partial.start.toFixed(1)}–${partial.end.toFixed(1)}s · pauses at unfinished shots`)}</p>}
    <div className="an-transport" role="group" aria-label={t("播放与剪辑","Playback and editing")}>
      <button type="button" onClick={() => seek(0,true)} disabled={disabled} aria-label={t("回到开头", "Back to start")}><RotateCcw size={15}/></button>
      <button type="button" className="an-play" onClick={toggle} disabled={disabled} aria-label={playLabel} title={playLabel}>{playIcon(15)}</button>
      {scenes.length>1 && !demo && <>
        <button type="button" disabled={disabled || !scenes[(active?.index || 1)-2]?.ready} aria-label={t("上一镜","Previous shot")} onClick={()=>jumpShot(-1)}><SkipBack size={15}/></button>
        <button type="button" disabled={disabled || !scenes[active?.index]?.ready} aria-label={t("下一镜","Next shot")} onClick={()=>jumpShot(1)}><SkipForward size={15}/></button>
      </>}
      {enterTime ? <input autoFocus className="vs-time-entry" type="number" min="0" max={total} step="0.01" defaultValue={time.toFixed(2)} aria-label={t("跳转到秒","Seek to second")}
        onFocus={e=>e.target.select()} onBlur={()=>setEnterTime(false)} onKeyDown={e=>{
          if (e.key==="Escape") {e.stopPropagation();setEnterTime(false);}
          if (e.key==="Enter" && e.target.value && e.target.reportValidity()) {seek(e.target.valueAsNumber,true);setEnterTime(false);}
        }}/> : <button className="vs-clock" type="button" disabled={disabled} title={t("输入秒数定位","Enter seconds to seek")} onClick={()=>{position({type:"pause"},state.playing);setEnterTime(true);}}>
        <time>{frameClock(time)}<span> / {clock(total)}</span></time>
      </button>}
      <i className="vs-control-gap"/>
      {onSplice && active && !full && !expanded && <Flyout up label={t("剪辑","Edit")} icon={<Scissors size={15}/>}>
        <button type="button" disabled={disabled || active.locked || active.captionsLocked}
          title={t("在播放头处拆分，切点两侧各留至少 0.5 秒","Cut at the playhead. Leave at least 0.5s per side.")}
          data-dismiss onClick={()=>{seek(time);onSplice(active,"split",time);}}>{t("拆分","Split")}</button>
        <button type="button" disabled={disabled || active.locked || active.captionsLocked || !scenes[active.index]}
          data-dismiss onClick={()=>{seek(time);onSplice(active,"merge",time);}}>{t("合并下一镜","Join next")}</button>
      </Flyout>}
      <Flyout up label={range?t("单镜循环","Loop shot"):loop?t("全片循环","Loop film"):t("循环","Loop")} icon={<Repeat size={15} className={range || loop?"text-primary":undefined}/>}>
        <button data-dismiss type="button" disabled={recording} aria-pressed={!loop && !range} onClick={()=>{setLoop(false);setIntervalLoop(null);}}>{t("播放一次","Play once")}</button>
        <button data-dismiss type="button" disabled={recording} aria-pressed={loop} onClick={()=>{setIntervalLoop(null);setLoop(true);}}>{t("循环全片","Loop film")}</button>
        {active?.ready && !demo && <button data-dismiss type="button" disabled={disabled} aria-pressed={!!range} onClick={()=>{setLoop(false);setIntervalLoop(active.index);}}>{t(`循环第 ${active.index} 镜`,`Loop shot ${active.index}`)}</button>}
      </Flyout>
      {tracks?.length > 0 && <button type="button" aria-label={muted ? t("开启预览声音", "Unmute preview") : t("预览静音", "Mute preview")} title={t("仅影响试听，不影响导出", "Preview only, exports keep the mix")} disabled={disabled} onClick={toggleMute}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}{muted && <span className="an-wide">{t("开启声音", "Sound on")}</span>}</button>}
      <Choice zh={zh} value={speed} aria-label={t("播放速度", "Playback speed")} disabled={recording} onChange={event => { const value = Number(event.target.value); setSpeed(value); post(frame, { type: "speed", value }); }}>{[0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}</Choice>
      {!demo && !recording && <Flyout up label={magnification===1?t("适应","Fit"):`${Math.round(magnification*100)}%`} icon={<Scan size={15}/>}>
        <div className="an-shot-tools">
          {[.5,.75,1,1.25,1.5,2,3].map(value=><button type="button" key={value} aria-pressed={value===magnification} data-dismiss onClick={()=>value===1?fit():zoom(value)}>{value===1?t("适应画布","Fit canvas"):`${value*100}%`}</button>)}
        </div>
        <label><input type="checkbox" checked={guides} onChange={event=>showGuides(event.target.checked)}/> {t("显示 6% 安全区","Show 6% safe area")}</label>
        <p>{t("仅影响预览，不会写入导出。","Preview only. Exports stay unchanged.")}</p>
      </Flyout>}
      <button type="button" title={timelineSize?t("收起时间轴","Hide timeline"):t("展开时间轴","Show timeline")} aria-label={timelineSize?t("收起时间轴","Hide timeline"):t("展开时间轴","Show timeline")} aria-expanded={!!timelineSize} onClick={()=>resizeTimeline(n=>n?0:1)}><PanelBottom size={15}/></button>
      <div className="an-end" />
      {svg && <Choice zh={zh} aria-label={t("预览背景", "Preview background")} disabled={recording} value={background} onChange={event => setBackground(event.target.value)}><option value="white">{t("浅色", "Light")}</option><option value="#15171c">{t("深色", "Dark")}</option><option value="grid">{t("透明网格", "Grid")}</option></Choice>}
      {active && onEdit && !full && !expanded && <button type="button" className="vs-edit-frame" title={t("引用当前帧修改","Edit this frame")} disabled={disabled} aria-label={t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)} onClick={() => onFrame?position({type:"pause"},true,true):onEdit(active.index)}><PencilLine size={14}/><span className="an-wide">{t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)}</span></button>}
      {recording && <button type="button" onClick={() => capture.current?.abort()}>{t("取消录制", "Cancel")}</button>}
      <button type="button" disabled={recording} aria-label={full || expanded ? t("退出全屏", "Exit fullscreen") : t("全屏", "Fullscreen")} onClick={toggleFull}>{full || expanded ? <Minimize size={16}/> : <Maximize size={16}/>}</button>
    </div>
    {!!timelineSize && !demo && <div className="vs-track-resize" role="separator" tabIndex={0} aria-orientation="horizontal"
      aria-label={t("拖动调整时间轴高度，双击复位","Resize tracks, double-click to reset")} aria-valuemin={84} aria-valuenow={Math.round(trackHeight || 84)} aria-valuetext={trackHeight?`${Math.round(trackHeight)}px`:t("自动","Auto")}
      onDoubleClick={()=>setTrackHeight(null)} onPointerDown={e=>{
        if (e.button!==0 || !e.isPrimary) return;
        grip.current={id:e.pointerId,y:e.clientY,height:timelineBox.current.offsetHeight};e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerMove={resizeTracks} onLostPointerCapture={()=>{grip.current=null;}} onKeyDown={e=>{
        if (e.key==="Home") setTrackHeight(null);
        if (!["ArrowDown","ArrowUp"].includes(e.key)) return;
        e.preventDefault();setTrackHeight(Math.max(84,Math.min(window.innerHeight*.48,timelineBox.current.offsetHeight+(e.key==="ArrowUp"?24:-24))));
      }}/>}
    <div ref={timelineBox} hidden={!timelineSize} className="an-timeline-wrap" data-size={trackHeight>300?2:1} style={trackHeight?{height:trackHeight,maxHeight:"min(48dvh,var(--vs-track-limit,48dvh))"}:undefined}>
      <AnimationTimeline {...{ monitor,setMonitor,locks,scenes, total, time, active, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, selectedIds, onSelectScene, svg }}
        volume={{saved,levels:mix.levels,change:changeLevel,editable:!!onLevel,busy:levelBusy || recording || loadingAudio}}
        onLane={full || expanded || recording ? null : onLane} editTimeline={full || expanded || recording ? null : editTimeline} disabled={disabled} onMix={full || expanded || recording ? null : onMix} />
    </div>
    {audioError && <p role="alert" className="text-xs text-secondary-text">{soundIssue}</p>}
    {captureError && <p role="alert" className="text-xs text-secondary-text">{t("录制不完整，未保存。请共享当前标签页、保持画面可见并核对声音，或用云端导出。", "Incomplete capture was discarded. Share this tab, keep it visible and check audio, or export on the server.")}</p>}
    {state.overlap?.length>0 && !demo && <div role="status" className="flex flex-wrap gap-2 text-xs text-secondary-text">
      <span>{t(`第 ${state.overlap.join("、")} 镜字幕可能遮挡画面文字，请复核。`,`Captions may cover text in shots ${state.overlap.join(", ")}.`)}</span>
      {onMix && <button type="button" disabled={recording} className="text-primary" onClick={()=>{const i=state.overlap[0];onSelectScene?.(i);onMix(i,"text");}}>{t("调整字幕位置","Move captions")}</button>}
    </div>}
    {state.overflow?.length > 0 && <div role="status" className="flex flex-wrap gap-2 text-xs text-secondary-text">
      <span>{t(`画面检查发现第 ${state.overflow.join("、")} 镜的文字可能超出画布。`, `Text may be clipped in scenes ${state.overflow.join(", ")}.`)}</span>
      {onEdit && <button type="button" disabled={recording} className="text-primary" onClick={() => onEdit(state.overflow[0], true)}>{t("填写修复要求", "Draft a repair request")}</button>}
    </div>}
    {state.ready && !state.controllable && <p className="text-xs text-secondary-text">{t("这个版本没有可控制的时间轴（可能是脚本出错或动画库未加载），播放控制不可用。可以让 Agent 检查并修复。", "This version exposes no controllable timeline (a script error or the animation library failed to load), so playback controls are unavailable. Ask the agent to fix it.")}</p>}
  </div>;
}
