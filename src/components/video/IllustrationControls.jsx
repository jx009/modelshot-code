"use client";
import {useEffect,useState} from "react";
import Image from "next/image";
import {Clapperboard,Brush,RefreshCw} from "lucide-react";
import {api} from "@/lib/client-api";
import {artName,illustrationStyles,densities,defaultArt,artEstimate,moves} from "@/lib/video/illustrations";
import "./illustrations.css";

export function PictureType({zh,value,edit,disabled}) {
  return <div className="ia-type" role="group" aria-label={zh?"画面类型":"Visual format"}>
    <button type="button" disabled={disabled} aria-pressed={!value} onClick={()=>edit({illustration:null})}>
      <Clapperboard size={15}/>{zh?"动画视频":"Animation"}</button>
    <button type="button" disabled={disabled} aria-pressed={!!value} onClick={()=>edit({illustration:value || {...defaultArt}})}>
      <Brush size={15}/>{zh?"插画视频":"Illustrated"}</button>
  </div>;
}
export function ArtSettings({zh,value,edit,disabled}) {
  return <fieldset disabled={disabled} className="ia-settings">
    <label>{zh?"插画画风":"Art style"}
      <select value={value.style} onChange={e=>edit({illustration:{...value,style:e.target.value}})}>
        {illustrationStyles.map(item=><option key={item[0]} value={item[0]}>{item[zh?1:2]}</option>)}
      </select>
    </label>
    <label>{zh?"画面密度":"Image frequency"}
      <select value={value.density} onChange={e=>edit({illustration:{...value,density:e.target.value}})}>
        {densities.map(item=><option key={item[0]} value={item[0]}>{item[zh?1:2]} · {zh?"约 "+item[3]+" 秒一幅":"~"+item[3]+"s per image"}</option>)}
      </select>
    </label>
    <small>{zh?"先审稿，再按张确认生图预算。人物和场景参考图也计入预算。":"Review your script and image budget first. Reference art is included."}</small>
  </fieldset>;
}

export function useArtQuote(ratio,enabled) {
  const [result,setResult]=useState(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!enabled) return;
    const controller=new AbortController();
    api("/api/animation/agent?artQuote="+encodeURIComponent(ratio),{signal:controller.signal}).then(offer=>{
      if(!controller.signal.aborted) setResult({offer,ratio,attempt});
    }).catch(()=>{if(!controller.signal.aborted) setResult({error:true,ratio,attempt});});
    return ()=>controller.abort();
  },[ratio,enabled,attempt]);
  return {...(enabled && result?.ratio===ratio && result.attempt===attempt?result:{}),reload:()=>retry(n=>n+1)};
}
function Waiting({quote,zh}) {
  return <span role="status">{quote.error?(zh?"当前没有可用的生图报价。":"Image pricing unavailable."): (zh?"正在核对生图价格…":"Checking image rates…")}</span>;
}
export function ImageBudget({rows,value,quote,zh,referenceRole,allowImage,allowReference,changeDensity}) {
  const {offer}=quote;
  const estimate=offer && artEstimate(rows,value,offer,allowImage && referenceRole);
  const guided=estimate?.references || allowImage && referenceRole;
  return <section className="ia-budget">
    <div><b>{artName(value.style,zh)}</b><button type="button" aria-label={zh?"刷新生图报价":"Refresh image rates"} onClick={quote.reload}><RefreshCw size={14}/></button></div>
    {changeDensity && <label className="ia-frequency">{zh?"画面密度":"Image frequency"}
      <select value={value.density} onChange={e=>changeDensity(e.target.value)}>
        {densities.map(item=><option key={item[0]} value={item[0]}>{item[zh?1:2]} · {zh?"约 "+item[3]+" 秒一幅":"~"+item[3]+"s per image"}</option>)}
      </select>
    </label>}
    {!offer?<Waiting {...{quote,zh}}/>:<>
      {referenceRole && <label><input type="checkbox" checked={allowImage} onChange={e=>allowReference(e.target.checked)}/>
        {zh?"允许将上传的参考图原图提供给生图模型，用于本片制作和重绘":"Share my uploaded reference with the image model for this film and its redraws"}</label>}
      <strong>{zh?`生图最多 ${estimate.max} 积分`:`Image cap · ${estimate.max} credits`}</strong>
      <small>{zh?`最多 ${estimate.count} 张画面${estimate.references?" + "+estimate.references+" 张参考图":""}。文生图 ${offer.generate} 积分/张${guided?"，带参考图 "+offer.edit+" 积分/张":"，仅文字引导"}。`:
        `Up to ${estimate.count} pictures${estimate.references?" + "+estimate.references+" references":""}. ${offer.generate} credits per new image${guided?", "+offer.edit+" with references":", text guidance only"}.`}</small>
      <small>{zh?"复用画面免费。按实际生成张数结算，导演与配音另计。":"Reusing images is free. Direction and voice are billed separately."}</small>
    </>}
  </section>;
}

export function ArtEdit({scene,file,quote,zh,disabled,save,seek,index,choose,current}) {
  const panel=scene.panels[index];
  const [values,change]=useState(panel.illustration);
  const {offer}=quote;
  const {anchors,supplied,bible}=file.illustration;
  const edit=offer?.references && (values.cast && anchors.cast || values.place && anchors.place || supplied && (supplied.role==="style" || values.cast || !bible.cast));
  const price=edit?offer.edit:offer?.generate;
  const update=(key,value)=>change(prev=>({...prev,[key]:value}));
  const payload={shotId:scene.shotId,part:index,move:values.move,amount:values.amount,x:values.x,y:values.y,zh};
  return <fieldset className="ia-settings" disabled={disabled}>
    <legend>{zh?`插画与运镜 · 画面 ${index+1}/${scene.panels.length}`:`Illustration & camera · ${index+1}/${scene.panels.length}`}</legend>
    <div className="ia-strip">
      {scene.panels.map((p,i)=><button type="button" key={i} aria-pressed={i===index} disabled={!p.illustration}
        aria-label={zh?`画面 ${i+1}`:`Picture ${i+1}`} onClick={()=>{
          choose(i);
          const pieces=JSON.parse(file.sources["scenes/"+scene.index+".json"]).pieces;
          seek(pieces.slice(0,i).reduce((sum,c)=>sum+c.length,0));
        }}>{current[i].imageId?<Image unoptimized width={76} height={57} alt="" loading="lazy" src={"/api/assets/"+encodeURIComponent(current[i].imageId)+"?delivery=proxy&preview=320"}/>:i+1}</button>)}
    </div>
    <label>{zh?"镜头运动":"Camera"}<select value={values.move} onChange={e=>update("move",e.target.value)}>
      {moves.map(m=><option value={m[0]} key={m[0]}>{m[zh?1:2]}</option>)}</select></label>
    {values.move!=="still" && <label>{zh?"幅度":"Amount"} · {values.amount}%<input type="range" min="1" max="32" value={values.amount} onChange={e=>update("amount",+e.target.value)}/></label>}
    {["in","out"].includes(values.move) && ["x","y"].map(k=><label key={k}>{zh?"焦点":"Focus"} {k.toUpperCase()} · {values[k]}%<input type="range" min="0" max="100" value={values[k]} onChange={e=>update(k,+e.target.value)}/></label>)}
    <button type="button" className="ia-action" disabled={["move","x","y","amount"].every(field=>panel.illustration[field]===values[field])} onClick={()=>save(payload)}>{zh?"保存运镜 · 免费":"Save camera · Free"}</button>
    <label>{zh?"画面描述":"Picture description"}<textarea rows={4} value={values.picture} maxLength={450} onChange={e=>update("picture",e.target.value)}/></label>
    <button type="button" className="ia-refresh" onClick={quote.reload}>
      <RefreshCw size={14}/>{offer?(zh?"刷新生图报价":"Refresh image rates"):<Waiting {...{quote,zh}}/>}
    </button>
    <button className="ia-action" type="button" disabled={!offer || !values.picture.trim()} onClick={()=>save({...payload,redraw:{price,terms:offer.terms,picture:values.picture.trim()}})}>
      {zh?"只重绘这一幅":"Redraw only this picture"}{offer && (zh?` · ${price} 积分`:` · ${price} credits`)}</button>
    <small>{zh?"重绘只替换选中的这一幅。旁白、字幕和其他画面都会保留。":"Only the selected picture changes. Speech, captions and the other images stay intact."}</small>
  </fieldset>;
}
