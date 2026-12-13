"use client";

import {ImagePlus} from "lucide-react";
import {useState} from "react";
import {createPortal} from "react-dom";
import Modal from "@/components/ui/Modal";
import {imageMention} from "@/lib/video/image-references";

export function mentionRows(scenes,zh) {
  return scenes.flatMap(scene=>{
    if (!scene.ready) return [];
    const uses=scene.panels?.length?scene.panels.map((p,i)=>({image:p.imageId,slot:{type:'panel',number:i+1}})):[{image:scene.imageId}];
    scene.layers?.forEach((l,i)=>{if (l.type==='image') uses.push({image:l.imageId,slot:{type:'layer',number:i+1}});});
    return uses.filter(u=>u.image).map(u=>({...u,tag:imageMention(scene.index,u.slot,zh),title:scene.title}));
  });
}

export default function ImageMention({rows,zh,insert,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  const [open,show]=useState(false),[query,search]=useState('');
  const matches=rows.filter(row=>`${row.tag} ${row.title}`.toLowerCase().includes(query.trim().toLowerCase()));
  const title=t('引用已保存的图片','Reference a saved image');
  return <>
    <button type="button" data-dismiss className="vs-mention" aria-label={title} title={title} disabled={disabled} onClick={()=>{search('');show(true);}}><ImagePlus size={16}/>{title}</button>
    {open && createPortal(<Modal className="an-style-dialog an-mention" label={title} onClose={()=>show(false)}>
      <header><h2>{title}</h2><button type="button" onClick={()=>show(false)}>{t('返回','Back')}</button></header>
      <p>{t('选择原图后补充修改要求。只替换已选镜头的主配图并重绘该镜，其他引用不变。只换图片可用素材库，免费。','Pick a source and describe your edit. Only the selected shot gets new artwork. For a free image swap, use Assets.')}</p>
      <input type="search" value={query} onChange={e=>search(e.target.value)} placeholder={t('搜索镜头标题或图层','Search shot titles or layers')} aria-label={t('搜索图片','Find image')}/>
      <div className="an-mention-list">{matches.map(row=><button type="button" key={row.tag} disabled={disabled} onClick={()=>{show(false);insert(row);}}>
        <span style={{backgroundImage:`url(/api/assets/${encodeURIComponent(row.image)}?preview=320)`}}/>
        <strong>{row.tag}</strong>{row.title}
      </button>)}</div>
      {!matches.length && <p>{t('没有匹配图片','No matching images')}</p>}
    </Modal>,document.body)}
  </>;
}
