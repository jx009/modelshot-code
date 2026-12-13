"use client";

import {Choice} from "./DirectorControls";

export function TextLayers({scene,edits,patch,zh}) {
  const t=(cn,en)=>zh?cn:en;
  if (!scene.labels?.length) return null;
  return <fieldset className="an-shot-fields" disabled={scene.locked}>
    <h4>{t("画面文字 · 不改字幕和人声","On-screen text · keeps captions and audio")}</h4>
    {scene.labels.map((original,slot)=>{
      const edit=edits.find(e=>e.slot===slot);
      function change(text) {
        const labels=edits.filter(e=>e.slot!==slot);
        if (text!==original) labels.push({slot,original,text});
        patch({labels});
      }
      return <label key={slot}>{t("文字","Label")} {slot+1}
        {edit && <button type="button" className="ml-2 text-primary" onClick={()=>change(original)}>{t("还原","Reset")}</button>}
        <input data-lane={`label-${slot}`} value={edit?.text ?? original} onChange={e=>change(e.target.value)} maxLength={400} required/>
      </label>;
    })}
  </fieldset>;
}
export const defaultBox={x:57,y:10,w:38,h:70,fit:"contain",layer:"overlay"};
export function ImageLayout({scene,value,patch,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const box=value || defaultBox;
  function update(change) {
    const next={...box,...change};
    next.x=Math.min(next.x,100-next.w);next.y=Math.min(next.y,100-next.h);
    patch({imageLayout:next});
  }
  return <fieldset className="an-mix-options" disabled={scene.locked}>
    <h4>{t("配图位置","Image placement")}</h4>
    <div className="an-shot-tools">
      <Choice zh={zh} data-lane="image" aria-label={t("目标图层","Target layer")} value={box.layer} onChange={e=>update({layer:e.target.value})}>
        <option value="overlay">{t("叠加配图","Overlay")}</option>
        {scene.slots?.includes("art") && <option value="background">{t("替换背景","Replace background")}</option>}
        {scene.slots?.includes("icon") && <option value="icon">{t("替换主体图标","Replace icon")}</option>}
      </Choice>
      <Choice zh={zh} aria-label={t("适应方式","Fit")} value={box.fit} onChange={e=>update({fit:e.target.value})}>
        <option value="contain">{t("完整显示","Contain")}</option><option value="cover">{t("填满裁切","Cover")}</option>
      </Choice>
    </div>
    {box.layer==="overlay" && <div className="an-mix-grid">
      {[["x","横向","Left",100-box.w],["y","纵向","Top",100-box.h],["w","宽度","Width",100],["h","高度","Height",100]].map(([id,cn,en,max])=>
        <label key={id}>{t(cn,en)} {box[id]}%<input type="range" min={["x","y"].includes(id)?0:5} max={max} value={box[id]} onChange={e=>update({[id]:Number(e.target.value)})}/></label>)}
    </div>}
    <p>{t("选择或上传一张图片后，在下方预览更改。","Choose an image and preview the changes below.")}</p>
  </fieldset>;
}
