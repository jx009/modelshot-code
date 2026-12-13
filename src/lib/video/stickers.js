// Local, unmodified Microsoft Fluent Emoji PNGs. See public/video/fluent for
// the pinned source manifest, MIT license and the redistribution notice.
export const stickers=[
  ['camera','相机','Camera',35211],['compass','指南针','Compass',58387],['headphone','耳机','Headphones',27986],
  ['hot_beverage','热饮','Hot drink',44337],['hourglass_done','沙漏','Hourglass',33015],['light_bulb','灯泡','Light bulb',22450],
  ['magnifying_glass_tilted_left','放大镜','Magnifier',35247],['microscope','显微镜','Microscope',27902],
  ['musical_notes','音符','Music notes',29610],['rocket','火箭','Rocket',36274],['satellite','卫星','Satellite',37427],
  ['seedling','幼苗','Seedling',25324],['telescope','望远镜','Telescope',29105],
].map(([id,zh,en,bytes])=>({id,zh,en,bytes,key:`fluent:${id}`,src:`/video/fluent/${id}.png`}));
const index=new Map(stickers.map(row=>[row.id,row]));
export const sticker=id=>index.get(id);
export function usedStickers(scenes) {
  const used=new Set();
  for (const scene of scenes) for (const layer of scene.layers || []) {
    if (layer.type!=='sticker') continue;
    const item=sticker(layer.sticker);
    if (!item) throw new Error('Invalid sticker');
    used.add(item);
  }
  return [...used];
}
export function layerLabel(layer,zh) {
  if (layer.type==='text') return layer.text;
  if (layer.type==='sticker') return sticker(layer.sticker)?.[zh?'zh':'en'];
  return zh?'图片':'Image';
}
