"use client";

import {useEffect,useRef,useState} from "react";
import {MoveDiagonal2,RotateCw} from "lucide-react";
import {layerLabel} from "@/lib/video/stickers";
import Modal from "@/components/ui/Modal";
import {layerDocument} from "@/lib/video/animation-media";
import {nudgeLayer,transformLayer} from "@/lib/video/layer-geometry";
import {Choice} from "./DirectorControls";
import {animationMessage} from "./messages";

const point=(e,r)=>({x:e.clientX-r.left,y:e.clientY-r.top});
const visible=(l,time)=>!l.hidden && l.start<=time && l.end>time;
const middle=l=>(l.start+l.end)/2;

// One immutable background, one sandboxed renderer. The editable surface only
// sends bounded coordinates, never HTML, image URLs or a complete project.
export default function LayerCanvas({zh,scene,file,width,height,captions,initial,close,apply}) {
  const t=(cn,en)=>zh?cn:en;
  const [base]=useState(()=>({file,scene,width,height,captions}));
  const [layers,setLayers]=useState(base.scene.layers);
  const [id,select]=useState(initial.id);
  const [time,seek]=useState(middle(initial));
  const [result,load]=useState(null);
  const [scale,resize]=useState(1);
  const [guides,showGuides]=useState(true);
  const frame=useRef(null),stage=useRef(null),drag=useRef(null);
  const selected=layers.find(l=>l.id===id);
  const duration=base.scene.duration;
  const title=t(`第 ${scene.index} 镜 · 画布排版`,`Shot ${scene.index} · Arrange layers`);
  useEffect(()=>{
    const controller=new AbortController();
    layerDocument(base.file,base.scene,base.width,base.height,base.captions,controller.signal)
      .then(doc=>{if (!controller.signal.aborted) load({doc});})
      .catch(e=>{if (!controller.signal.aborted) load({error:e.code || 'ANIMATION_MEDIA_MISSING'});});
    return ()=>controller.abort();
  },[base]);
  useEffect(()=>{
    const observer=new ResizeObserver(entries=>resize(entries[0].contentRect.width/width));
    observer.observe(stage.current);
    return ()=>observer.disconnect();
  },[width]);
  function draw(items,at) {
    const boxes=items.map(({id,x,y,w,h,rotation})=>({id,x,y,w,h,rotation}));
    frame.current?.contentWindow?.postMessage({type:'layout-frame',boxes,time:at},'*');
  }
  useEffect(()=>{
    const raf=requestAnimationFrame(()=>draw(layers,time));
    return ()=>cancelAnimationFrame(raf);
  },[layers,time]);
  function update(next) {
    setLayers(items=>items.map(l=>l.id===next.id?next:l));
  }
  function start(e,layer) {
    if (!e.isPrimary || e.button!==0 || drag.current) return;
    const rect=stage.current.getBoundingClientRect();
    const mode=e.target.closest('[data-grip]')?.dataset.grip || 'move';
    select(layer.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={pointer:e.pointerId,layer,mode,origin:point(e,rect),rect};
  }
  function move(e) {
    const d=drag.current;
    if (!d || d.pointer!==e.pointerId) return;
    update(transformLayer(d.layer,d.mode,d.origin,point(e,d.rect),d.rect,e.shiftKey));
  }
  function end(e) {
    const d=drag.current;
    if (!d || d.pointer!==e.pointerId) return;
    if (e.type==='pointercancel') update(d.layer);
    drag.current=null;
  }
  function keyboard(e,l) {
    if (e.metaKey || e.ctrlKey || drag.current) return;
    const next=nudgeLayer(l,e.key,e.shiftKey,e.altKey);
    if (next===l) return;
    e.preventDefault();e.stopPropagation();select(l.id);update(next);
  }
  const label=(layer,i)=>`${i+1} · ${layerLabel(layer,zh)?.slice(0,26) || t("图层","Layer")}`;
  return <Modal className="an-voice-dialog an-layout-dialog" label={title} onClose={close}>
    <header><strong>{title}</strong><label><input type="checkbox" checked={guides} onChange={e=>showGuides(e.target.checked)}/> {t("安全区","Safe area")}</label></header>
    <div className="an-layout-well">
      <div className="an-layout-stage" ref={stage} style={{aspectRatio:`${width}/${height}`,width:`min(100%, ${58*width/height}dvh)`}}>
        {result?.doc?<iframe ref={frame} title={title} tabIndex={-1} sandbox="allow-scripts" referrerPolicy="no-referrer" width={width} height={height} style={{transform:`scale(${scale})`}} srcDoc={result.doc} onLoad={()=>draw(layers,time)}/>:<p role="status">{result?.error?animationMessage(result.error,zh):t("正在准备画面…","Preparing shot…")}</p>}
        {guides && <i className="an-layout-guides"/>}
        {result?.doc && layers.map((l,i)=>visible(l,time) && <button key={l.id} type="button" className="an-layout-box" aria-label={label(l,i)} aria-pressed={id===l.id}
          style={{left:`${l.x}%`,top:`${l.y}%`,width:`${l.w}%`,height:`${l.h}%`,transform:`rotate(${l.rotation}deg)`}}
          onClick={()=>select(l.id)} onPointerDown={e=>start(e,l)} onPointerMove={move} onPointerCancel={end} onPointerUp={end} onLostPointerCapture={end} onKeyDown={e=>keyboard(e,l)}>
          {id===l.id && <><span data-grip="rotate" title={t("旋转","Rotate")}><RotateCw size={15}/></span><span data-grip="resize" title={t("从中心缩放","Resize from center")}><MoveDiagonal2 size={15}/></span></>}
        </button>)}
      </div>
    </div>
    <div className="an-layout-controls">
      <Choice zh={zh} aria-label={t("当前图层","Active layer")} value={id} onChange={e=>{const l=layers.find(l=>l.id===e.target.value);select(l.id);seek(middle(l));}}>
        {layers.map((l,i)=>!l.hidden && l.end>l.start && <option key={l.id} value={l.id}>{label(l,i)}</option>)}
      </Choice>
      <label>{time.toFixed(2)}s<input type="range" min={0} max={Math.max(0,duration-.001)} step="0.001" value={time} onChange={e=>seek(Number(e.target.value))}/></label>
      {visible(selected,time)?<output>X {selected.x}% · Y {selected.y}% · {selected.w}% × {selected.h}% · {selected.rotation}°</output>:<button type="button" className="text-primary" onClick={()=>seek(middle(selected))}>{t("跳到图层出现位置","Jump to layer")}</button>}
    </div>
    <p>{t("拖动画面中的图层，用右侧手柄旋转或缩放。方向键移动，Alt + 方向键缩放，[ ] 旋转，Shift 加大步长。","Drag a layer or its rotation and resize handles. Arrows move, Alt + arrows resize, [ ] rotate, Shift increases the step.")}</p>
    {!!(scene.labels?.length || scene.motions?.length) && <p>{t("底图文字与动效使用已保存版本，请在混剪预览中核对全部改动。","The background uses saved labels and motion. Review all changes in the mix preview.")}</p>}
    <footer className="an-shot-tools">
      <button type="button" onClick={()=>setLayers(base.scene.layers)}>{t("还原布局","Reset layout")}</button>
      <button type="button" onClick={close}>{t("取消","Cancel")}</button>
      <button type="button" disabled={!result?.doc || layers===base.scene.layers} onClick={()=>apply(layers,id)}>{t("应用到草稿","Apply to draft")}</button>
    </footer>
  </Modal>;
}
