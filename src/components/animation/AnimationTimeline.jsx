"use client";

import LaneClip from "./LaneClip";
import { LockKeyhole,LockKeyholeOpen,AudioLines, Film, Captions, Mic, Music, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { memo, useEffect, useState, useRef } from "react";
import TimelineClips from "./TimelineClips";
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

function usePeaks(tracks) {
  const [peaks, setPeaks] = useState({});
  useEffect(() => {
    if (!tracks?.length || !window.OfflineAudioContext || document.hidden) return;
    const small=window.matchMedia("(max-width: 1023px)").matches;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      // Decode one copy per source, compute each slice separately and let the
      // buffer go before the next source. Prioritize speech on mobile.
      const sources=new Map();
      for (const [index,track] of tracks.entries()) {
        if (!track.src) continue;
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
        }
        setPeaks(current=>({...current,...batch}));
        if (small) await new Promise(resolve=>setTimeout(resolve,60));
      }
    },small?800:300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tracks]);
  return peaks;
}

const Bars = memo(function Bars({ peaks, label }) {
  if (!peaks) return label;
  return <svg className="h-4 w-full" viewBox={`0 0 ${peaks.length * 2} 16`} preserveAspectRatio="none" role="img" aria-label={label}>
    <path stroke="currentColor" d={peaks.map((h, i) => `M${2 * i + 1} ${8 - h / 2}v${h}`).join("")} />
  </svg>;
});

const seconds = value => `${Number(value.toFixed(1))}s`;

export default function AnimationTimeline({ locks=[],onLane,monitor, setMonitor, scenes, total, time, active, disabled, tracks, width, height, sources, pictures, captions, seek, zh, selectedScene, selectedIds, editTimeline, onSelectScene, onMix, svg }) {
  const peaks = usePeaks(tracks);
  const [zoom, setZoom] = useState(1);
  const strip = useRef(null);
  const t = (cn, en) => zh ? cn : en;
  const channels=(tracks || []).map((track,index)=>({...track,index,kind:track.kind==="speech"?"voice":track.kind || (track.loop?"music":"voice")}));
  const lanes=[
    ["text", Captions, t("字幕","Captions")],
    ["voice", Mic, t("旁白","Voice")],
    ["score", AudioLines,t("原声","Score")],
    ["music", Music,t("配乐","Music")],
    ["effects", AudioLines,t("音效","Effects")],
  ].filter(([key])=>channels.some(c=>c.kind===key) || (!svg && ((onMix && key!=="score") || (key==="text" && captions!=="off" && scenes.some(s=>s.narration || s.subtitles?.length)))));
  function action(shot,key,start,slot) {
    seek(start);
    if (shot) onSelectScene?.(shot);
    onMix?.(shot || active?.index,key,{slot,time:start,fromTimeline:true});
  }
  function solo(key) {setMonitor(old=>({...old,solo:old.solo===key?null:key}));}
  function mute(key) {setMonitor(old=>({...old,mutes:old.mutes.includes(key)?old.mutes.filter(k=>k!==key):[...old.mutes,key]}));}
  function lane(key,label) {
    const rows=channels.filter(track=>track.kind===key);
    const cells=key==="text" ? scenes.flatMap(s=>{
      const cues=captions==="off"?[]:shotCaptions(s,width);
      return cues.length ? cues.map((c,event)=>({event,shot:s.index,start:s.start+c.start,duration:c.end-c.start,text:c.text})) : [{shot:s.index,start:s.start,duration:s.duration,empty:true}];
    }) : rows;
    const clips=cells.length?cells:[{start:0,duration:total,empty:true}];
    return <div className="an-lane" data-kind={key} key={key}>
      {clips.map((cell,i)=>{
        const title=`${label} ${cell.shot||""} · ${seconds(cell.start)} – ${seconds(cell.start+cell.duration)} ${cell.text||""}`;
        return <LaneClip key={i} lane={key} source={key==="effects" && cell.shot?sources?.[`scenes/${cell.shot}.json`]:null} {...{cell,scenes,time,total,title}}
          disabled={disabled || (cell.empty && !onMix)} change={locks.includes(key)?null:onLane}
          click={()=>action(cell.shot,key,cell.empty && !cell.shot ? time:cell.start,cell.event)}>
          {cell.empty?<Plus size={12}/>:cell.text || <Bars peaks={peaks[cell.index]} label={label}/>}
        </LaneClip>;
      })}
    </div>;
  }
  const percent = time / total * 100;
  const count = Math.min(5 * zoom, Math.ceil(total * 5));
  useEffect(() => {
    const el = strip.current;
    const x = el.scrollWidth * percent / 100;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, x - el.clientWidth * .2);
  }, [percent, zoom]);
  return <div className="an-timeline" aria-label={t("分镜时间轴", "Scene timeline")}>
    <div className="an-legend">
      <button type="button" aria-label={zoom === 1 ? t("放大时间轴", "Zoom in") : t("适应全片", "Fit timeline")} onClick={() => setZoom(zoom === 1 ? 2 : 1)}>{zoom === 1 ? <ZoomIn size={15}/> : <ZoomOut size={15}/>}</button>
      <span><Film size={14}/><em>{svg ? "SVG" : t("画面", "Video")}</em></span>
      {lanes.map(([key,Icon,label])=><span key={key} title={label}><Icon size={14}/><em>{label}</em>
        {onLane && <button type="button" className="an-lane-lock" disabled={disabled} aria-pressed={locks.includes(key)}
          aria-label={`${label} · ${t("锁定轨道","Lock track")}`} onClick={()=>onLane({lane:key,edge:"lock"},time,`${label} · ${locks.includes(key)?t("解锁","Unlock"):t("锁定","Lock")}`)}>
          {locks.includes(key)?<LockKeyhole size={12}/>:<LockKeyholeOpen size={12}/>}
        </button>}
        {key!=="text" && channels.some(c=>c.kind===key) && setMonitor && <span className="an-monitors">
          <button type="button" aria-label={`${label} · ${t("仅预览静音","Mute preview")}`} title={t("仅在预览中静音","Mute monitor only")} aria-pressed={monitor.mutes.includes(key)} onClick={()=>mute(key)}>M</button>
          <button type="button" aria-label={`${label} · ${t("仅预览独听","Solo preview")}`} title={t("仅在预览中独听","Solo monitor only")} aria-pressed={monitor.solo===key} onClick={()=>solo(key)}>S</button>
        </span>}
      </span>)}
    </div>
    <div className="an-strip" ref={strip}>
      <div className="an-tracks" style={{width:`${zoom*100}%`,minWidth:zoom===1?0:scenes.length*84}}>
        <div className="an-ruler">
          {Array.from({length:count+1}, (_, i) => <span aria-hidden key={i} style={{left:`${100*i/count}%`}}>{seconds(total*i/count)}</span>)}
          <input type="range" min="0" max={total} step="0.01" value={time} disabled={disabled} onChange={event => seek(Number(event.target.value))} aria-label={t("播放进度", "Playback position")} />
        </div>
        <TimelineClips {...{scenes,total,time,disabled,selectedScene,active,zh,seek,onSelectScene,selectedIds,editTimeline,sources,pictures,width,height,captions,svg}}/>
        {lanes.map(([key,,label])=>lane(key,label))}
        <div aria-hidden className="an-needle" style={{left:`clamp(1px, ${percent}%, 100% - 2px)`}} />
      </div>
    </div>
  </div>;
}
