"use client";
import {useState} from "react";
import Modal from "@/components/ui/Modal";

export function DesignFields({value,patch,zh,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  const set=fields=>patch({...value,...fields});
  return <fieldset className="an-design-fields" disabled={disabled}>
    <label><input type="checkbox" checked={!!value?.color} onChange={e=>set({color:e.target.checked?"#d45e37":undefined})}/>{t("锁定品牌色","Lock brand color")}</label>
    {value?.color && <label><input aria-label={t("品牌色","Brand color")} type="color" value={value.color} onChange={e=>set({color:e.target.value})}/>{value.color}</label>}
    <label>{t("固定角色设定","Character continuity")}<textarea value={value?.subject || ""} maxLength={180} rows={2} placeholder={t("轮廓、服装、配色、材质等固定特征…","Silhouette, outfit, colors and materials…")} onChange={e=>set({subject:e.target.value})}/></label>
    <small>{t("新生成的画面会校验色值。角色设定持续交给视觉导演，细节需复核；如需完全一致，请复用同一个图片图层。","New artwork is checked for this color. The visual director receives the same character brief; inspect the result or reuse an image layer for an exact match.")}</small>
  </fieldset>;
}
export default function DesignLock({zh,initial,submit,close,busy}) {
  const [value,patch]=useState(initial || {});
  const t=(cn,en)=>zh?cn:en;
  const title=t("视觉约束","Visual constraints");
  return <Modal label={title} className="ad-confirm" onClose={close}>
    <h2>{title}</h2>
    <DesignFields {...{value,patch,zh}} disabled={busy}/>
    <p>{t("只影响之后交给导演的画面，不重做已保存的镜头、不计费。清空后保存可解除约束。","Applies only to future director calls. No regeneration or charge. Clear and save to unlock.")}</p>
    <footer><button type="button" onClick={close}>{t("取消","Cancel")}</button><button disabled={busy} type="button" onClick={()=>submit(value)}>{t("保存约束","Save constraints")}</button></footer>
  </Modal>;
}
