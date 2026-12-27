"use client";

import {useEffect,useImperativeHandle,useRef,useState} from "react";
import {Pause,Play} from "lucide-react";
import {speechSlices} from "@/lib/video/clip-sources";
import {playbackTracks,mixGain} from "@/lib/video/audio-plan";

// Use one native player so the existing onPlayCapture exclusivity also applies
// to auditions. Never play an entire source file for a trimmed or merged shot.
export default function TakePlayer({ref,scene,file,zh,onSync,onListened,onStart,active=true,range,label,sources}) {
  const start=scene.start || 0;
  const whole=file?.speechAsset;
  const origin=file?.speechStart || 0,skip=Math.max(0,start-origin),delay=Math.max(0,origin-start);
  const source=whole ? [{asset:whole,start:delay,envelope:{...file.speechFade,start:delay-skip,duration:file.speechDuration ?? Infinity,volume:file.voiceVolume ?? 1},tempo:file.speechTempo || 1,
    offset:(file.speechSourceOffset || 0)+skip*(file.speechTempo || 1),duration:Math.min(scene.duration-delay,(file.speechDuration ?? Infinity)-skip),volume:file.voiceVolume ?? 1}]
    : playbackTracks(speechSlices(scene).map(t=>({...t,kind:"voice",start:(scene.voiceOffset || 0)+t.start,
      volume:(file?.voiceVolume ?? 1)*(scene.voiceGain ?? 1)*t.gain})));
  const tracks=range?source.flatMap(t=>{
    const local=Math.max(range.start,t.start),end=Math.min(range.end,t.start+t.duration);
    return end>local?[{...t,envelope:{...(t.envelope || t),start:(t.envelope || t).start-range.start},start:local-range.start,duration:end-local,offset:t.offset+(local-t.start)*t.tempo}]:[];
  }):source;
  if (!active || !tracks.length || tracks[0].duration<=0) return null;
  return <Sequence key={JSON.stringify([start,tracks,range])} ref={ref} {...{tracks,sources,onSync,onListened,onStart,active,zh,label}} title={scene.title}/>;
}

function Sequence({ref,tracks,sources,onSync,onListened,onStart,active,title,zh,label}) {
  const audio=useRef(null),frame=useRef(null),position=useRef(0),slot=useRef(-1);
  const [time,display]=useState(0),[playing,setPlaying]=useState(false),[failed,fail]=useState(false);
  const uninterrupted=useRef(true);
  const end=tracks.at(-1).start+tracks.at(-1).duration;
  function pause() {
    cancelAnimationFrame(frame.current);frame.current=null;
    audio.current?.pause();setPlaying(false);onSync?.(position.current,false);
  }
  useImperativeHandle(ref,()=>({pause}));
  useEffect(()=>{
    const node=audio.current;
    if (!active) {node.pause();cancelAnimationFrame(frame.current);frame.current=null;}
    // A hidden tab suspends animation frames, not necessarily the native
    // audio element. Stop at the last observed cursor, never play past a trim.
    function hide() {
      if (!document.hidden || frame.current==null) return;
      cancelAnimationFrame(frame.current);frame.current=null;node.pause();
      setPlaying(false);onSync?.(position.current,false);
    }
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);cancelAnimationFrame(frame.current);frame.current=null;node.pause();};
  },[active,onSync]);
  function play(from) {
    const node=audio.current;
    onStart?.();
    cancelAnimationFrame(frame.current);
    let cursor=from>=end-.001 ? 0:from, last=performance.now();
    if (!cursor) uninterrupted.current=true;
    slot.current=-1;
    setPlaying(true);fail(false);
    function step() {
      const now=performance.now();
      const index=tracks.findIndex(t=>cursor<t.start+t.duration-.0001);
      if (index<0) {pause();display(end);position.current=end;if (uninterrupted.current) onListened?.();return;}
      const t=tracks[index];
      if (cursor<t.start) {
        if (!node.paused) node.pause();
        cursor=Math.min(t.start,cursor+(now-last)/1000);
        slot.current=-1;
      } else if (slot.current!==index) {
        slot.current=index;
        node.src=sources?.get(t.asset) || `/api/assets/${encodeURIComponent(t.asset)}`;
        node.playbackRate=t.tempo;node.volume=mixGain(t.envelope || t,cursor);
        node.currentTime=t.offset+(cursor-t.start)*t.tempo;
        node.play().catch(e=>{if (e.name!=="AbortError" && node.isConnected) {pause();fail(true);}});
      } else if (node.ended) {
        if (node.currentTime+.09<t.offset+t.duration*t.tempo) {
          uninterrupted.current=false;pause();fail(true);return;
        }
        cursor=t.start+t.duration;
      }
      else if (node.paused) {pause();return;}
      else cursor=Math.min(t.start+t.duration,t.start+Math.max(0,node.currentTime-t.offset)/t.tempo);
      if (slot.current===index) node.volume=mixGain(t.envelope || t,cursor);
      position.current=cursor;last=now;
      display(cursor);onSync?.(cursor,true);
      frame.current=requestAnimationFrame(step);
    }
    step();
  }
  const action=playing?(zh?"暂停":"Pause"):(label || (zh?"试听":"Listen"));
  return <div className={label?"vs-take-controls":"flex min-w-0 items-center gap-2 text-xs"}>
    <audio hidden ref={audio} preload="none"/>
    <button type="button" aria-label={`${action} · ${title}`} onClick={()=>playing && frame.current!=null?pause():play(position.current)}>{playing && active?<Pause size={16}/>:<Play size={16}/>}{label && action}</button>
    <input className="min-w-0 flex-1" type="range" min={0} max={end} step={.01} value={time} aria-label={title} onChange={e=>{
      const value=Number(e.target.value);uninterrupted.current=value===0;pause();display(value);position.current=value;
    }}/>
    <span aria-live="off">{time.toFixed(1)} / {end.toFixed(1)}s</span>
    {failed && <span role="alert">{zh?"录音加载失败":"Take unavailable"}</span>}
  </div>;
}
