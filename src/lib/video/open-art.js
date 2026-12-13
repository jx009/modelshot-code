// Shared geometry for the open template adaptations. One local coordinate
// system for a still, the editor and the exported composition, at any ratio.
export const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
export const box=(x,y,w,h,fill,r=0,attrs='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${attrs}/>`;
export const dot=(x,y,r,fill,attrs='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${attrs}/>`;
export const line=(d,stroke,width=2,attrs='')=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>`;
export const shape=(d,fill,attrs='')=>`<path d="${d}" fill="${fill}" ${attrs}/>`;
export const group=(transform,inner)=>`<g transform="${transform}">${inner}</g>`;
export const move=(x,y,inner)=>group(`translate(${x} ${y})`,inner);
export const layer=(name,inner)=>`<g class="${name}">${inner}</g>`;
export const paint=name=>`url(#${name})`;
export const escapeText=s=>s.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function type(x,y,text,size,color,weight=700,attrs='') {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}" ${attrs}>${escapeText(String(text))}</text>`;
}
export function fitted(text,width,max) {
  const units=Array.from(text).reduce((n,c)=>n+(/[MWmw]/.test(c)?1.05:/[a-z0-9 .,:!]/.test(c)?.68:/[A-Z]/.test(c)?.85:1.05),0);
  return Math.min(max,Math.floor(width/Math.max(1,units)));
}
export function gradient(id,colors,axis='vertical',coordinates='') {
  const radial=axis==='radial',tag=radial?'radialGradient':'linearGradient';
  const direction=coordinates || (radial?'':`x2="${axis==='vertical'?0:1}" y2="${axis==='horizontal'?0:1}"`);
  const stops=colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c || colors[i-1]}"${c?'':' stop-opacity="0"'}/>`).join('');
  return `<${tag} id="${id}" ${direction}>${stops}</${tag}>`;
}
export function geometry(width,height) {
  const scale=Math.min(width,height)/900;
  return {w:width/scale,h:height/scale,tall:height>=width,
    wrap:content=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui,sans-serif">${group(`translate(${width/2} ${height/2}) scale(${scale})`,content)}</svg>`};
}
