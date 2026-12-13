"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import {LoaderCircle, Pause, Play, RotateCcw, Volume2, VolumeX} from "lucide-react";
import "./studio-audio.css";

function clock(seconds, short) {
  if (short) return `${seconds.toFixed(3)}s`;
  return `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,"0")}`;
}

// One native media node per preview. External loop, sync, replay and editor
// pause handlers still operate on this node; UI state follows its events.
export default function StudioAudio(props) {
  return <Player key={props.src} {...props}/>;
}

function Player({zh, src, label, audioRef, duration, peaks, onPlaying, onPause, onWaiting, onEnded, onError,
  onLoadedMetadata, preload="none", ...audioProps}) {
  const t=(cn,en)=>zh?cn:en;
  const ref=useRef(null);
  const bind=useCallback(node=>{ref.current=node;if(audioRef) audioRef.current=node;},[audioRef]);
  const [status,setStatus]=useState("idle");
  const [time,position]=useState(0), [length,measure]=useState(null);
  const [volume,adjust]=useState(1), [showVolume,toggleVolume]=useState(false);
  const total=length || (Number.isFinite(duration) && duration>0?duration:0);
  const short=total>0 && total<10;
  const playing=status==="playing", waiting=status==="loading", failed=status==="error";
  const now=total?Math.min(time,total):time;
  useEffect(()=>{
    const audio=ref.current;
    if (!audio) return;
    const pauseHidden=()=>{if(document.hidden || audio.closest("details:not([open])")) audio.pause();};
    const parents=[];
    for(let el=audio.parentElement;el;el=el.parentElement) if(el.tagName==="DETAILS") parents.push(el);
    const watch=()=>{
      document.addEventListener("visibilitychange",pauseHidden);
      for(const el of parents) el.addEventListener("toggle",pauseHidden);
    };
    const unwatch=()=>{
      document.removeEventListener("visibilitychange",pauseHidden);
      for(const el of parents) el.removeEventListener("toggle",pauseHidden);
    };
    if(!audio.paused) watch();
    audio.addEventListener("play",watch);audio.addEventListener("pause",unwatch);
    return ()=>{unwatch();audio.removeEventListener("play",watch);audio.removeEventListener("pause",unwatch);audio.pause();};
  },[]);
  async function toggle() {
    const audio=ref.current;
    if (!audio) return;
    if (!audio.paused && !failed) {audio.pause();return;}
    if (failed) audio.load();
    setStatus("loading");
    try {await audio.play();} catch(error) {
      if (audio.isConnected && error.name!=="AbortError") setStatus("error");
    }
  }
  const action=waiting||playing?t("暂停","Pause"):failed?t("重新试听","Retry"):t("试听","Play");
  const seek=t("定位音频","Seek audio"), loudness=t("试听音量","Preview volume");
  const progress=total ? `${now/total*100}%` : "0%";
  const waveform=Array.isArray(peaks) && peaks.length===96;
  return <div className="va-player" data-active={playing} role="group" aria-label={label}>
    <audio {...audioProps} hidden preload={preload} ref={bind} src={src} aria-label={label}
      onLoadedMetadata={e=>{const n=e.currentTarget.duration;if(Number.isFinite(n) && n>0) measure(n);onLoadedMetadata?.(e);}}
      onTimeUpdate={e=>position(e.currentTarget.currentTime)} onPlay={()=>setStatus("loading")}
      onPlaying={e=>{setStatus("playing");onPlaying?.(e);}}
      onWaiting={e=>{if(!e.currentTarget.paused)setStatus("loading");onWaiting?.(e);}}
      onPause={e=>{setStatus(old=>old==="error"?old:"idle");onPause?.(e);}}
      onEnded={e=>{setStatus("idle");onEnded?.(e);}}
      onError={e=>{setStatus("error");onError?.(e);}}/>
    <div className="va-transport">
      <button className="va-play" type="button" onClick={toggle} disabled={!src} title={action} aria-label={`${action} · ${label}`}>
        {waiting?<LoaderCircle size={15} className="motion-safe:animate-spin"/>:playing?<Pause size={14} fill="currentColor"/>:failed?<RotateCcw size={15}/>:<Play size={14} fill="currentColor"/>}
      </button>
      <div className="va-scrub" data-wave={waveform} style={{"--played":progress}}>
        {waveform && <svg aria-hidden="true" viewBox="0 0 192 44" preserveAspectRatio="none">
          <path stroke="currentColor" d={peaks.map((h,i)=>`M${2*i+1} ${22-h/5}v${Math.max(1,2*h/5)}`).join("")}/>
        </svg>}
        <i aria-hidden="true"/>
        <input type="range" min={0} max={total || 1} value={now} disabled={!total} step="0.01" aria-label={`${seek} · ${label}`}
          aria-valuetext={clock(now,short)} onChange={e=>{
            const node=ref.current;
            if (!node.readyState) node.preload="metadata";
            node.currentTime=Number(e.target.value);position(node.currentTime);
          }}/>
      </div>
      <output aria-live="off">{total ? <>{(playing || now>0) ? <>{clock(now,short)}<span> / {clock(total,short)}</span></> : clock(total,short)}</> : "–:––"}</output>
      <button type="button" aria-label={loudness} title={loudness} aria-expanded={showVolume} onClick={()=>toggleVolume(v=>!v)}>
        {volume>0?<Volume2 size={16}/>:<VolumeX size={16}/>}
      </button>
    </div>
    {showVolume && <div className="va-level"><span>{loudness}</span><input type="range" min={0} max={1} step={.01} value={volume} aria-label={loudness} onChange={e=>{
      ref.current.volume=Number(e.target.value);adjust(ref.current.volume);
    }}/><output>{Math.round(100*volume)}%</output></div>}
    {failed && !onError && <small role="alert">{t("试听失败，点击重试。","Playback failed. Select retry.")}</small>}
  </div>;
}
