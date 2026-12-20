"use client";

import LaneClip from "./LaneClip";
import {frameClock} from "@/lib/video/frame-reference";
import { LockKeyhole,LockKeyholeOpen,AudioLines, Film, Captions, Mic, Music, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { memo, useEffect, useState, useRef } from "react";
import TimelineClips from "./TimelineClips";
import TrackVolume from "./TrackVolume";
import {audioLane} from "@/lib/video/track-volume";
export {Poster} from "./ShotPoster";
import { shotCaptions } from "@/lib/video/animation-director";
import { waveform } from "@/lib/video/animation-media";

// Decode serially at low sample rate. Playback and export never depend on this optional visualization.
async function decodeTrack(track, signal,small) {
  if (!track.src || track.src.length > 12000000) return null;
  const audio = new Audio();
  try {
    const duration = await new Promise(resolve => {
      const done = value => { clearTimeout(timer); signal.removeEventListener("abort", abort); resolve(value); };
      const abort = () => done(0);
      const timer = setTimeout(abort, 4000);
      signal.addEventListener("abort", abort, { once: true });
      audio.preload = "metadata";
      audio.onloadedmetadata = () => done(audio.duration);
      audio.onerror = abort;
      audio.src = track.src;
    });
    if (!(duration > 0 && duration <= (small?60:181)) || signal.aborted) return null;
    const binary = atob(track.src.slice(track.src.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const buffer = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes.buffer);
    return buffer;
  } finally {
    audio.onerror = audio.onloadedmetadata = null;
    audio.removeAttribute("src"); audio.load();
  }
}

function usePeaks(tracks, deferred) {
  const [peaks, setPeaks] = useState({});
  const decoded=useRef({tracks:null,indices:new Set()});
  useEffect(() => {
    if (deferred || !tracks?.length || !window.OfflineAudioContext || document.hidden) return;
    if (decoded.current.tracks!==tracks) decoded.current={tracks,indices:new Set()};
    const {indices}=decoded.current;
    const small=window.matchMedia("(max-width: 1023px)").matches;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      // Decode one copy per source, compute each slice separately and let the
      // buffer go before the next source. Prioritize speech on mobile.
      const sources=new Map();
      for (const [index,track] of tracks.entries()) {
        if (!track.src || indices.has(index)) continue;
        if (!sources.has(track.src)) sources.set(track.src,[]);
        sources.get(track.src).push({track,index});
      }
      for (const cells of sources.values()) {
        if (controller.signal.aborted || document.hidden) break;
        const buffer=await decodeTrack(cells[0].track,controller.signal,small).catch(()=>null);
        if (!buffer || controller.signal.aborted) continue;
        const batch={};
        for (const {track,index} of cells) {
          batch[index]=waveform(buffer.getChannelData(0),buffer.sampleRate,track.duration*(track.tempo || 1),track.loop,
            small?48:track.loop || track.kind==="score"?256:72,track.offset || 0,track.region);
          indices.add(index);
        }
        setPeaks(current=>({...current,...batch}));
        if (small) await new Promise(resolve=>setTimeout(resolve,60));
      }
    },small?800:300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tracks,deferred]);
  return peaks;
}

const Bars = memo(function Bars({ peaks, label }) {
  if (!peaks) return label;
  return <svg className="h-4 w-full" viewBox={`0 0 ${peaks.length * 2} 16`} preserveAspectRatio="none" role="img" aria-label={label}>
    <path stroke="currentColor" d={peaks.map((h, i) => `M${2 * i + 1} ${8 - h / 2}v${h}`).join("")} />
  </svg>;
});

const seconds = value => `${Number(value.toFixed(1))}s`;

export default function AnimationTimeline({ deferWaveforms=false, locks=[],onLane,monitor, setMonitor, volume, scenes, total, time, active, disabled, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, selectedIds, editTimeline, onSelectScene, onMix, svg }) {
  const peaks = usePeaks(tracks,deferWaveforms);
  const [manualZoom,setZoom]=useState(null);
  const strip = useRef(null), dragging=useRef(false);
  const [trackWidth,measure]=useState(0);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>measure(entry.contentRect.width));
    observer.observe(strip.current);
    return ()=>observer.disconnect();
  },[]);
  const t = (cn, en) => zh ? cn : en;
  const channels=(tracks || []).map((track,index)=>({...track,index,kind:audioLane(track)}));
  // Keep the real keys for locking, monitoring and trim operations. A second
  // row is only useful for a layered mix or to unlock an inactive stem.
  const scoreRow=channels.some(c=>c.kind==="score") || locks.includes("score");
  const musicRow=channels.some(c=>c.kind==="music") || locks.includes("music");
  const visibleLane=key=>{
    if (channels.some(c=>c.kind===key)) return true;
    if (svg) return false;
    if (key==="text" && captions!=="off" && scenes.some(s=>s.narration || s.subtitles?.length)) return true;
    if (!onMix) return false;
    if (key==="score") return scoreRow;
    return key!=="music" || !scoreRow || musicRow;
  };
  const lanes=[
    ["text", Captions, t("字幕","Captions")],
    ["voice", Mic, t("旁白","Voice")],
    ["score", Music,musicRow?t("原创配乐","Score"):t("配乐","Music")],
    ["music", Music,scoreRow?t("自选配乐","Track"):t("配乐","Music")],
    ["effects", AudioLines,t("音效","Effects")],
  ].filter(([key])=>visibleLane(key));
  function action(shot,key,start,slot) {
    seek(start);
    if (shot) onSelectScene?.(shot);
    onMix?.(shot || active?.index,key,{slot,time:start,fromTimeline:true});
  }
  function solo(key) {setMonitor(old=>({...old,solo:old.solo===key?null:key}));}
  function mute(key) {setMonitor(old=>({...old,mutes:old.mutes.includes(key)?old.mutes.filter(k=>k!==key):[...old.mutes,key]}));}
  const muted=key=>key!=="text" && (monitor?.solo ? monitor.solo!==key : monitor?.mutes.includes(key));
  function lane(key,label) {
    const rows=channels.filter(track=>track.kind===key);
    const cells=key==="text" ? scenes.flatMap(s=>{
      const cues=captions==="off"?[]:shotCaptions(s,width);
      return cues.length ? cues.map((c,event)=>({event,shot:s.index,start:s.start+c.start,duration:c.end-c.start,text:c.text})) : [{shot:s.index,start:s.start,duration:s.duration,empty:true}];
    }) : rows;
    const clips=cells.length?cells:[{start:0,duration:total,empty:true}];
    return <div className="an-lane" data-locked={locks.includes(key)} data-muted={muted(key) || volume?.levels[key]===0} data-kind={key} key={key}>
      {clips.map((cell,i)=>{
        const title=`${label} ${cell.shot||""} · ${seconds(cell.start)} – ${seconds(cell.start+cell.duration)} ${cell.text||""}`;
        return <LaneClip key={i} lane={key} source={key==="effects" && cell.shot?sources?.[`scenes/${cell.shot}.json`]:null} {...{cell,scenes,time,total,title}}
          disabled={disabled || (cell.empty && !onMix)} change={locks.includes(key)?null:onLane}
          click={()=>action(cell.shot,key,cell.empty && !cell.shot ? time:cell.start,cell.event)}>
          {cell.empty?<Plus size={12}/>:cell.text?<span className="vs-cue-label">{cell.text}</span>:<Bars peaks={peaks[cell.index]} label={key==="score"?t("原创配乐","Original score"):label}/>}
        </LaneClip>;
      })}
    </div>;
  }
  const percent = time / total * 100;
  // A range thumb reserves browser-dependent padding at both ends. Sample
  // the actual ruler instead so a pointer at a cut lands on that exact cut.
  function scrub(event,finish=false) {
    const drag=dragging.current;
    if (!drag || drag.id!==event.pointerId) return;
    const rect=event.currentTarget.getBoundingClientRect();
    const at=rect.width?Math.min(total,Math.max(0,total*(event.clientX-rect.left)/rect.width)):time;
    const value=Math.round(at*100)/100;
    if (finish) {dragging.current=null;seek(value,true);}
    else if (value!==drag.value) {drag.value=value;seek(value,false,true);}
  }
  function beginSeek(event) {
    if (disabled || !event.isPrimary || event.button!==0) return;
    event.preventDefault();
    event.currentTarget.focus({preventScroll:true});
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current={id:event.pointerId};
    scrub(event);
  }
  function cancelSeek(event) {
    if (dragging.current?.id!==event.pointerId) return;
    const {value}=dragging.current;
    dragging.current=null;
    seek(value ?? time,true);
  }
  function seekByKey(event) {
    if (disabled || dragging.current || event.altKey || event.metaKey || event.ctrlKey) return;
    const step=event.shiftKey?1:.01;
    const next={Home:0,End:total,PageUp:time+5,PageDown:time-5,ArrowUp:time+step,ArrowRight:time+step,ArrowDown:time-step,ArrowLeft:time-step}[event.key];
    if (!Number.isFinite(next)) return;
    event.preventDefault();
    seek(Math.max(0,Math.min(total,Math.round(next*100)/100)),true);
  }
  // On a phone, fitting a minute into the visible strip can leave just a
  // few pixels between two cut handles. Start at an editable scale. Keep a
  // deliberate fit/zoom choice and use one scale for ALL lanes and the ruler.
  const levels=[1,1.5,2,3,4,6,8,12,16];
  const readable=scenes.length>1?scenes.length*92:0;
  const automatic=trackWidth?(levels.find(level=>trackWidth*level>=readable) ?? levels.at(-1)):1;
  const zoom=manualZoom ?? automatic;
  const fitLabel=zoom===1 && automatic>1?t("恢复自动缩放","Restore auto zoom"):t("适应全片","Fit timeline");
  const pixels=trackWidth*zoom;
  const tick=[.1,.25,.5,1,2,5,10,15,20,30,60,120].find(step=>pixels*step/total>=70) || total;
  const count=Math.ceil(total/tick);
  useEffect(() => {
    const el = strip.current;
    if (!el.clientWidth) return;
    const x = el.scrollWidth * percent / 100;
    if (!dragging.current && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth)) el.scrollLeft = Math.max(0, x - el.clientWidth * .2);
  }, [percent, zoom,trackWidth]);
  return <div className="an-timeline" aria-label={t("分镜时间轴", "Scene timeline")}>
    <div className="an-legend">
      <div className="vs-timeline-zoom" role="group" aria-label={t("时间轴缩放","Timeline zoom")}>
        <button type="button" aria-label={t("缩小时间轴","Zoom out")} disabled={zoom===1} onClick={()=>setZoom(levels[levels.indexOf(zoom)-1])}><ZoomOut size={15}/></button>
        <button type="button" aria-label={fitLabel} title={fitLabel} onClick={()=>setZoom(zoom===1?null:1)}>{zoom}×</button>
        <button type="button" aria-label={t("放大时间轴","Zoom in")} disabled={zoom===levels.at(-1)} onClick={()=>setZoom(levels[levels.indexOf(zoom)+1])}><ZoomIn size={15}/></button>
      </div>
      <span title={t("画面","Video")}><Film size={14}/><em>{svg ? "SVG" : t("画面", "Video")}</em></span>
      {lanes.map(([key,Icon,label])=>{
        const hasAudio=key!=="text" && channels.some(c=>c.kind===key);
        return <div className="an-lane-title" key={key} data-kind={key}>
        {hasAudio && volume ? <TrackVolume {...{zh,label,volume}} lane={key} locked={locks.includes(key)} muted={muted(key)}/>
          : <><Icon size={14}/><em>{label}</em></>}
        {onLane && <button type="button" className="an-lane-lock" disabled={disabled} aria-pressed={locks.includes(key)}
          aria-label={`${label} · ${t("锁定轨道","Lock track")}`} onClick={()=>onLane({lane:key,edge:"lock"},time,`${label} · ${locks.includes(key)?t("解锁","Unlock"):t("锁定","Lock")}`)}>
          {locks.includes(key)?<LockKeyhole size={12}/>:<LockKeyholeOpen size={12}/>}
        </button>}
        {hasAudio && setMonitor && <span className="an-monitors">
          <button type="button" aria-label={`${label} · ${t("仅预览静音","Mute preview")}`} title={t("仅在预览中静音","Mute monitor only")} aria-pressed={monitor.mutes.includes(key)} onClick={()=>mute(key)}>M</button>
          <button type="button" aria-label={`${label} · ${t("仅预览独听","Solo preview")}`} title={t("仅在预览中独听","Solo monitor only")} aria-pressed={monitor.solo===key} onClick={()=>solo(key)}>S</button>
        </span>}
      </div>;})}
    </div>
    <div className="an-strip" ref={strip}>
      <div className="an-tracks" style={{width:`${zoom*100}%`}}>
        <div className="an-ruler" style={{"--tick":`${100*tick/total/5}%`}}>
          {Array.from({length:count}, (_,i)=>i*tick).filter(v=>!v || pixels*(total-v)/total>54).map(v=><span aria-hidden key={v} style={{left:`${100*v/total}%`}}>{Number(v.toFixed(2))}s</span>)}
          {pixels>95 && <span aria-hidden className="vs-end-tick" style={{left:"100%"}}>{seconds(total)}</span>}
          <div role="slider" tabIndex={disabled?-1:0} aria-disabled={disabled} aria-valuemin={0} aria-valuemax={total}
            aria-valuenow={time} aria-valuetext={frameClock(time)} aria-label={t("播放进度", "Playback position")}
            title={t("拖动定位，方向键微调，Shift 跳一秒","Drag to seek, arrows to nudge, Shift for one second")}
            onKeyDown={seekByKey} onPointerDown={beginSeek} onPointerMove={event=>scrub(event)}
            onPointerUp={event=>scrub(event,true)} onPointerCancel={cancelSeek} onLostPointerCapture={cancelSeek}/>
        </div>
        <TimelineClips {...{scenes,total,time,disabled,selectedScene,active,zh,seek,onSelectScene,selectedIds,editTimeline,sources,pictures,width,height,captions,svg}}/>
        {lanes.map(([key,,label])=>lane(key,label))}
        <div aria-hidden className="an-needle" style={{left:`clamp(1px, ${percent}%, 100% - 2px)`}} />
      </div>
    </div>
  </div>;
}
