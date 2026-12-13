"use client";

import {useRef,useState} from "react";
import {LockKeyhole,GripVertical, LoaderCircle, Plus} from "lucide-react";
import {moveSelection,rollingCut} from "@/lib/video/shot-plan";
import {Poster} from "./ShotPoster";

export default function TimelineClips({scenes,total,time,disabled,selectedScene,active,zh,seek,onSelectScene,selectedIds=[],editTimeline,sources,pictures,width,height,captions,svg}) {
  const t=(cn,en)=>zh?cn:en;
  const [hint,setHint]=useState(null);
  const bar=useRef(null),drag=useRef(null),suppressClick=useRef(false);
  const picked=scene=>selectedIds.length ? selectedIds.includes(scene.shotId) : selectedScene===scene.index;
  const group=scene=>picked(scene) && selectedIds.length ? selectedIds : [scene.shotId];
  function begin(event,scene,edge) {
    if (disabled || !editTimeline || event.button!==0 || !event.isPrimary || drag.current || scene.locked) return;
    if (!edge && event.pointerType==="touch" && !event.target.closest("[data-grip]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    suppressClick.current=false;
    drag.current={pointer:event.pointerId,x:event.clientX,edge,scene};
  }
  function proposal(event) {
    const gesture=drag.current;
    if (!gesture || gesture.pointer!==event.pointerId || !editTimeline) return null;
    const {scene,x,edge}=gesture;
    const bounds=bar.current.getBoundingClientRect();
    if (!bounds.width || Math.abs(event.clientX-x)<4) return null;
    const second=Math.max(0,Math.min(total,(event.clientX-bounds.left)*total/bounds.width));
    if (edge) {
      const rows=rollingCut(scenes,scene.index-1,second,Math.min(.14,6*total/bounds.width),time);
      const start=scene.start+rows[scene.index-1].duration;
      return {rows,start,snapped:Math.abs(start-time)<.001,note:`${scene.index} / ${scene.index+1} · ${start.toFixed(2)}s`};
    }
    const dest=scenes.find(s=>second<s.start+s.duration) || scenes.at(-1);
    const rows=moveSelection(scenes,group(scene),dest.index-1);
    const at=rows.findIndex(s=>s.shotId===scene.shotId);
    const start=rows.slice(0,at).reduce((n,s)=>n+s.duration,0);
    return {rows,start,note:t(`第 ${scene.index} 镜 → 第 ${at+1} 镜`,`Shot ${scene.index} → ${at+1}`)};
  }
  function submit(change) {
    if (!change || change.rows.every((s,i)=>s.shotId===scenes[i].shotId && Math.abs(s.duration-scenes[i].duration)<.0001)) return;
    editTimeline(change);
  }
  function cancel() {drag.current=null;setHint(null);}
  function finish(event) {
    const change=proposal(event);
    if (change) {event.preventDefault();suppressClick.current=true;setTimeout(()=>{suppressClick.current=false;},0);submit(change);}
    cancel();
  }
  function move(event) {
    if (!drag.current) return;
    const change=proposal(event);
    if (change) event.preventDefault();
    setHint(change);
  }
  function keys(event,scene,edge) {
    if (event.key==="Escape") {cancel();return;}
    if (!editTimeline || (!edge && !event.altKey) || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const delta=event.key==="ArrowLeft"?-1:1;
    if (edge) {
      const rows=rollingCut(scenes,scene.index-1,scene.start+scene.duration+delta*(event.shiftKey?1:.1),0);
      const start=scene.start+rows[scene.index-1].duration;
      submit({rows,start,note:`${scene.index} / ${scene.index+1} · ${start.toFixed(2)}s`});
    } else {
      const rows=moveSelection(scenes,group(scene),scene.index-1+delta);
      submit({rows,start:scenes[scene.index-1+delta]?.start || 0,note:t("调整镜头顺序","Change shot order")});
    }
  }
  const handlers=(scene,edge)=>({onPointerDown:e=>begin(e,scene,edge),onPointerMove:move,onPointerUp:finish,onPointerCancel:cancel,onLostPointerCapture:cancel,onKeyDown:e=>keys(e,scene,edge)});
  return <div ref={bar} className="an-clips">
    {!scenes.length && <button type="button" disabled={disabled} onClick={()=>seek(0,true)}>{svg?"SVG":"HTML"} · {total}s</button>}
    {scenes.map((scene,i)=><div key={scene.shotId || scene.index} className="an-clip-slot" data-state={scene.fillable?"missing":scene.pending?"producing":scene.ready?"ready":"waiting"} data-locked={!!scene.locked} style={{width:`${100*scene.duration/total}%`}}>
      <button type="button" aria-label={`${t("第","Shot ")}${scene.index}${t(" 镜","")} · ${scene.title} · ${scene.duration}s${scene.locked?t(" · 已锁定"," · Locked"):""}${!scene.ready?scene.fillable?t(" · 缺失，可补生成"," · Missing, select to fill"):t(" · 待制作"," · Pending"):""}`} disabled={disabled || (!scene.ready && !(scene.fillable && onSelectScene))} aria-current={active===scene?"time":undefined} aria-pressed={onSelectScene?picked(scene):undefined}
        title={`${scene.index}. ${scene.title} · ${scene.duration}s${editTimeline?t(" · 拖动排序，Alt + 左右键移动"," · Drag or Alt + arrows to move"):""}`}
        {...handlers(scene,false)} onClick={e=>{
          if (suppressClick.current && e.detail) {suppressClick.current=false;return;}
          const multi=e.shiftKey || e.ctrlKey || e.metaKey;
          if (scene.ready) seek(scene.start);
          onSelectScene?.(scene.index,multi?e.shiftKey?"range":"toggle":"pick");
        }}>
        {scene.locked?<LockKeyhole size={12}/>:editTimeline && <span data-grip><GripVertical size={13}/></span>}
        {scene.ready?<Poster source={sources?.[`scenes/${scene.index}.json`]} scene={scene} {...{width,height,captions,pictures}}/>:
          scene.fillable?<Plus size={15}/>:scene.pending?<LoaderCircle className="animate-spin" size={14}/>:null}
        <span className="vs-clip-label"><strong>{scene.title}</strong><b>{String(scene.index).padStart(2,"0")}</b><small>{scene.ready?`${Number(scene.duration.toFixed(2))}s`:scene.fillable?t("补生成","Fill"):scene.pending?t("制作中","Producing"):t("待制作","Pending")}</small></span>
      </button>
      {editTimeline && i<scenes.length-1 && <button type="button" className="an-cut-handle" role="slider" aria-label={t(`移动第 ${i+1} 镜切点`,`Adjust cut after shot ${i+1}`)}
        aria-valuemin={scene.start+.5} aria-valuenow={scene.start+scene.duration} aria-valuemax={scenes[i+1].start+scenes[i+1].duration-.5}
        title={t("拖动或按左右键调整切点，Shift 跳一秒","Drag or use arrows. Shift moves a second.")}
        disabled={disabled || scene.locked || scenes[i+1].locked} {...handlers(scene,true)}/>}
    </div>)}
    {hint && <output className="an-cut-marker" data-snapped={hint.snapped} style={{left:`${100*hint.start/total}%`,transform:hint.start>total*.65?"translateX(-100%)":"none"}}>{hint.note}</output>}
  </div>;
}
