// A renderer emits only ordinary portable SVG and the editor's native tracks.
// No scripts, external fonts or autonomous animation clocks in a saved scene.
export const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
export const round=n=>Math.round(n*100)/100;
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const measurement=n=>Number.isFinite(n) && Math.abs(n)<=1e12;
export const serif="STSong,SimSun,Songti SC,Noto Serif CJK SC,serif";
export const mono="Consolas,Menlo,monospace";
export const sans="Inter,Arial,PingFang SC,Microsoft YaHei,Noto Sans CJK SC,sans-serif";
export const brush="KaiTi,STKaiti,Kaiti SC,"+serif;
export function clean(v,len=30) {
  return typeof v==="string"?[...v.slice(0,200).replace(/\s+/g," ").trim()].slice(0,len).join(""):"";
}
const escape=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export const widthOf=v=>[...String(v)].reduce((w,c)=>w+(/[MW@%]/.test(c)?1:/[il .,|]/.test(c)?.38:/[\u0020-\u007e]/.test(c)?.68:1.04),0);
export function text(x,y,v,size,fill,width=900,anchor="start",weight=700,font=sans,extra="") {
  if (v==null || v==="") return "";
  const fit=round(Math.min(size,width/Math.max(1,widthOf(v))));
  return `<text x="${round(x)}" y="${round(y)}" font-family="${font}" font-size="${fit}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}" ${extra}>${escape(v)}</text>`;
}
export function headline(x,y,v,size,fill,width,anchor,weight,font,extra="") {
  return text(x,y,v,size,fill,width,anchor,weight,font,`data-style-heading="" ${extra}`);
}
export const path=(d,fill,attr="")=>`<path d="${d}" fill="${fill}" ${attr}/>`;
export const line=(d,color,width=2,opacity=1,attr="")=>path(d,"none",`stroke="${color}" stroke-width="${width}" opacity="${opacity}" ${attr}`);
export const box=(x,y,w,h,color,r=0,attr="")=>`<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${color}" rx="${r}" ${attr}/>`;
export const circle=(x,y,r,fill,attr="")=>`<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}" fill="${fill}" ${attr}/>`;
export const ring=(x,y,r,stroke,w=1,opacity=1)=>circle(x,y,r,"none",`stroke="${stroke}" stroke-width="${w}" opacity="${opacity}"`);
export const oval=(x,y,rx,ry,fill,opacity=1)=>`<ellipse cx="${round(x)}" cy="${round(y)}" rx="${round(rx)}" ry="${round(ry)}" fill="${fill}" opacity="${opacity}"/>`;
export const group=(body,attr)=>`<g ${attr}>${body}</g>`;
export const at=(x,y,body,s=1,r=0)=>group(body,`transform="translate(${round(x)} ${round(y)}) rotate(${r}) scale(${s})"`);
export const fade=(body,opacity)=>group(body,`opacity="${opacity}"`);
export const stroke=(color,w=2)=>`stroke="${color}" stroke-width="${w}"`;
export const glow=(x,y,r)=>circle(x,y,r,"url(#bloom)");
export const pin=(x,y,color)=>at(x,y,oval(3,4,10,6,"#160e08",.35)+circle(0,0,8,color,stroke("#451a14",1.5))+circle(-2,-3,3,"white",'opacity=".58"'));
export function gradient(id,colors,radial=false,angle=0) {
  const tag=radial?"radialGradient":"linearGradient";
  return `<${tag} id="${id}" ${radial?"":`gradientTransform="rotate(${angle} .5 .5)"`}>`+
    colors.map((c,i)=>`<stop offset="${round(i/(colors.length-1))}" stop-color="${c[0]}" stop-opacity="${c[1]??1}"/>`).join("")+`</${tag}>`;
}
export const grid=(id,color,size=30,opacity=.1,dots=false)=>`<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">`+
  (dots?circle(2,2,1.6,color,`opacity="${opacity}"`):line(`M0 ${size}V0H${size}`,color,1.4,opacity))+"</pattern>";
export function paperGrain(w,h,amount=.11) {
  const d=seq(56,i=>`M${i*13%83} ${i*i*19%89}l${i%5+1} 1`);
  return `<defs><pattern id="fiber" width="83" height="89" patternUnits="userSpaceOnUse">${line(d,"#4c2c17",.95,amount)}</pattern></defs>`+box(0,0,w,h,"url(#fiber)");
}
export function stars(w,h,color,count=94) {
  return seq(3,i=>line(seq(Math.ceil(count/3),j=>`M${(389*j+67*i)%w} ${(1237*j*j+617*i+23*j)%h}h.3`),color,1.7+i*.85,.19+i*.18));
}
export function createStage(style,design,options) {
  const {paper:p,ink:k,accent:a}=style.palette || style;
  if (![p,k,a].every(v=>typeof v==="string" && /^#[0-9a-f]{6}$/i.test(v))) return null;
  const {width=1280,height=720,duration=8,clock,top=false,index=1,previous}=options;
  const tall=height>width;
  const w=tall?600:width===height?730:960,h=round(w*height/width);
  const label=clean(design?.heading,32);
  const items=(Array.isArray(design?.items)?design.items:[]).slice(0,6).map(row=>({
    label:clean(row?.label,18),note:clean(row?.note,32),
    motif:["person","place","object","document"].includes(row?.motif)?row.motif:"document",
    ...(measurement(row?.value)?{value:row.value}:{}),
    ...(Number.isFinite(row?.lon) && Math.abs(row.lon)<=180 && Number.isFinite(row?.lat) && Math.abs(row.lat)<=90?
      {lon:row.lon,lat:row.lat}:{}),
    ...(["forward","return"].includes(row?.direction)?{direction:row.direction}:{}),
    ...(Number.isInteger(row?.phrase) && row.phrase>0?{phrase:row.phrase}:{})
  })).filter(row=>row.label);
  if ((!items.length && !label) || !(duration>0 && duration<=3600 && w>0 && h>0)) return null;
  if (!items.length) items.push({label,note:""});
  const focus=clamp(Number.isInteger(design.focus)?design.focus-1:items.length-1,0,items.length-1);
  const heading=label || items[focus].label;
  const kicker=clean(design.kicker,36),unit=clean(design.unit,10);
  const endpoints=Array.isArray(design.endpoints) && design.endpoints.length===2?design.endpoints.map(name=>clean(name,18)):[];
  const {min,max}=design.range || {};
  const range=measurement(min) && measurement(max) && min<max?[min,max]:null;
  const tracks=[];
  const time=t=>Math.round(clamp(t,0,1)*duration*1e6)/1e6;
  const settle=clamp((clock?.settle ?? duration*.94)/duration,.42,.96);
  function cue(i,n=items.length) {
    const beat=options.phrases?.[items[i]?.phrase-1];
    const at=beat?.start ?? (focus===i?clock?.focus?.start:undefined) ?? (clock?.beats?.length===n-1?clock.beats[i-1]:undefined);
    return clamp(at==null?.07+i*(settle-.24)/Math.max(1,n-1):at/duration,.025,.82);
  }
  function tween(id,t,u,from,to,ease="inOut") {
    const start=time(t),end=time(u);
    if (end>start) tracks.push({target:"#"+id,start,duration:Math.round((end-start)*1e6)/1e6,from,to,ease});
  }
  const layer=(id,body,x=0,y=0)=>group(body,`id="${id}" style="transform-origin:${round(x)}px ${round(y)}px"`);
  function move(id,body,t,u,from,to,x=0,y=0,ease) {
    tween(id,t,u,from,to,ease);
    return layer(id,body,x,y);
  }
  const enter=(id,body,t,y=18,len=.16)=>move(id,body,t,t+len,{y,opacity:0},{y:0,opacity:1},0,0,"out");
  function draw(id,d,color,weight,t,u,attr="") {
    tween(id,t,u,{strokeDashoffset:1},{strokeDashoffset:0},"linear");
    return line(d,color,weight,1,`id="${id}" pathLength="1" stroke-dasharray="1" ${attr}`);
  }
  const frame=[w,h,p,k,a,!!top,style.renderer?.version || 1].join(":");
  const prior=previous?.style===style.id && previous?.frame===frame?previous:null;
  const carry=i=>prior && prior.labels?.[i]===items[i]?.label;
  const caption=(x=46,y=78,max=w-95,color=k,size=45,font=sans)=>
    headline(x,y-size-8,kicker,17,color,max,"start",600,sans,'opacity=".79"')+
    headline(x,y,heading,size,color,max,"start",850,font);
  const defs=gradient("bloom",[[a,.85],[a,.22],[a,0]],true)+
    gradient("shade",[["#0c0a18",0],["#0c0a18",.03],["#0c0a18",.45]],true)+
    gradient("wash",[[a,.18],[a,.05],[a,0]],true)+
    grid("grid",k)+grid("dots",k,13,.19,true);
  const mode=typeof design.action==="string"?clean(design.action,20):"reveal";
  function finish(body,extra={}) {
    // The director guide and top captions are composited outside the stage.
    // Scale about the bottom center and keep a full-bleed paper underneath.
    const layer=top?at(w*.082,h*.164,body,.836):body;
    const html=`<svg xmlns="http://www.w3.org/2000/svg" data-backdrop="local" width="100%" height="100%" viewBox="0 0 ${w} ${h}" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}</defs>${box(0,0,w,h,p)}${layer}</svg>`;
    // Record labels actually printed inside the stage. Copy only used for
    // the heading or kicker cannot turn identical motion into a new scene.
    const details=[...body.matchAll(/<text\b([^>]*)>([^<]+)<\/text>/g)]
      .filter(match=>!match[1].includes('data-style-heading=""')).map(match=>match[2]);
    return {html,css:"",tracks,sceneAnchor:{style:style.id,frame,labels:items.map(r=>r.label),details,...extra}};
  }
  return {id:style.id,w,h,p,k,a,tall,items,focus,heading,kicker,unit,mode,index,prior,carry,endpoints,range,
    cue,layer,tween,move,enter,draw,caption,finish,settle};
}

// Keep dependent actions in order even when several share a spoken cue.
export function orderedActions(s,indices) {
  const length=Math.min(.23,.8/Math.max(1,indices.length));
  let earliest=.035;
  return new Map(indices.map((index,i)=>{
    const start=clamp(s.cue(index),earliest,.94-(indices.length-i)*length);
    const end=start+length;
    earliest=end;
    return [index,[start,end]];
  }));
}
