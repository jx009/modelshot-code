"use client";
import {playableWindow,retainPlayhead} from "@/lib/video/preview-window";
import {shotCaptions} from "@/lib/video/animation-director";
import { Choice } from "./DirectorControls";

import { useImperativeHandle, useEffect, useEffectEvent, useRef, useState } from "react";
import { downloadBlob, recordStage, recordingType } from "@/lib/video/export";
import { Flyout } from "./AnimationWorkspace";
import AnimationTimeline from "./AnimationTimeline";
import { soundtrack } from "@/lib/video/animation-media";
import { Scan, SkipBack,SkipForward, PanelBottom, Volume2, VolumeX, Pause, Play, RotateCcw, Repeat, Maximize, Minimize, Video, PencilLine } from "lucide-react";

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
// 沙箱 iframe 没有同源身份，只能用 "*" 作为目标源；消息里只有播放指令，不含任何用户数据。
const post = (frame, message) => frame.current?.contentWindow?.postMessage(message, "*");

/**
 * 作品预览与播放控制。
 * preview 是服务端拼好运行时脚本的完整文档，放进只允许脚本、不带 allow-same-origin 的沙箱 iframe；
 * 时间以 iframe 回报的为准，父页面不自己计时。更换文件时由父组件用 key 重建本组件。
 */
export default function AnimationPreview({ ref,onVectorPick,onStart,playRequest, onPlayed, safeArea=false, initialTime = 0, preview, width, height, duration, zh, scenes = [], sources, pictures, captions, svg, demo = false, onEdit, selectedScene, selectedIds, editTimeline, onSplice, onLane,locks, onSelectScene, exportName, tracks, onMix, onRecording, obscured = false }) {
  const t = (cn, en) => zh ? cn : en;
  const frame = useRef(null), stage = useRef(null);
  const jump = useRef(retainPlayhead(scenes,initialTime,duration));
  const playingWindow=useRef(null),captureClock=useRef(null);
  const canvas = useRef(null), capture = useRef(null);
  const player = useRef(null);
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [monitor,setMonitor]=useState({mutes:[],solo:null});
  const [muted, setMuted] = useState(demo);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(Boolean(svg)), [background, setBackground] = useState("white");
  const [recording, setRecording] = useState(false), [captureError, setCaptureError] = useState(false);
  const [fitScale, setScale] = useState(1);
  const [magnification,zoom]=useState(1),[guides,showGuides]=useState(safeArea);
  const scale=fitScale*(recording?1:magnification);
  const [timelineSize,resizeTimeline]=useState(1);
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
  const audio = useRef(null);
  const type = state.ready && recordingType(Boolean(tracks?.length));
  const enableAudio = (silent = muted) => {
    if (!tracks?.length || (demo && silent && !audio.current)) return;
    const failed = () => { setAudioError(true); capture.current?.abort(); };
    try {
      setAudioError(false);
      audio.current ??= soundtrack(tracks, failed);
      post(frame,{type:"audio-clock",enabled:true});
      audio.current.mute(silent);
      audio.current.listen(monitor.mutes,monitor.solo);
      void audio.current.unlock().catch(failed);
    } catch { failed(); }
  };
  useEffect(()=>{audio.current?.listen(monitor.mutes,monitor.solo);},[monitor]);
  useEffect(() => () => { audio.current?.close(); audio.current = null; }, [tracks]);
  // Opening a tool never interrupts the film. Actually starting a sample does:
  // the film and audition must not talk over one another. Ignore modal players.
  const auditions=useRef(null);
  useEffect(()=>{
    const root=player.current.closest('.an-output')?.parentElement;
    const tools=root?.querySelector(':scope > .vs-inspector');
    if (!tools || player.current.closest('dialog')) return;
    auditions.current=tools;
    const listen=event=>{
      if (event.target.matches('audio') && !capture.current) post(frame,{type:"pause"});
    };
    tools.addEventListener('play',listen,true);
    return ()=>{tools.removeEventListener('play',listen,true);auditions.current=null;};
  },[]);
  const started=useEffectEvent(()=>{
    for (const node of auditions.current?.querySelectorAll('audio') || []) node.pause();
    onStart?.();
  });
  useEffect(()=>{if (state.playing) started();},[state.playing]);
  const syncClock=useEffectEvent((at,playing,ended=false)=>{
    if (!Number.isFinite(at) || at<0 || at>total+.1) return;
    if (captureClock.current && (playing || ended)) captureClock.current.time=at;
    const play=playing && !document.hidden && !obscured && at<total && at<(playingWindow.current?.end ?? total);
    audio.current?.sync(at,play,capture.current ? 1 : speed);
  });
  const active = scenes.find(scene => scene.start <= time && time < scene.start + scene.duration) || scenes.at(-1);

  useEffect(() => {
    const cancel = () => { if (document.hidden) { capture.current?.abort(); post(frame, { type: "pause" }); } };
    document.addEventListener("visibilitychange", cancel);
    return () => { document.removeEventListener("visibilitychange", cancel); capture.current?.abort(); };
  }, []);

  async function record(format) {
    if (capture.current) { capture.current.abort(); return; }
    const controller = new AbortController();
    capture.current = controller;playingWindow.current=null;
    setCaptureError(false); setRecording(true);
    post(frame, { type: "speed", value: 1 });
    post(frame, { type: "seek", time: 0 });
    try {
      const silentGif=format==="image/gif";
      // A previous preview's played ranges must not certify a new recording.
      audio.current?.close();audio.current=null;
      if (!silentGif) enableAudio();
      controller.signal.throwIfAborted();
      const blob = await recordStage({audio:audio.current?.stream,stage:canvas.current,type:format,duration:total,signal:controller.signal,
        play:()=>{captureClock.current={time:0};post(frame,{type:"play",time:0});},
        complete:()=>captureClock.current?.time>=total-.15 && (silentGif || !tracks?.length || audio.current?.recorded())});
      downloadBlob(blob, `${exportName}.${format.split("/")[1].split(";")[0]}`);
    } catch { if (!controller.signal.aborted) setCaptureError(true); }
    finally { captureClock.current=null;audio.current?.sync(0, false); post(frame, { type: "pause" }); post(frame, { type: "speed", value: speed }); capture.current = null; setRecording(false); }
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
    if (data.lane==="shot") onEdit?.(data.index);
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
    let autoplay = !jump.current && (demo || (svg && !tracks?.length)) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onMessage = event => {
      const data = event.data;
      if (event.source !== frame.current?.contentWindow || data?.source !== "animation-preview") return;
      if (data.type==="audio-clock") {syncClock(data.time,true);return;}
      if (data.type==="picked") {picked(data);return;}
      if (jump.current > 0 && data.type === "ready" && data.controllable) {
        post(frame, { type:"seek", time:jump.current });
        jump.current = 0;
      }
      if (autoplay && !document.hidden && stage.current?.clientWidth && data.type === "ready" && data.controllable) {
        autoplay = false;
        post(frame, { type: "play", time: 0 });
      }
      if (data.type === "ready") setState(current => ({ ...current, ready:true,overlap:Array.isArray(data.overlap)?data.overlap.filter(n=>Number.isInteger(n) && n>=1 && n<=12).slice(0,12):[], overflow: Array.isArray(data.overflow) ? data.overflow.filter(n => Number.isInteger(n) && n >= 1 && n <= 12).slice(0, 12) : [], controllable: Boolean(data.controllable), total: Number.isFinite(data.duration) && data.duration > 0 && data.duration <= 120 ? data.duration : 0 }));
      else if (data.type === "time") {
        const time = Number.isFinite(data.time) ? Math.max(0, data.time) : 0;
        const playing = Boolean(data.playing);
        syncClock(time,playing,data.ended);
        setState(current => current.playing === playing && current.time === time ? current : { ...current, time, playing });
        if (!onInterval(time,playing,data.ended) && data.ended) onEnded();
      }
    };
    window.addEventListener("message", onMessage);
    post(frame, { type: "probe" });
    return () => { clearTimeout(timer); window.removeEventListener("message", onMessage); };
  }, [svg, demo, tracks]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let hidden = !node.clientWidth;
    const observer = new ResizeObserver(([{ contentRect: rect }]) => {
      if (!rect.width || !rect.height) {
        post(frame, { type: "pause" });
        capture.current?.abort();
        hidden = true;
      } else {
        setScale(Math.min(rect.width / width, rect.height / height));
        // Mobile starts on the chat tab. A ready event may have arrived offscreen.
        if (hidden) post(frame, { type: "probe" });
        hidden = false;
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);

  const startRequested=useEffectEvent(request=>{
    enableAudio();
    if (Number.isFinite(request.time)) {
      setIntervalLoop(null);
      const start=retainPlayhead(scenes,request.time,total);
      playingWindow.current=playableWindow(scenes,start);
      post(frame,{type:"play",time:start});
    } else post(frame,{type:"play",time:playFrom(time)});
  });
  const played=useRef(null);
  useEffect(()=>{
    if (playRequest && played.current!==playRequest && !obscured && state.controllable) {
      played.current=playRequest; startRequested(playRequest); onPlayed?.(null);
    }
  },[playRequest,obscured,state.controllable,onPlayed]);
  const toggle = () => { enableAudio(); post(frame, state.playing ? { type: "pause" } : { type: "play", time:playFrom(time) }); };
  const seek = value => {
    value=retainPlayhead(scenes,value,total);
    if (range && (value<range.start || value>=range.start+range.duration)) setIntervalLoop(null);
    setState(current => ({ ...current, time: value, playing: false })); post(frame, { type: "seek", time: value }); };

  useEffect(() => {
    if (obscured) {capture.current?.abort();post(frame, { type: "pause" });}
  }, [obscured]);
  useEffect(() => {
    onRecording?.(recording);
    return () => { if (recording) onRecording?.(false); };
  }, [onRecording, recording]);
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === player.current);
    const escape = e => {
      if (e.key !== "Escape" || e.isComposing || !expanded || e.defaultPrevented) return;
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
    if (expanded) return setExpanded(false);
    try {
      if (full) await document.exitFullscreen();
      else await player.current.requestFullscreen();
    } catch { setExpanded(!full); }
  }
  useImperativeHandle(ref, () => ({ seek, pause:()=>post(frame,{type:"pause"}),time:()=>time, record() {
    if (type && exportName && state.controllable && !recording && !obscured) void record(type);
  } }));
  const partial=playableWindow(scenes,time);
  const disabled = recording || !state.controllable || partial?.end===0;
  const jumpShot=delta=>{
    const next=scenes[(active?.index || 1)-1+delta];
    if (next?.ready) {seek(next.start);onSelectScene?.(next.index);}
  };
  return <div ref={player} className="an-player" data-expanded={expanded}>
    <div ref={stage} className="an-stage" data-pan={!recording && magnification>1}>
      <div ref={canvas} style={{ width: width * scale, height: height * scale, background: background === "grid" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 / 20px 20px" : background }} className="relative overflow-hidden shadow-lg">
        {(onMix || onVectorPick) && !full && !expanded && !recording && !obscured && <button type="button" className="an-pick-layer" disabled={disabled}
          aria-label={onVectorPick?t("点选矢量图形，回车选择画布中央的图形","Pick a vector shape. Enter picks the center."):t("点选文字、图片或字幕，回车编辑当前镜头","Pick text, artwork or captions. Enter edits this shot")}
          onClick={e=>{
            if (!e.detail) {if (onVectorPick) post(frame,{type:"pick",x:width/2,y:height/2});else if (active) onMix(active.index,"label");return;}
            const rect=e.currentTarget.getBoundingClientRect();
            post(frame,{type:"pick",x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height});
          }}/>}
        {guides && !recording && <div aria-hidden="true" className="pointer-events-none absolute inset-[6%] z-10 border border-dashed border-white/80"/>}
        <iframe ref={frame} title={t("动画预览", "Animation preview")} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} width={width} height={height} style={{ maxWidth: "none", pointerEvents: "none", border: 0, position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left" }} />
      </div>
    </div>

    {partial && <p role="status" className="text-xs text-secondary-text">{t(`已完成片段 ${partial.start.toFixed(1)}–${partial.end.toFixed(1)} 秒 · 未完成处自动暂停`,`Saved range ${partial.start.toFixed(1)}–${partial.end.toFixed(1)}s · pauses at unfinished shots`)}</p>}
    <div className="an-transport">
      <button type="button" onClick={() => seek(0)} disabled={disabled} aria-label={t("回到开头", "Back to start")}><RotateCcw size={15}/></button>
      <button type="button" className="an-play" onClick={toggle} disabled={disabled} aria-label={state.playing ? t("暂停", "Pause") : t("播放", "Play")}>{state.playing ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}</button>
      {scenes.length>1 && !demo && <>
        <button type="button" disabled={disabled || !scenes[(active?.index || 1)-2]?.ready} aria-label={t("上一镜","Previous shot")} onClick={()=>jumpShot(-1)}><SkipBack size={15}/></button>
        <button type="button" disabled={disabled || !scenes[active?.index]?.ready} aria-label={t("下一镜","Next shot")} onClick={()=>jumpShot(1)}><SkipForward size={15}/></button>
      </>}
      {onSplice && active && !full && !expanded && <>
        <button type="button" disabled={disabled || active.locked || active.captionsLocked || scenes.length>=12}
          title={t("在播放头处拆分，切点两侧各留至少 0.5 秒","Cut at the playhead. Leave at least 0.5s per side.")}
          onClick={()=>{seek(time);onSplice(active,"split",time);}}>{t("拆分","Split")}</button>
        <button type="button" disabled={disabled || active.locked || active.captionsLocked || !scenes[active.index]}
          onClick={()=>{seek(time);onSplice(active,"merge",time);}}>{t("合并下一镜","Join next")}</button>
      </>}
      <time>{clock(time)}<span> / {clock(total)}</span></time>
      <button type="button" aria-label={t("循环播放", "Loop")} title={t("循环播放", "Loop")} disabled={recording} aria-pressed={loop} onClick={() => {setIntervalLoop(null);setLoop(!loop);}}><Repeat size={15}/></button>
      {active?.ready && !demo && <button type="button" disabled={disabled} aria-pressed={!!range} title={t("循环当前镜头","Loop this shot")} onClick={()=>{setLoop(false);setIntervalLoop(range?null:active.index);}}>{t("本镜循环","Loop shot")}</button>}
      {tracks?.length > 0 && <button type="button" aria-label={muted ? t("开启预览声音", "Unmute preview") : t("预览静音", "Mute preview")} title={t("仅影响试听，不影响导出", "Preview only, exports keep the mix")} disabled={disabled} onClick={() => {
        enableAudio(!muted); setMuted(!muted);
        if (muted && !state.playing) post(frame, { type: "play", time:playFrom(time) });
      }}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}{muted && <span className="an-wide">{t("开启声音", "Sound on")}</span>}</button>}
      <Choice zh={zh} value={speed} aria-label={t("播放速度", "Playback speed")} disabled={recording} onChange={event => { const value = Number(event.target.value); setSpeed(value); post(frame, { type: "speed", value }); }}>{[0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}</Choice>
      {!demo && !recording && <Flyout up label={magnification===1?t("适应","Fit"):`${Math.round(magnification*100)}%`} icon={<Scan size={15}/>}>
        <div className="an-shot-tools">
          {[.5,.75,1,1.25,1.5,2,3].map(value=><button type="button" key={value} aria-pressed={value===magnification} onClick={()=>zoom(value)}>{value===1?t("适应画布","Fit canvas"):`${value*100}%`}</button>)}
        </div>
        <label><input type="checkbox" checked={guides} onChange={event=>showGuides(event.target.checked)}/> {t("显示 6% 安全区","Show 6% safe area")}</label>
        <p>{t("仅影响预览，不会写入导出。","Preview only. Exports stay unchanged.")}</p>
      </Flyout>}
      <button type="button" title={t("调整时间轴高度","Resize timeline")} aria-label={t("调整时间轴高度","Resize timeline")} onClick={()=>resizeTimeline(n=>(n+1)%3)}><PanelBottom size={15}/></button>
      <div className="an-end" />
      {svg && <Choice zh={zh} aria-label={t("预览背景", "Preview background")} disabled={recording} value={background} onChange={event => setBackground(event.target.value)}><option value="white">{t("浅色", "Light")}</option><option value="#15171c">{t("深色", "Dark")}</option><option value="grid">{t("透明网格", "Grid")}</option></Choice>}
      {active && onEdit && !full && !expanded && <button type="button" disabled={recording} aria-label={t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)} onClick={() => onEdit(active.index)}><PencilLine size={14}/><span className="an-wide">{t(`修改第 ${active.index} 镜`, `Edit scene ${active.index}`)}</span></button>}
      {recording ? <button type="button" onClick={() => capture.current?.abort()}>{t("取消录制", "Cancel")}</button> : exportName && state.controllable && !obscured && <Flyout label={t("录制", "Record")} icon={<Video size={15}/>} up>
        {type ? <>
          <button type="button" data-dismiss onClick={() => record(type)}>{t("录制", "Record")} {type.includes("mp4") ? "MP4" : "WebM"}</button>
          {total <= 15 && <button type="button" data-dismiss onClick={() => record("image/gif")}>{t("录制静音 GIF", "Record silent GIF")}</button>}
          <p>{t("请选择当前标签页并保持画面无遮挡。视频按预览尺寸录制并包含工程音轨。GIF 最长 15 秒，长边 480px。", "Share this tab and keep it clear. Video uses preview size and project audio. GIF up to 15s, 480px.")}</p>
        </> : t("当前浏览器不支持区域录制", "Region recording unavailable")}
      </Flyout>}
      <button type="button" disabled={recording} aria-label={full || expanded ? t("退出全屏", "Exit fullscreen") : t("全屏", "Fullscreen")} onClick={toggleFull}>{full || expanded ? <Minimize size={16}/> : <Maximize size={16}/>}</button>
    </div>
    <div hidden={!timelineSize} className="an-timeline-wrap" data-size={timelineSize}><AnimationTimeline {...{ monitor,setMonitor,locks,scenes, total, time, active, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, selectedIds, onSelectScene, svg }} onLane={full || expanded || recording ? null : onLane} editTimeline={full || expanded || recording ? null : editTimeline} disabled={disabled} onMix={full || expanded || recording ? null : onMix} /></div>
    {audioError && <p role="alert" className="text-xs text-secondary-text">{t("无法播放工程声音，请检查浏览器声音权限后重新播放。", "Project audio unavailable. Check browser audio permissions and play again.")}</p>}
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
