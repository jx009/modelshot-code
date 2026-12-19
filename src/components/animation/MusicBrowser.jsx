"use client";
import {useLayoutEffect, useRef, useState} from "react";
import {Check, ChevronDown, Music2, Pause, Play, Search, SlidersHorizontal} from "lucide-react";
import {Choice} from "./DirectorControls";
import StudioAudio from "./StudioAudio";
import LoopPicker from "./LoopPicker";
import {matchedMusic} from "@/lib/video/music-region";
import {musicURL} from "@/lib/video/audio-library";
import "./studio-tools.css";

const batch=5;
export function songTitle(song) {
  const suffix=` · ${song.author} · CC0`;
  return song.author && song.name.endsWith(suffix)?song.name.slice(0,-suffix.length):song.name;
}

// Searching and auditioning only change the local preview. A track is committed
// to the draft exclusively by an explicit use/offset/loop action.
export default function MusicBrowser({expanded,songs,selected,zh,choose,context,allowOffset=false}) {
  const t=(cn,en)=>zh?cn:en;
  const [query,search]=useState(""),[tempo,filter]=useState(""),[id,pick]=useState(null);
  const [limit,setLimit]=useState(batch), [issue,fail]=useState(false);
  const [playing,markPlaying]=useState(null);
  const audio=useRef(null), requested=useRef(null);
  const ranked=matchedMusic(songs,context);
  const matches=new Map(ranked.map(item=>[item.song.id,item]));
  const list=[...ranked.map(item=>item.song),...songs.filter(item=>!matches.has(item.id))];
  const term=query.trim().toLowerCase();
  const items=list.filter(s=>Number.isFinite(s.duration) && s.duration>0 && (!tempo || s.bpm && (tempo==="slow"?s.bpm<85:tempo==="mid"?s.bpm>=85 && s.bpm<=120:s.bpm>120)) &&
    [s.name,s.mood,s.scene,s.author,s.attribution,s.bpm].join(" ").toLowerCase().includes(term));
  const track=items.find(item=>item.id===(id ?? selected)) || items[0];
  const current=track?.id;
  const visible=items.slice(0,limit);
  if (track && !visible.includes(track)) visible.unshift(track);
  function reset() {audio.current?.pause();requested.current=null;markPlaying(null);setLimit(batch);pick(null);fail(false);}
  async function listen(from) {
    const node=audio.current;
    if (!node) return;
    fail(false);
    try {node.currentTime=from;await node.play();} catch (e) {if(node.isConnected && e.name!=="AbortError") fail(true);}
  }
  useLayoutEffect(()=>{
    if (requested.current && requested.current.id===current) {
      const {from}=requested.current;
      requested.current=null;void listen(from);
    }
  },[current]);
  function preview(item) {
    const from=item.preview || 0;
    if (current===item.id) {
      const node=audio.current;
      if (node && !node.paused) return node.pause();
      return void listen(node && !node.ended && node.currentTime>0?node.currentTime:from);
    }
    audio.current?.pause();markPlaying(null);requested.current={id:item.id,from};pick(item.id);
  }
  function apply(offset=0,region) {
    audio.current?.pause();choose(current,offset,region);
    if (term || tempo) {search("");filter("");setLimit(batch);}
    pick(current);
  }
  return <details className="vt-library" open={expanded}>
    <summary data-lane="music" className="vt-fold"><Music2 size={16}/><span>{t("配乐库","Music library")}</span><small>{songs.length}</small><ChevronDown size={15}/></summary>
    <div className="vt-browser">
      <div className="vt-search">
        <div><Search size={15}/><input type="search" aria-label={t("搜索配乐","Search music")} placeholder={t("曲名、情绪、作者","Track, mood, artist")} value={query} onChange={e=>{reset();search(e.target.value);}}/></div>
        <Choice zh={zh} icon={SlidersHorizontal} aria-label={t("节奏","Tempo")} value={tempo} onChange={e=>{reset();filter(e.target.value);}}>
          <option value="">{t("节奏","Tempo")}</option><option value="slow">&lt; 85 BPM</option><option value="mid">85–120 BPM</option><option value="fast">&gt; 120 BPM</option>
        </Choice>
      </div>
      {!track ? <div className="vt-empty"><span>{t("没有匹配的配乐","No matching tracks")}</span>
        {(term || tempo) && <button type="button" className="vt-link" onClick={()=>{reset();search("");filter("");}}>{t("清空筛选","Clear filters")}</button>}
      </div> : <>
        <div className="vt-section-title"><span>{term || tempo?t("搜索结果","Matches"):t("优先推荐","Recommended first")}</span>
          {selected && selected!==current && songs.some(s=>s.id===selected) && <button type="button" className="vt-link" onClick={()=>{reset();search("");filter("");}}>{t("返回已用曲目","Back to current")}</button>}
        </div>
        <div className="vt-songs">{visible.map(song=>{
          const match=matches.get(song.id), active=song===track;
          const hint=match?.theme?t("题材匹配","Topic match"):match?.pace?t("适合讲解","Speech-friendly"):match?.full?t("覆盖全片","Full length"):match?.region?t("有循环点","Loop points"):song.mood;
          const audible=playing===song.id && active;
          const action=audible?t("暂停","Pause"):t("试听","Preview");
          return <button type="button" key={song.id} aria-pressed={audible} data-applied={song.id===selected} onClick={()=>preview(song)} title={action}>
            <i aria-label={action} role="img">{audible?<Pause size={12} fill="currentColor"/>:<Play size={12} fill="currentColor"/>}</i>
            <span><strong>{songTitle(song)}</strong><small>{[song.author,hint,song.bpm && `${song.bpm} BPM`].filter(Boolean).join(" · ")}</small></span>
            {song.id===selected?<Check size={15} aria-label={t("已选用","In mix")}/>:audible && <small>{t("试听中","Preview")}</small>}
            <time>{song.duration.toFixed(1)}s</time>
          </button>;
        })}</div>
        {limit<items.length && <button type="button" className="vt-link" onClick={()=>setLimit(n=>n+batch)}>{t("查看更多曲目","More tracks")}</button>}
        <div className="vt-listening">
          <div className="vt-section-title"><strong>{songTitle(track)}</strong><small>{current===selected?t("已选用","In mix"):t("仅试听","Preview")}</small></div>
          <StudioAudio zh={zh} label={songTitle(track)} audioRef={audio}
            onPlaying={()=>{fail(false);markPlaying(current);}} onPause={()=>markPlaying(null)} onEnded={()=>markPlaying(null)}
            onError={()=>{fail(true);markPlaying(null);}} duration={track.duration} peaks={track.peaks} src={musicURL(track.id)}/>
          {issue && <p role="alert">{t("未能开始试听，配乐没有改变。","Could not start playback. Your music hasn't changed.")}</p>}
          <div className="vt-actions">
            <button type="button" className="vt-accent" onClick={()=>apply()}>{current===selected?t("从头使用","Use from start"):t("使用这首","Use track")}</button>
            {allowOffset && <button type="button" onClick={()=>apply(Math.min(Math.floor(audio.current.currentTime*100)/100,Math.max(0,track.duration-.1)))}>{t("从试听点开始","Use from here")}</button>}
            {track.preview>0 && <button type="button" onClick={()=>listen(0)}>{t("从头试听","Play from start")}</button>}
          </div>
          <small className="vt-credit">{[track.scene,track.attribution || (track.author && track.name.endsWith(" · CC0")?`${track.author} · CC0`:track.author)].filter(Boolean).join(" · ")}</small>
        </div>
        {track.duration>=.5 && <LoopPicker key={`${track.id}:${track.region?.from}:${track.region?.to}`} src={musicURL(track.id)} duration={track.duration} initial={track.region} zh={zh} apply={region=>apply(region?.from || 0,region || undefined)}/>}
      </>}
    </div>
  </details>;
}
