// Drafts carry image IDs only. Timing, camera and per-piece layout always come
// from the saved scene, never from replacement UI or a restored draft.
export function panelReferences(row,original) {
  if (!original.panels) return undefined;
  if (row.panels) return row.panels;
  const changed=(original.imageId ?? null)!==(row.imageId ?? null);
  return original.panels.map(p=>({imageId:changed?row.imageId:p.imageId ?? null}));
}
export function imageUses(rows,original) {
  return rows.flatMap((row,index)=>{
    const base=original[index],panels=panelReferences(row,base);
    const uses=(panels || [row]).map(({imageId},i)=>({imageId,...(panels?{panel:i}:{})}));
    for (const layer of row.layers || []) if (layer.type==='image') uses.push({imageId:layer.imageId,layerId:layer.id});
    return uses.filter(u=>u.imageId).map(u=>({...u,index,locked:!!base.locked}));
  });
}
export function replaceImages(rows,original,uses,from,to) {
  if (!from || !to || to===from) return rows;
  let changed=false;
  const result=rows.map((row,index)=>{
    if (original[index].locked) return row;
    const targets=uses.filter(u=>u.index===index && u.imageId===from);
    if (!targets.length) return row;
    const panels=panelReferences(row,original[index]);
    const next={...row};
    if (panels) {
      next.panels=panels.map((p,i)=>p.imageId===from && targets.some(u=>u.panel===i)?{imageId:to}:p);
      next.imageId=next.panels[0].imageId;
    } else if (row.imageId===from && targets.some(u=>u.panel==null && !u.layerId)) next.imageId=to;
    if (row.layers) next.layers=row.layers.map(l=>l.imageId===from && targets.some(u=>u.layerId===l.id)?{...l,imageId:to}:l);
    changed=true;
    return next;
  });
  return changed?result:rows;
}

export function restorePanels(scene,panels,imageId) {
  if (!scene.panels || !panels?.length || panels.length!==scene.panels.length || panels[0].imageId!==(imageId ?? null)) return null;
  if (scene.locked && panels.some((p,i)=>p.imageId!==(scene.panels[i].imageId ?? null))) return null;
  return scene.panels.map((p,i)=>panels[i].imageId===(p.imageId ?? null)?p:{...p,imageId:panels[i].imageId});
}

// Resolve references exclusively inside the selected saved version. Slot
// numbers are one-based in both the composer and the validated API payload.
export function mentionedImage(scene,slot) {
  if (!slot) return scene?.imageId;
  const index=slot.number-1;
  if (!Number.isInteger(index) || index<0) return null;
  if (slot.type==='panel') return scene?.panels?.[index]?.imageId;
  const layer=scene?.layers?.[index];
  return slot.type==='layer' && layer?.type==='image'?layer.imageId:null;
}
export function imageMention(index,slot,zh) {
  const suffix=slot?`.${slot.type==='panel'?(zh?'片段':'panel'):(zh?'图层':'layer')}${slot.number}`:'';
  return `@${zh?'素材':'image'}${index}${suffix}`;
}
export function readMention(text) {
  const match=text.match(/^@(?:素材|image)\s*(\d+)(?:\.(图层|片段|layer|panel)(\d+))?(?![.\d])\s*[:：,，]?\s*/i);
  if (!match) return null;
  const slot=match[2]?{type:/^(片段|panel)$/i.test(match[2])?'panel':'layer',number:Number(match[3])}:null;
  return {tag:match[0],index:Number(match[1]),slot};
}
