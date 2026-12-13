import {sticker} from "./stickers.js";
// Layer order is its z-order. Coordinates are percentages of the output frame;
// times are relative to the owning shot and survive reordering and trimming.
export function layerProblem(layers=[],duration) {
  if (layers.length>12 || new Set(layers.map(l=>l.id)).size!==layers.length) return 'ANIMATION_LAYER_LIMIT';
  for (const l of layers) {
    if (l.type==='sticker' && !sticker(l.sticker)) return 'ANIMATION_INVALID_FILE';
    if (l.x+l.w>100.001 || l.y+l.h>100.001) return 'ANIMATION_IMAGE_BOUNDS';
    if (l.end<=l.start || l.end>duration+.001) return 'ANIMATION_LAYER_RANGE';
    if (l.type==='text' && !l.text.trim()) return 'ANIMATION_INVALID_FILE';
  }
  return null;
}
export function windowLayers(layers=[],start,end) {
  return layers.flatMap(layer=>{
    const from=Math.max(start,layer.start),to=Math.min(end,layer.end);
    if (to-from<.0001) return [];
    return [{...layer,start:Number((from-start).toFixed(6)),end:Number((to-start).toFixed(6)),
      elapsed:Number(((layer.elapsed || 0)+from-layer.start).toFixed(6))}];
  });
}
export function combineLayers(a,b) {
  const used=new Set((a.layers || []).map(l=>l.id));
  return [...(a.layers || []),...(b.layers || []).map((layer,index)=>{
    let id=layer.id,n=0;
    while (used.has(id)) id=`layer-${index}-${++n}`;
    used.add(id);
    return {...layer,id,start:Number((layer.start+a.duration).toFixed(6)),end:Number((layer.end+a.duration).toFixed(6))};
  })];
}
