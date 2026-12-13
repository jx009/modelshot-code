"use client";

import {layerLabel,stickers} from "@/lib/video/stickers";
import LayerCanvas from "./LayerCanvas";
import {useState} from "react";
import {ArrowUp,ArrowDown,Eye,EyeOff,Plus,Trash2} from "lucide-react";
import {requestKey} from "@/lib/client-api";
import {Choice,useDecision} from "./DirectorControls";

const round=n=>Math.round(1000*n)/1000;
function StickerTray({zh,pick,current,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  return <div className="an-stickers">
    <div>{stickers.map(item=><button type="button" key={item.id} aria-pressed={item.id===current} disabled={disabled}
      onClick={()=>pick(item.id)}><span style={{backgroundImage:`url(${item.src})`}}/>{t(item.zh,item.en)}</button>)}</div>
    <small>Microsoft Fluent Emoji · <a href="/video/fluent/LICENSE.txt" target="_blank" rel="noreferrer">MIT</a> · {t("已内置，免费使用","Built in · free")}</small>
  </div>;
}
export default function LayerStack({zh,scene,images,patch,target,file,width,height,captions}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,dialog]=useDecision(zh);
  const layers=scene.layers || [];
  const [canvas,open]=useState(false);
  const [selected,select]=useState(target?.layerId);
  const current=layers.find(l=>l.id===selected) || layers.at(-1);
  const index=layers.indexOf(current);
  const assets=[...new Set([...images.map(image=>image.id),scene.imageId,...layers.map(o=>o.imageId)].filter(Boolean))];
  function add(type,sticker) {
    const id=requestKey(),start=0,end=scene.duration;
    const item={id,start,end,type,opacity:1,hidden:false,rotation:0,entrance:"fade",x:10,y:12,
      ...(type==="text"?{text:t("新文字","New text"),color:"#ffffff",bold:true,size:46,align:"center",w:80,h:24}:
        type==="sticker"?{sticker,fit:"contain",w:30,h:30,x:35,y:35,entrance:"zoom"}:
        {imageId:scene.imageId || assets[0],fit:"contain",w:40,h:40})};
    patch({layers:[...layers,item]});select(id);
  }
  function update(fields) {
    const next={...current,...fields};
    next.x=Math.min(next.x,100-next.w);next.y=Math.min(next.y,100-next.h);
    patch({layers:layers.map(l=>l.id===current.id?next:l)});
  }
  function move(delta) {
    const rows=layers.slice();rows.splice(index,1);rows.splice(index+delta,0,current);patch({layers:rows});
  }
  if (scene.locked && !layers.length) return null;
  return <fieldset className="an-layer-stack an-mix-options" disabled={scene.locked}>
    {dialog}
    {canvas && current && <LayerCanvas {...{zh,scene,file,width,height,captions}} initial={current} close={()=>open(false)} apply={(layers,id)=>{patch({layers});select(id);open(false);}}/>}
    <h4>{t("附加图层","Extra layers")} · {layers.length}/12</h4>
    <div className="an-shot-tools">
      <button type="button" disabled={layers.length>=12} onClick={()=>add("text")}><Plus size={13}/>{t("文字","Text")}</button>
      <button type="button" disabled={layers.length>=12 || !assets.length} title={!assets.length?t("先上传一张配图","Upload an image first"):undefined} onClick={()=>add("image")}><Plus size={13}/>{t("图片","Image")}</button>
    </div>
    <details className="an-stick-picker"><summary>{t("添加 3D 插画","Add 3D illustration")} · {stickers.length}</summary>
      <StickerTray zh={zh} pick={id=>add("sticker",id)} disabled={layers.length>=12}/>
    </details>
    {!!current && <>
      <button type="button" className="rounded-lg border border-divider p-2 text-primary" disabled={current.hidden || current.end<=current.start || current.end>scene.duration} onClick={()=>open(true)}>{t("在画布上移动、缩放和旋转","Move, resize and rotate on canvas")}</button>
      <div className="an-layer-list">{[...layers].reverse().map((obj,i)=><button type="button" data-lane={`layer-${obj.id}`} key={obj.id} aria-pressed={obj===current} onClick={()=>select(obj.id)}>
        {obj.hidden?<EyeOff size={13}/>:<Eye size={13}/>}<strong>{layers.length-i}</strong><span>{layerLabel(obj,zh)}</span><small>{obj.start}–{obj.end}s</small>
      </button>)}</div>
      <div className="an-shot-tools">
        <button type="button" disabled={index===layers.length-1} onClick={()=>move(1)}><ArrowUp size={14}/>{t("上移","Raise")}</button>
        <button type="button" disabled={index===0} onClick={()=>move(-1)}><ArrowDown size={14}/>{t("下移","Lower")}</button>
        <button type="button" onClick={()=>update({hidden:!current.hidden})}>{current.hidden?t("显示","Show"):t("隐藏","Hide")}</button>
        <button type="button" onClick={async()=>{
          if(await ask(t(`从第 ${scene.index} 镜移除该图层？源素材和其他镜头不受影响。`,`Remove the layer in shot ${scene.index} only? The source and other shots are kept.`))) patch({layers:layers.filter(l=>l!==current)});
        }}><Trash2 size={14}/>{t("移除","Remove")}</button>
      </div>
      {current.type==="text"?<>
        <textarea rows={2} maxLength={200} required value={current.text} aria-label={t("附加文字","Text layer")} onChange={e=>update({text:e.target.value})}/>
        <div className="an-shot-tools"><input type="color" aria-label={t("字色","Color")} value={current.color} onChange={e=>update({color:e.target.value})}/>
          <label><input type="checkbox" checked={current.bold} onChange={e=>update({bold:e.target.checked})}/> {t("加粗","Bold")}</label>
          <Choice zh={zh} aria-label={t("文字对齐","Alignment")} value={current.align} onChange={e=>update({align:e.target.value})}><option value="left">{t("左","Left")}</option><option value="center">{t("居中","Center")}</option><option value="right">{t("右","Right")}</option></Choice>
        </div>
        <label>{t("字号","Size")} · {current.size}px<input type="range" min={12} max={152} value={current.size} onChange={e=>update({size:Number(e.target.value)})}/></label>
      </>:current.type==="sticker"?<details className="an-stick-picker">
        <summary>{t("替换插画","Replace illustration")} · {layerLabel(current,zh)}</summary>
        <StickerTray zh={zh} current={current.sticker} pick={sticker=>update({sticker})}/>
      </details>:<>
        <div className="an-images">{assets.map((asset,i)=><button type="button" className="h-14 w-16 shrink-0 rounded-lg border bg-contain bg-center bg-no-repeat" key={asset} aria-pressed={asset===current.imageId} onClick={()=>update({imageId:asset})} aria-label={images.find(s=>s.id===asset)?.name || `${t("配图","Image")} ${i+1}`} style={{backgroundImage:`url(/api/assets/${encodeURIComponent(asset)}?preview=320)`}}/>)}</div>
        <Choice zh={zh} aria-label={t("图片适应","Image fit")} value={current.fit} onChange={e=>update({fit:e.target.value})}><option value="contain">{t("完整显示","Contain")}</option><option value="cover">{t("裁切填满","Cover")}</option></Choice>
      </>}
      <div className="an-mix-grid">
        {[["x","横向","X",0,100-current.w],["y","纵向","Y",0,100-current.h],["rotation","旋转","Rotation",-180,180],["w","宽度","Width",2,100],["h","高度","Height",2,100],["opacity","不透明度","Opacity",0,1]].map(([k,cn,en,min,max])=><label key={k}>{t(cn,en)} {current[k]}<input type="range" min={min} max={max} step={k==="opacity"?.01:1} value={current[k]} onChange={e=>update({[k]:Number(e.target.value)})}/></label>)}
        {[["start","入场","In"],["end","出场","Out"]].map(([k,cn,en])=><label key={k}>{t(cn,en)} (s)<input type="number" step={.01} min={0} max={scene.duration} value={current[k]} onChange={e=>update({[k]:round(Math.min(scene.duration,Math.max(0,Number(e.target.value)))),elapsed:0})}/></label>)}
        <Choice zh={zh} aria-label={t("入场动效","Entrance")} value={current.entrance} onChange={e=>update({entrance:e.target.value,elapsed:0})}><option value="none">{t("无","None")}</option><option value="fade">{t("淡入","Fade")}</option><option value="rise">{t("上浮","Rise")}</option><option value="zoom">{t("放大","Zoom")}</option></Choice>
      </div>
    </>}
  </fieldset>;
}
