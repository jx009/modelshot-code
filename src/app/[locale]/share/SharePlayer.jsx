"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { LoaderCircle, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import {connectPlates,fetchPlate} from "@/lib/video/plate-player";
import { sharePlayback } from "@/lib/video/share-playback";

const clock = value => Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0");

export default function SharePlayer({ ref, pictureCount,pictureLink,recordId,zh, width, height, tracks, duration, preview, initialTime = 0, reload }) {
  const root = useRef(null), stage = useRef(null), frame = useRef(null), player = useRef(null);
  const [pictures,setPictures]=useState(pictureCount?"loading":"ready");
  const resumePicture=useRef(false);
  useEffect(()=>{
    if(!pictureCount || !frame.current) return;
    if(recordId) return connectPlates(frame.current,(picture,signal)=>picture<pictureCount?fetchPlate("/api/admin/video-records/playback",{
      method:"POST",signal,cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:recordId,picture})
    }):null);
    if(!pictureLink) return;
    return connectPlates(frame.current,(slot,signal)=>slot<pictureCount?fetchPlate("/api/animation/share",{
      method:"POST",signal,cache:"no-store",body:new URLSearchParams({link:pictureLink,picture:String(slot)})
    }):null);
  },[pictureLink,recordId,pictureCount,preview]);
  const t = (cn, en) => zh ? cn : en;
  const [ready, setReady] = useState("loading");
  const [scale, setScale] = useState(1);
  const [full, setFull] = useState(false), [expanded, setExpanded] = useState(false);
  const [{ state, time, muted, error }, update] = useState({ state: "paused", time: 0, muted: false });
  useImperativeHandle(ref, () => ({ pause: () => { resumePicture.current=false; player.current?.pause(); } }), []);

  useEffect(() => {
    const iframe = frame.current, screen = stage.current;
    const send = message => iframe.contentWindow?.postMessage(message, "*");
    // Only the playhead crosses the sandbox boundary. Keep at most one
    // outstanding paint, coalescing stale frames on slower webviews.
    let request = 0, waiting = false, queued = null, initialized = false;
    function draw(time) {
      if (!initialized) return;
      if (waiting) { queued = time; return; }
      waiting = true;
      send({ type: "seek", time, request: ++request });
    }
    let running=false;
    const engine = sharePlayback({ duration, tracks, draw, update:view=>{
      running=view.state!=="paused";
      update(view);
    } });
    player.current = engine;
    const timer = setTimeout(() => setReady("failed"), 20000);
    function receive(event) {
      const data = event.data;
      if (event.source !== iframe.contentWindow || data?.source !== "animation-preview") return;
      if(data.type==="pictures" && ["loading","failed","ready"].includes(data.state)) {
        setPictures(data.state);
        if(data.state==="ready") {
          if(resumePicture.current && !running && !document.hidden && engine.time<duration) engine.toggle();
          resumePicture.current=false;
        } else {
          if(data.state==="failed") resumePicture.current=false;
          else if(running) resumePicture.current=true;
          if(running) engine.pause();
        }
        return;
      }
      if (data.type === "ready") {
        clearTimeout(timer);
        if (data.controllable && !initialized) {
          initialized = true;
          if (initialTime > 0) engine.seek(initialTime);
        }
        setReady(data.controllable ? "ready" : "failed");
      } else if (data.type === "time" && data.request === request) {
        waiting = false;
        if (queued !== null) {
          const next = queued;
          queued = null;
          draw(next);
        }
      }
    }
    function resize() {
      if (screen.clientWidth && screen.clientHeight) setScale(Math.min(screen.clientWidth / width, screen.clientHeight / height));
    }
    function pause() { resumePicture.current=false; engine.pause(); }
    function visibility() { if (document.hidden) pause(); }
    function change() { setFull(document.fullscreenElement === root.current); }
    function escape(event) { if (event.key === "Escape") setExpanded(false); }
    const observer = new ResizeObserver(resize);
    observer.observe(screen);
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    send({ type: "probe" });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
      resumePicture.current=false;
      engine.close();
      player.current = null;
    };
  }, [width, height, tracks, duration, preview, initialTime]);

  async function fullscreen() {
    if (expanded) return setExpanded(false);
    if (document.fullscreenElement === root.current) return document.exitFullscreen();
    try { await root.current.requestFullscreen(); } catch { setExpanded(true); }
  }
  const playing = state === "playing", busy = state === "preparing", disabled = ready !== "ready" || pictures!=="ready";
  const toggle = () => player.current?.toggle();
  const label = busy ? t("取消缓冲", "Cancel buffering") : playing ? t("暂停", "Pause")
    : time >= duration ? t("重播", "Replay") : t("播放", "Play");
  const icon = size => busy ? <LoaderCircle className="animate-spin" size={size}/>
    : playing ? <Pause size={size} fill="currentColor"/> : time >= duration ? <RotateCcw size={size}/> : <Play size={size} fill="currentColor"/>;
  return <div ref={root} className="film-watch" data-expanded={expanded}>
    <div ref={stage} className="film-screen">
      <div style={{ width: width * scale, height: height * scale }}>
        <iframe ref={frame} title={t("视频作品", "Shared film")} sandbox="allow-scripts" referrerPolicy="no-referrer"
          srcDoc={preview} width={width} height={height} tabIndex={-1}
          style={{ width, height, maxWidth: "none", maxHeight: "none", display: "block", pointerEvents: "none", border: 0, transform: "scale(" + scale + ")", transformOrigin: "top left" }}/>
      </div>
      {pictures==="failed" && ready!=="failed"?<button type="button" onClick={()=>frame.current?.contentWindow?.postMessage({type:"picture-probe"},"*")}>{t("插画加载失败，点击重试","Image unavailable. Tap to retry.")}</button>
        : ready === "loading" || (ready==="ready" && pictures==="loading") ? <span role="status"><LoaderCircle size={18} className="motion-safe:animate-spin"/>{t("正在准备画面…", "Preparing film…")}</span>
        : ready === "failed" ? <button type="button" onClick={() => reload(initialTime)}>{t("画面加载失败，点击重试", "Film unavailable. Tap to retry.")}</button>
        : <button type="button" aria-label={label} onClick={toggle}>
          {!playing && <span>{icon(26)}</span>}
          {busy && <small role="status">{t("正在缓冲声音…", "Buffering audio…")}</small>}
        </button>}
    </div>
    <div className="film-controls">
      <button type="button" disabled={disabled} onClick={toggle} aria-label={label}>{icon(17)}</button>
      <time>{clock(time)} / {clock(duration)}</time>
      <input aria-label={t("播放进度", "Seek")} type="range" min="0" max={duration} step="0.01" value={time}
        disabled={disabled} onChange={event => player.current?.seek(Number(event.target.value))}/>
      {tracks.some(track => track.volume > 0) && <button type="button" disabled={disabled} onClick={() => player.current?.mute()}
        aria-label={muted ? t("开启声音", "Unmute") : t("静音", "Mute")}>{muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>}
      <button type="button" aria-label={full || expanded ? t("退出全屏", "Exit fullscreen") : t("全屏", "Fullscreen")}
        onClick={fullscreen}>{full || expanded ? <Minimize size={17}/> : <Maximize size={17}/>}</button>
    </div>
    {error && <p role="alert">{error === "load" ? <>{t("音轨加载中断。", "Audio interrupted. ")}
      <button type="button" onClick={() => reload(time)}>{t("重新加载", "Reload")}</button></>
      : t("声音已中断，请点播放重试，或选择静音观看。", "Audio interrupted. Tap play to retry or mute to watch.")}</p>}
  </div>;
}
