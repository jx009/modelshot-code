"use client";

import {effectAnchor} from "@/lib/video/lane-edit";
import {actionPoints,alignEffect} from "@/lib/video/motion-edit";
import {useState,useMemo,useRef} from "react";
import {ChevronDown, Clock3, Crosshair, Plus, Trash2, Upload, Volume2} from "lucide-react";
import StudioAudio from "./StudioAudio";
import {motionNames} from "./MotionEditor";
import {accents,bundledEffect} from "@/lib/video/audio-library";
import {Choice} from "./DirectorControls";

const round=value=>Math.round(value*1000)/1000;
const bound=(value,max)=>Math.max(0,Math.min(max,value));

function Seconds({label,value,max,change,min=0}) {
  return <label>{label}<input type="number" min={min} max={max} step={.01} value={value} onChange={e=>change(Math.max(min,bound(Number(e.target.value),max)))}/></label>;
}
const thumbSize=16;
function AudioSlider({label,value,change,min=0,max=1,lane,disabled,seconds=false}) {
  // Keep the gesture local: writing the mix on every move rebuilds the preview and undo history.
  const drag=useRef(null);
  const [preview,setPreview]=useState(null);
  const current=preview ?? value, step=seconds ? 0.001 : 0.01;
  const text=seconds?`${round(current)}s`:`${Math.round(current*100)}%`;
  const fill=max>min?bound((current-min)/(max-min),1):0;
  function at(clientX) {
    const {origin,travel}=drag.current;
    const ratio=bound((clientX-origin)/travel,1);
    return round(min+Math.round(ratio*(max-min)/step)*step);
  }
  function start(event) {
    const input=event.currentTarget;
    if (!event.isPrimary || event.button!==0 || drag.current || input.matches(":disabled")) return;
    const {left,width}=input.getBoundingClientRect();
    const travel=width-thumbSize, origin=left+thumbSize/2;
    if (travel<=0) return;
    event.preventDefault();
    input.focus({preventScroll:true});
    input.setPointerCapture(event.pointerId);
    // Grabbing the thumb off-center should not change the level until it moves.
    const offset=event.clientX-(origin+fill*travel);
    drag.current={id:event.pointerId,travel,origin:origin+(Math.abs(offset)<=thumbSize/2?offset:0)};
    setPreview(at(event.clientX));
  }
  function move(event) {
    if (drag.current?.id===event.pointerId) setPreview(at(event.clientX));
  }
  function finish(event) {
    if (drag.current?.id!==event.pointerId) return;
    const next=event.type==="pointerup" && !event.currentTarget.matches(":disabled")?at(event.clientX):value;
    drag.current=null;
    setPreview(null);
    if (next!==value) change(next);
  }
  return <div className="vt-level"><span>{seconds?<Clock3 size={14}/>:<Volume2 size={14}/>}{label}<output aria-hidden="true">{text}</output></span>
    <input data-lane={lane} disabled={disabled || max<=min} aria-label={label} aria-valuetext={text} type="range" min={min} max={max} step={step} value={current}
      style={{"--gain":`${fill*100}%`,"--thumb":`${thumbSize}px`}}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
      onChange={event=>{if (!drag.current && event.target.valueAsNumber!==value) change(event.target.valueAsNumber);}}/></div>;
}
export function Level(props) {
  return <AudioSlider {...props}/>;
}
export function VoiceFades({value,change,zh,locked=false}) {
  const t=(cn,en)=>zh?cn:en;
  const fade={fadeIn:0,fadeOut:0,...value};
  return <fieldset className="an-mix-grid" disabled={locked}>
    <legend>{t("人声边缘淡化 · 秒","Voice edges · seconds")}</legend>
    <Seconds label={t("淡入","Fade in")} value={fade.fadeIn} max={1} change={fadeIn=>change({...fade,fadeIn})}/>
    <Seconds label={t("淡出","Fade out")} value={fade.fadeOut} max={1} change={fadeOut=>change({...fade,fadeOut})}/>
    <button type="button" className="text-primary" onClick={()=>change({fadeIn:0,fadeOut:0})}>{t("取消淡化","No fades")}</button>
  </fieldset>;
}
export function OffsetEditor({voice,patch,zh}) {
  const limit=Math.max(0,round(voice.duration-(voice.voiceDuration||voice.duration)));
  return <div className="an-mix-options">
    <Level label={zh?"本镜人声音量":"Shot gain"} min={.01} disabled={voice.locked} value={voice.voiceGain ?? 1} change={voiceGain=>patch({voiceGain})}/>
    {limit>0 && <AudioSlider seconds label={zh?"本镜配音起点":"Voice start"} max={limit} disabled={voice.locked}
      value={voice.voiceOffset || 0} change={voiceOffset=>patch({voiceOffset})}/>}
  </div>;
}
export function BedEditor({value,change,duration,sourceDuration,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const set=patch=>change({...value,...patch});
  return <details className="vt-bed">
    <summary className="vt-fold"><span>{t("剪辑与淡化","Timing & fades")}</span><small>{value.start} – {value.end??duration}s</small><ChevronDown size={15}/></summary>
    <div className="an-mix-grid">
      <Seconds label={t("从原曲","Source in")} value={value.offset} min={value.region?.from || 0} max={value.region?value.region.to-.001:Math.max(0,(sourceDuration||1800)-.01)} change={offset=>set({offset})}/>
      <Seconds label={t("落在片中","Timeline in")} value={value.start} max={duration} change={start=>set({start})}/>
      <Seconds label={t("结束位置","Timeline out")} value={value.end??duration} max={duration} change={end=>set({end:end===duration?null:end})}/>
      <Seconds label={t("淡入","Fade in")} value={value.fadeIn} max={duration} change={fadeIn=>set({fadeIn})}/>
      <Seconds label={t("淡出","Fade out")} value={value.fadeOut} max={duration} change={fadeOut=>set({fadeOut})}/>
      <label><input type="checkbox" checked={value.loop} onChange={e=>set({loop:e.target.checked,...(!e.target.checked?{region:undefined}:{})})}/> {t("循环","Loop")}</label>
    </div>
    {value.region && <p>{t("反复播放原曲片段","Looping source range")} · {value.region.from}–{value.region.to}s <button type="button" className="text-primary" onClick={()=>set({region:undefined,offset:0})}>{t("改为整曲循环","Loop entire song")}</button></p>}
    <button type="button" className="vt-link" onClick={()=>set({end:null,start:0,offset:value.region?.from || 0,fadeIn:0,fadeOut:0})}>{t("恢复全片范围","Reset range")}</button>
  </details>;
}
export function EffectsEditor({scene,source,zh,patch,playhead,upload,fxVolume,setFxVolume,enable,seek,fxLibrary=[]}) {
  const t=(cn,en)=>zh?cn:en;
  const [selected,select]=useState(accents[0].id);
  const library=fxLibrary.map(item=>({...item,library:true,zh:item.name,en:item.name,src:item.previewUrl}));
  const all=[...accents,...library];
  const option=all.find(f=>f.id===selected) || accents[0];
  const list=scene.fx || [];
  const part=useMemo(()=>source?JSON.parse(source):null,[source]);
  const points=actionPoints(part,scene);
  const [anchor,choose]=useState(0),[problem,report]=useState(false);
  const point=points[anchor] || points[0];
  const labels={start:t("动作开始","Motion in"),end:t("动作落点","Motion out"),cut:t("切镜","Cut"),cue:t("字幕","Caption"),layer:t("图层","Layer")};
  function put(i,changes) {patch({fx:list.map((c,j)=>i===j?{...c,...changes}:c)});}
  function add(item,time=bound(playhead()-scene.start,scene.duration-.05)) {
    const placement=alignEffect(item,time,scene.duration);
    if (!placement || list.length>=12) {report(true);return;}
    report(false);enable();
    patch({fx:[...list,{...(item.library?{library:item.id}:item.src?{sample:item.id}:{asset:item.id}),...placement,sync:item.sync || 0,fadeIn:0,fadeOut:0,gain:.65}]});
  }
  const targets=motionNames(part,zh);
  const describe=p=>{
    const motion=p.kind==="start" || p.kind==="end";
    const target=motion?targets.get(p.name):p.name;
    return `${p.at.toFixed(3)}s · ${labels[p.kind]} · ${target}`;
  };
  const full=list.length>=12;
  return <div className="vt-effects">
    <Level label={t("全片音效音量","Effects volume")} value={fxVolume} change={setFxVolume}/>
    <section className="vt-section">
      <h4 className="vt-section-title">{t("添加音效","Add effect")}<small role="status">{list.length} / 12</small></h4>
      <Choice zh={zh} data-lane="effects" aria-label={t("音效库","Sound effects")} value={option.id} onChange={e=>{select(e.target.value);report(false);}}>
        {all.map(c=><option key={c.id} value={c.id}>{t(c.zh,c.en)}</option>)}
      </Choice>
      <StudioAudio zh={zh} duration={option.duration} peaks={option.peaks} src={option.src} label={t(option.zh,option.en)}/>
      <div className="vt-actions">
        <button type="button" className="vt-accent" disabled={full} onClick={()=>add(option)}><Plus size={15}/>{t("添加到播放头","At playhead")}</button>
        <label className="vt-upload"><Upload size={14}/>{t("上传音效","Upload MP3")}<input className="sr-only" disabled={full} type="file" accept="audio/mpeg,.mp3" onChange={e=>{upload(e.target.files?.[0],add);e.target.value="";}}/></label>
      </div>
      <small className="vt-credit">{option.library?option.attribution:"SoundKit · Soundza · CC0 1.0"}</small>
      {full && <p role="status">{t("本镜已有 12 段音效，可替换或移除。","This shot has 12 effects. Replace or remove one.")}</p>}
      {problem && <p role="alert">{t("此处可用时长不足，请换一个落点。","Not enough room here. Choose another anchor.")}</p>}
    </section>
    {point && <section className="vt-section">
      <h4>{t("按动作添加","Sync to motion")}</h4>
      <Choice zh={zh} aria-label={t("选择动作落点","Choose a sync point")} value={points.indexOf(point)} onChange={e=>{choose(Number(e.target.value));report(false);}}>
        {points.map((p,i)=><option key={i} value={i}>{describe(p)}</option>)}
      </Choice>
      <div className="vt-actions">
        <button type="button" onClick={()=>seek(scene.index-1,point.at)}><Crosshair size={14}/>{t("定位动作","Locate")}</button>
        <button type="button" disabled={full} onClick={()=>add(option,point.at)}>{t("对齐重音并添加","Align & add")}</button>
      </div>
    </section>}
    {!!list.length && <h4>{t("本镜已用音效","Effects in this shot")}</h4>}
    {list.map((cue,i)=>{
      const sound=cue.library?library.find(c=>c.id===cue.library):bundledEffect(cue.sample),src=sound?.src || (cue.asset && `/api/assets/${encodeURIComponent(cue.asset)}`);
      const name=sound?t(sound.zh,sound.en):t("自定义音效","Custom effect");
      return <details key={i} className="vt-effect-item">
        <summary className="vt-fold"><span>{i+1}. {name}</span><small>{cue.start} – {round(cue.start+cue.duration)}s</small><ChevronDown size={15}/></summary>
        {src && <StudioAudio zh={zh} src={src} duration={sound?.duration} peaks={sound?.peaks} label={name}/>}
        <AudioSlider seconds label={t("镜头内位置","Position")} max={Math.max(0,round(scene.duration-cue.duration))} value={cue.start} change={start=>put(i,{start})}/>
        <Level label={t("音量","Gain")} min={.01} value={cue.gain} change={gain=>put(i,{gain})}/>
        {src && <div className="an-mix-grid">
          <Seconds label={t("裁剪起点","Trim in")} value={cue.offset} max={sound?.duration || 1800} change={offset=>put(i,{offset})}/>
          <Seconds label={t("长度","Length")} min={.025} value={cue.duration} max={scene.duration-cue.start} change={duration=>put(i,{duration})}/>
          <Seconds label={t("淡入","Fade in")} value={cue.fadeIn} max={cue.duration} change={fadeIn=>put(i,{fadeIn})}/>
          <Seconds label={t("淡出","Fade out")} value={cue.fadeOut} max={cue.duration} change={fadeOut=>put(i,{fadeOut})}/>
        </div>}
        <div className="vt-actions"><button type="button" onClick={()=>{
          const placement=alignEffect(option,cue.start+effectAnchor(cue),scene.duration);
          if (!placement) {report(true);return;}
          report(false);
          const replacement={...(option.library?{library:option.id}:{sample:option.id}),...placement,sync:option.sync || 0,gain:cue.gain,fadeIn:0,fadeOut:0};
          patch({fx:list.map((c,j)=>i===j?replacement:c)});
        }}>{t("保持重音位置并替换","Replace at same accent")}</button>
        <button type="button" className="vt-remove" onClick={()=>patch({fx:list.filter((_,j)=>j!==i)})}><Trash2 size={14}/>{t("移除音效","Remove")}</button></div>
      </details>;
    })}
  </div>;
}
