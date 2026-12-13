"use client";
import {useRef,useState} from "react";
import {Choice} from "./DirectorControls";
import LoopPicker from "./LoopPicker";
import {matchedMusic} from "@/lib/video/music-region";
import {musicURL} from "@/lib/video/audio-library";

// Only the selected preview loads audio. Browsing, seeking and auditioning
// a cue never replace the user's current bed or create a generation job.
export default function MusicBrowser({expanded,songs,selected,zh,choose,context,allowOffset=false}) {
  const t=(cn,en)=>zh?cn:en;
  const [query,search]=useState(""),[tempo,filter]=useState(""),[id,pick]=useState(selected);
  const [issue,fail]=useState(false),audio=useRef(null);
  const items=songs.filter(s=>(!tempo || s.bpm && (tempo==="slow"?s.bpm<85:tempo==="mid"?s.bpm>=85 && s.bpm<=120:s.bpm>120)) &&
    [s.name,s.mood,s.scene,s.author,s.attribution,s.bpm].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const ranked=matchedMusic(songs,context);
  const track=items.find(s=>s.id===id) || items[0];
  const seconds=Math.max(0,track?.preview || 0);
  async function listen(from) {
    const node=audio.current;
    fail(false);
    try {node.currentTime=from;await node.play();} catch {if (node.isConnected) fail(true);}
  }
  return <details open={expanded} className="an-music-browser" onToggle={e=>{if (!e.currentTarget.open) e.currentTarget.querySelectorAll("audio").forEach(node=>node.pause());}}>
    <summary>{t("找配乐 · 情绪、场景与节奏","Find music · mood, scene & tempo")} · {songs.length}</summary>
    <div className="grid gap-2 pt-2">
      {!!ranked.length && <div className="an-track-match">
        <strong>{t("按内容自动匹配","Matched to this film")}</strong>
        <small>{t("根据曲库标签和时长推荐，点选试听，不会替换当前音乐。","Based on tags and duration. Pick a suggestion to preview, not replace your music.")}</small>
        {ranked.map(({song,theme,full,pace,region})=><button type="button" key={song.id} aria-pressed={song.id===track?.id} onClick={()=>{
          audio.current?.pause();search("");filter("");pick(song.id);fail(false);
        }}><span>{song.name}</span><small>{[theme && t("题材匹配","Topic"),pace && t("适合讲解","Measured pace"),full?t("可覆盖全片","Full length"):region?t("有循环点","Loop points"):t("可循环","Loopable")].filter(Boolean).join(" · ")}</small></button>)}
      </div>}
      <input type="search" aria-label={t("搜索配乐","Search music")} placeholder={t("名称、情绪、场景、作者…","Name, mood, scene, artist…")} value={query} onChange={e=>search(e.target.value)}/>
      <Choice zh={zh} aria-label={t("节奏","Tempo")} value={tempo} onChange={e=>filter(e.target.value)}>
        <option value="">{t("所有节奏","Any tempo")}</option><option value="slow">&lt; 85 BPM</option><option value="mid">85–120 BPM</option><option value="fast">&gt; 120 BPM</option>
      </Choice>
      {track?<>
        <Choice zh={zh} value={track.id} aria-label={t("试听曲目","Preview track")} onChange={e=>{pick(e.target.value);fail(false);}}>
          {items.map(item=><option key={item.id} value={item.id}>{item.name} · {item.duration.toFixed(1)}s</option>)}
        </Choice>
        <span>{[track.mood,track.scene,track.bpm && `${track.bpm} BPM`,track.attribution].filter(Boolean).join(" · ")}</span>
        {track.peaks?.length>0 && <svg viewBox="0 0 192 40" className="h-9 w-full text-primary" aria-label={t("曲目波形","Track waveform")}><path stroke="currentColor" d={track.peaks.map((h,i)=>`M${2*i} ${20-h/5}v${2*h/5}`).join("")}/></svg>}
        <audio key={track.id} preload="none" controls ref={audio} src={musicURL(track.id)}/>
        <div className="an-shot-tools">
          <button type="button" onClick={()=>listen(seconds)}>{seconds?t(`试听推荐片段 · ${seconds}s`,`Preview from ${seconds}s`):t("从头试听","Listen from start")}</button>
          <button type="button" onClick={()=>{audio.current.pause();choose(track.id,0);}}>{t("使用这首","Use track")}</button>
          {allowOffset && <button type="button" onClick={()=>{const node=audio.current;node.pause();choose(track.id,Math.min(Math.floor(node.currentTime*100)/100,Math.max(0,track.duration-.1)));}}>{t("从当前试听点配乐","Use from here")}</button>}
        </div>
        {track.duration>=.5 && <LoopPicker key={`${track.id}:${track.region?.from}:${track.region?.to}`} src={musicURL(track.id)} duration={track.duration} initial={track.region} zh={zh} apply={region=>{audio.current?.pause();choose(track.id,region?.from || 0,region || undefined);}}/>}
        {issue && <p role="alert">{t("试听失败，原配乐未变。","Could not preview; current music unchanged.")}</p>}
      </>:<p>{t("没有匹配的配乐。","No matching music.")}</p>}
    </div>
  </details>;
}
