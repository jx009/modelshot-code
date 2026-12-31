import {MAX_FILM_SECONDS} from "../../video/film-capacity.mjs";
import {sticker} from "../../video/stickers.js";
import {playbackTracks,offlineGain} from "../../video/audio-plan.js";
import {playbackPieces} from "../../video/film-splice.js";
import { cameraLayout } from "../../video/reframe.js";
import { shotCaptions } from "../../video/animation-director.js";
import { filmWatermark, filmWatermarkStyle } from "../../video/film-watermark.js";
import { clearLeftovers, tourScene } from "../../video/tour-scene.js";
import { replayScene } from "../../video/replay-scene.js";
/**
 * 动画工程的起始文件与预览文档。
 *
 * 预览文档在服务端生成：把作品内容和一段运行时脚本拼在一起，放进不带 allow-same-origin 的
 * 沙箱 iframe，由父页面通过 postMessage 控制播放、暂停与跳转。
 */

const CANVAS = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [1080, 1080], "4:3": [1280, 960] };

export { ANIMATION_MEDIA_BYTES } from "../../video/film-capacity.mjs";
export const ANIMATION_RATIOS = Object.keys(CANVAS);
export const ANIMATION_MAIN_FILE = { html: "index.html", svg: "animation.svg" };
export const GSAP_URL = "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js";

export function canvasSize(ratio) {
  return CANVAS[ratio] || CANVAS["16:9"];
}

export function starterFile(kind, ratio, duration) {
  const [width, height] = canvasSize(ratio);
  if (kind === "svg") return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#ffffff"/>
</svg>
`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>HTML 视频</title>
<script src="${GSAP_URL}"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; background: #fff; }
  #stage { position: relative; width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="stage"></div>
<script>
  // 所有动画都挂在这条暂停的主时间轴上，总时长 ${duration} 秒，由播放器控制时间。
  window.mainTimeline = gsap.timeline({ paused: true });
</script>
</body>
</html>
`;
}

// HTML 视频运行时：约定作品把 GSAP 主时间轴挂在 window.mainTimeline 上。
const HTML_RUNTIME = `(function () {
  var timeline = null, running = false, lastTime = -1, lastPlaying = false;
  // The UI playhead only needs 10 Hz. Short Foley cues and loop points use
  // the same timeline at paint cadence, only while an audio host is attached.
  var audioEnabled=false,audioFrame=0;
  function audioTick() {
    audioFrame=0;
    if (!audioEnabled || !running || !timeline || document.hidden) return;
    if (timeline.isActive()) post({type:"audio-clock",time:timeline.time()});
    else if (timeline.time()>=timeline.duration()) {report();return;}
    audioFrame=requestAnimationFrame(audioTick);
  }
  function report(request) {
    if (!timeline) return;
    const time = timeline.time(), playing = timeline.isActive();
    const ended = running && !playing && time >= timeline.duration();
    if (ended) running = false;
    if (!request && time === lastTime && playing === lastPlaying && !ended) return;
    lastTime = time; lastPlaying = playing;
    post({ type: "time", time, playing, ended, request });
  }
  function post(message) { message.source = "animation-preview"; parent.postMessage(message, "*"); }
  function ready() {
    var candidate = window.mainTimeline;
    const initial = timeline !== candidate;
    timeline = candidate && typeof candidate.pause === "function" && typeof candidate.duration === "function" ? candidate : null;
    if (initial && timeline && !timeline.isActive()) timeline.pause(0);
    post({ type: "ready", controllable: Boolean(timeline && timeline.duration() > 0), duration: timeline ? timeline.duration() : 0, overlap: timeline && timeline.overlap || [], overflow: timeline && timeline.overflow || [] });
  }
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (event.source !== parent) return;
    if (data.type === "audio-clock") {
      audioEnabled=data.enabled===true;
      if (audioEnabled && running && !audioFrame) audioFrame=requestAnimationFrame(audioTick);
      return;
    }
    if (data.type === "probe" && document.readyState === "complete") { ready(); return; }
    if (!timeline) return;
    if (data.type==="pick" && typeof timeline.pick==="function" && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      running=false; timeline.pause(); report();
      post({type:"picked",...timeline.pick(data.x,data.y)});return;
    }
    if (data.type === "pause" || data.type === "seek") running = false;
    if (data.type === "play") { running = true; if (typeof data.time === "number") timeline.play(data.time); else timeline.play();
      if (audioEnabled && !audioFrame) audioFrame=requestAnimationFrame(audioTick);
    }
    else if (data.type === "speed" && [0.5,1,1.5,2].includes(data.value) && timeline.timeScale) timeline.timeScale(data.value);
    else if (data.type === "pause") timeline.pause();
    else if (data.type === "seek" && typeof data.time === "number") timeline.pause(data.time);
    report(Number.isSafeInteger(data.request) ? data.request : undefined);
  });
  setInterval(report, 100);
  if (document.readyState === "complete") ready(); else window.addEventListener("load", ready);
})();`;

// SVG 运行时：用 SMIL 的时间接口控制 <animate> 等原生动画元素。
const SVG_RUNTIME = `(function () {
  const svg = document.querySelector("svg");
  if (!svg || typeof svg.pauseAnimations !== "function") return;
  svg.pauseAnimations(); svg.setCurrentTime(0);
  let time=0, origin=0, playing=false, raf=0, speed=1;
  function seek(t){time=Math.min(total,Math.max(0,t));svg.setCurrentTime(time)}
  function tick(){
    seek((performance.now()-origin)*speed/1000);
    if(time<total)raf=requestAnimationFrame(tick);else playing=false;
  }
  window.mainTimeline={
    pick(x,y){
      const shapes=[...svg.querySelectorAll('g,path,circle,ellipse,rect,line,polyline,polygon,text,use')]
        .filter(n=>!n.closest('defs,clipPath,mask,pattern,symbol,marker'));
      const hit=document.elementFromPoint(x,y)?.closest('path,circle,ellipse,rect,line,polyline,polygon,text,use,g');
      return {lane:'vector',shape:shapes.indexOf(hit),group:shapes.indexOf(hit?.closest('g'))};
    },
    duration:()=>total,time:()=>time,isActive:()=>playing,
    pause(t){playing=false;cancelAnimationFrame(raf);if(Number.isFinite(t))seek(t)},
    play(t){this.pause(t);origin=performance.now()-time*1000/speed;playing=true;tick()},
    timeScale(v){speed=v;if(playing)this.play(time)}
  };
})();`;

// 分镜只使用统一的采样时钟。旧版自由 HTML 仍可使用内嵌 GSAP。
const SCENE_RUNTIME = `
const imageLoads = [];
const plateNodes=new Map(), perFrame=new Map(), loadedPlates=new Map(), requests=new Map();
let wantedPlates=new Set(), visiblePlates=[], currentPlate=-1, blending=false, pictureState="";
const inView=entry=>entry.index===currentPlate || (blending && entry.index===currentPlate-1);
function attachPicture(node,src,index) {
  if(!src?.startsWith("plate:")) {
    node.src=src;
    imageLoads.push(node.decode());
    return;
  }
  const slot=Number(src.slice(6));
  if(!plateNodes.has(slot)) plateNodes.set(slot,[]);
  if(!perFrame.has(index)) perFrame.set(index,new Set());
  plateNodes.get(slot).push({node,index});
  perFrame.get(index).add(slot);
}
function pictureStatus(force=false) {
  let state="ready";
  for(const slot of visiblePlates) {
    if(requests.get(slot)?.failed) {state="failed";break;}
    if(!loadedPlates.has(slot) || plateNodes.get(slot).some(e=>inView(e) && !e.decoded)) state="loading";
  }
  if(force || state!==pictureState) parent.postMessage({source:"animation-preview",type:"pictures",state,time},"*");
  pictureState=state;
}
function pictureFailed(slot) {
  if(!wantedPlates.has(slot)) return;
  loadedPlates.delete(slot);
  const req=requests.get(slot);
  if(req) {req.when=Date.now()-3500;req.failed=req.attempts>=3;}
  pictureStatus();
}
function mountPlate(slot,src) {
  if(!wantedPlates.has(slot)) return;
  if(typeof src!=="string" || !src.startsWith("data:image/webp;base64,")) return pictureFailed(slot);
  loadedPlates.set(slot,src);
  for(const entry of plateNodes.get(slot)) {
    const {node,index}=entry;
    if(index<currentPlate-1 || index>currentPlate+2 || node.hasAttribute('src')) continue;
    node.src=src;
    const stamp=entry.stamp={};
    node.decode().then(()=>{
      if(entry.stamp!==stamp) return;
      entry.decoded=true;
      pictureStatus();
    },()=>{
      if(entry.stamp!==stamp) return;
      node.removeAttribute('src');
      pictureFailed(slot);
    });
  }
}
function requestPlate(slot) {
  const last=requests.get(slot);
  if(last?.failed || loadedPlates.has(slot)) return;
  if(last?.attempts>=3) {last.failed=true;pictureStatus();return;}
  requests.set(slot,{when:Date.now(),attempts:(last?.attempts || 0)+1});
  parent.postMessage({type:"need-picture",slot},"*");
}
function loadPictures(index,force=false) {
  if(!plateNodes.size || index<0) return;
  const shot=data[index];
  const blend=index>0 && (shot.transition==="fade" || shot.transition==="slide") && time<shot.start+Math.min(.4,shot.duration/3);
  if(!force && currentPlate===index && blending===blend) return;
  currentPlate=index;
  blending=blend;
  const next=new Set();
  visiblePlates=[];
  for(const j of [index,index-1,index+1,index+2]) {
    for(const slot of perFrame.get(j) || []) {
      next.add(slot);
      if((j===index || (j===index-1 && blending)) && !visiblePlates.includes(slot)) visiblePlates.push(slot);
    }
  }
  for(const slot of wantedPlates) {
    if(!next.has(slot)) {loadedPlates.delete(slot);requests.delete(slot);}
    for(const e of plateNodes.get(slot)) if(!next.has(slot) || e.index<index-1 || e.index>index+2) {
      e.stamp=null;e.decoded=false;e.node.removeAttribute('src');
    }
  }
  wantedPlates=next;
  for(const slot of next) {
    if(loadedPlates.has(slot)) mountPlate(slot,loadedPlates.get(slot));
    else if(!requests.has(slot)) requestPlate(slot);
  }
  pictureStatus(force);
}
addEventListener('message',event=>{
  if(event.source!==parent || !plateNodes.size) return;
  if(event.data?.type==='picture-probe') {
    for(const slot of wantedPlates) if(!loadedPlates.has(slot)) requests.delete(slot);
    loadPictures(currentPlate,true);
  }
  if(event.data?.type==='film-picture') mountPlate(event.data.slot,event.data.src);
});
// The guide lives outside the dissolving scene hosts and uses absolute
// speech cues, so a seek has the same result as uninterrupted playback.
function makeGuide(guide) {
  const {points,ink,accent,paper,offset}=guide;
  const bar=document.createElement('div');
  bar.style.cssText='position:absolute;left:0;right:0;top:0;height:12%;pointer-events:none;z-index:300';
  bar.style.background='linear-gradient('+paper+' 0%,'+paper+'ed 64%,'+paper+'00 100%)';
  const line=document.createElement('div');
  line.style.cssText='position:absolute;left:7%;right:7%;height:2px;top:65%';
  line.style.backgroundColor=ink+'48';
  const fill=document.createElement('div');
  fill.style.cssText='height:100%;transform-origin:0 50%';
  fill.style.backgroundColor=accent;
  line.append(fill);
  bar.append(line);
  const maxWidth=innerWidth*Math.min(.13,.85/points.length);
  const size=Math.min(innerHeight*.036,innerWidth*.036, ...points.map(p=>maxWidth/Math.max(1,Array.from(p.label).reduce((s,c)=>s+(c.charCodeAt(0)>255?1:.61),0))));
  const labels=points.map(({label},i)=>{
    const node=document.createElement('div');
    node.style.cssText='position:absolute;transform:translateX(-50%);white-space:nowrap;top:22%;font-weight:650';
    node.style.left=7+86*i/(points.length-1)+'%';
    node.style.fontSize=size+'px';
    node.textContent=label;
    const dot=document.createElement('i');
    dot.style.cssText='position:absolute;border-radius:50%;width:9px;height:9px;top:65%;transform:translate(-50%,-40%)';
    dot.style.left=node.style.left;
    bar.append(node,dot);
    return {node,dot};
  });
  document.body.append(bar);
  return t=>{
    const now=t+offset;
    let active=points.length-1;
    while (active>=0 && now<points[active].time) active--;
    const from=points[active]?.time || 0,to=points[active+1]?.time;
    const u=active<0 || !to?0:Math.min(1,(now-from)/Math.max(.001,to-from));
    fill.style.transform='scaleX('+Math.max(0,(active+u)/(points.length-1))+')';
    labels.forEach(({node,dot},i)=>{
      node.style.color=dot.style.backgroundColor=i<=active?accent:ink;
      node.style.opacity=dot.style.opacity=i===active?'1':i<active?'.86':'.54';
      dot.style.boxShadow=i===active?'0 0 0 5px '+accent+'38':'none';
    });
  };
}
const updateGuide=data[0]?.guide?makeGuide(data[0].guide):null;
// Cache per frame only. A move can change any ancestor's opacity.
function textVisibility(stage) {
  const visibility=new Map([[stage,true]]);
  return function visible(node) {
    if (!node || visibility.has(node)) return visibility.get(node);
    const css=getComputedStyle(node);
    const shown=css.display!=='none' && css.visibility==='visible' && Number(css.opacity)>0 && visible(node.parentElement);
    visibility.set(node,shown);
    return shown;
  };
}
const shots = data.map(({html,css,tracks,start,duration,imageId,imageLayout,layers,overlays,chunks,layout,captionStyle,transition,vector,localPaper},frameIndex) => {
  const host = document.createElement('section');
  document.body.append(host);
  // Composite each scene as one opaque frame. Captions stay on the film clock,
  // outside the moving artwork and independent of its opacity and z-indexes.
  host.style.isolation='isolate';
  const artwork = document.createElement('div');
  artwork.style.cssText='position:absolute;inset:0;isolation:isolate;overflow:hidden;background:var(--film-paper,white)';
  if (localPaper) artwork.style.setProperty('--film-paper',localPaper);
  host.append(artwork);
  const root = artwork.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = '*{box-sizing:border-box}'+css;
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  if (layout?.css) style.textContent+=layout.css;
  else if (layout) {
    artwork.style.background='#101116';
    stage.style.backgroundColor='var(--film-paper,transparent)';
    stage.style.width=layout.w+'px';stage.style.height=layout.h+'px';
    stage.style.transformOrigin='top left';
    stage.style.transform='translate('+layout.left+'px,'+layout.top+'px) scale('+layout.scale+')';
  }
  stage.innerHTML = html;
  root.append(style, stage);
  const texts=[];
  const textNodes=document.createTreeWalker(stage,NodeFilter.SHOW_TEXT);
  while (textNodes.nextNode() && texts.length<96) {
    const node=textNodes.currentNode, value=node.data.trim();
    if (value && value.length<=400 && !node.parentElement.closest('title,defs,desc,style,script')) texts.push(node);
  }
  let animatedVector=null;
  if (vector) {
    const node=stage.querySelector('.vector');
    const xml=new DOMParser().parseFromString(vector,'image/svg+xml');
    animatedVector=document.importNode(xml.documentElement,true);
    (node || stage).append(animatedVector);
    animatedVector.pauseAnimations();
  }
  for (const [slot, key] of Object.entries(layers || {})) {
    const replacement=imageId && ((imageLayout?.layer==='background' && slot==='art') || (imageLayout?.layer==='icon' && slot==='icon'));
    // A rebuilt screenshot page shows the same picture through several windows.
    for (const box of stage.querySelectorAll('[data-film="'+slot+'"]')) {
      const layer = new Image();
      attachPicture(layer,pictures[replacement ? imageId : key],frameIndex);
      if (replacement) layer.style.objectFit=imageLayout.fit;
      box.append(layer);
    }
  }
  let overlay=null;
  if (imageId && pictures[imageId] && (!imageLayout || imageLayout.layer==='overlay' || !stage.querySelector(imageLayout.layer==='background'?'[data-film="art"]':'[data-film="icon"]'))) {
    const image = new Image();
    const src=pictures[imageId];
    const plate=stage.querySelector(".film-plate");
    attachPicture(image,src,frameIndex);
    image.style.cssText = 'position:absolute;right:5%;top:10%;width:38%;height:70%;object-fit:contain;z-index:100';
    overlay=image;
    if (imageLayout) Object.assign(image.style,{right:'auto',left:imageLayout.x+'%',top:imageLayout.y+'%',width:imageLayout.w+'%',height:imageLayout.h+'%',objectFit:imageLayout.fit});
    (plate || root).append(image);
  }
  const objects=(overlays || []).map((item,i)=>{
    const node=document.createElement(item.type==='text'?'div':'img');
    Object.assign(node.style,{position:'absolute',left:item.x+'%',top:item.y+'%',width:item.w+'%',height:item.h+'%',
      overflow:'hidden',zIndex:String(110+i),transformOrigin:'center',pointerEvents:'none'});
    if (item.type==='text') {
      node.textContent=item.text;
      Object.assign(node.style,{fontSize:item.size+'px',fontFamily:'system-ui',lineHeight:'1.2',fontWeight:item.bold?'700':'400',
        textAlign:item.align,color:item.color,overflowWrap:'anywhere',whiteSpace:'pre-wrap',textShadow:'0 2px 8px #0004'});
    } else {
      node.style.objectFit=item.fit;
      if (item.picture) attachPicture(node,pictures[item.picture],frameIndex);
    }
    root.append(node);
    return {node,item};
  });
  const caption = document.createElement('div');
  let currentStyle;
  function styleCaption(cue) {
    const value=cue?.style || captionStyle || null;
    if (value===currentStyle) return;
    currentStyle=value;
    caption.style.cssText = 'position:absolute;box-sizing:border-box;left:6%;width:88%;text-align:center;font:600 32px/1.4 system-ui;color:white;overflow-wrap:anywhere;padding:8px;z-index:200;text-shadow:0 1px 4px black,0 0 3px black;white-space:pre-line;' +
      (captions==='top'?'top:6%':'bottom:6%') + (captions==='panel'?';background:#000a;border-radius:12px':'');
    if (value) {
      caption.style.fontFamily=value.font;
      caption.style.fontSize=value.size+'px';
      caption.style.color=value.color;
      caption.style.backgroundColor=value.background;
      caption.style.webkitTextStroke=value.stroke+'px black';
      caption.style.paintOrder='stroke fill';
      caption.style.top='auto'; caption.style.bottom=value.bottom+'%';
    }
  }
  if (chunks.length) {styleCaption(null);host.append(caption);}
  // Resolve both single and overlapping tracks from the same absolute source clock.
  // In particular, never ask a tween engine to decompose an SVG transform while
  // its section (or an ancestor of the iframe) is display:none. Author transforms
  // remain on the element; motion channels are independent CSS transforms.
  const grouped = new Map();
  const defaults = {x:0,y:0,scale:1,rotate:0,opacity:1,strokeDashoffset:0};
  for (const track of tracks) stage.querySelectorAll(track.target).forEach((node,index) => {
    if (!grouped.has(node)) grouped.set(node, Object.create(null));
    const channels=grouped.get(node);
    const start=track.start+index*(track.stagger || 0);
    for (const key of new Set([...Object.keys(track.from),...Object.keys(track.to)])) {
      (channels[key] ||= []).push({start,d:track.duration,a:track.from[key] ?? defaults[key],b:track.to[key] ?? defaults[key],ease:track.ease});
    }
  });
  const animations=Array.from(grouped, ([node,channels])=>{
    const entries=Object.entries(channels);
    for (const [,segments] of entries) segments.sort((a,b)=>a.start-b.start);
    const values=Object.create(null);
    return function sample(time) {
      let changed=false;
      for (const [key,segments] of entries) {
        let seg=segments[0];
        for (const next of segments) { if (next.start>time) break; seg=next; }
        const u=Math.min(1,Math.max(0,(time-seg.start)/seg.d));
        const p=seg.ease==='linear'?u:seg.ease==='in'?u**3:seg.ease==='inOut'?(u<.5?4*u**3:1-4*(1-u)**3):1-(1-u)**3;
        const value=seg.a+(seg.b-seg.a)*p;
        if (values[key]!==value) {changed=true;values[key]=value;}
      }
      if (!changed) return;
      const {x=0,y=0,scale,rotate,opacity,strokeDashoffset}=values;
      if (channels.x || channels.y) node.style.translate=x+'px '+y+'px';
      if (channels.rotate) node.style.rotate=rotate+'deg';
      if (channels.scale) node.style.scale=String(scale);
      if (channels.opacity) node.style.opacity=String(opacity);
      if (channels.strokeDashoffset) node.style.strokeDashoffset=String(strokeDashoffset);
    };
  });
  function pick(inside) {
    for (let i=objects.length-1;i>=0;i--) {
      const {node,item}=objects[i];
      if (!node.hidden && inside(node.getBoundingClientRect())) return {lane:'layer',layerId:item.id};
    }
    if (overlay && inside(overlay.getBoundingClientRect())) return {lane:'image',layer:'overlay'};
    const visible=textVisibility(stage);
    for (const [slot,node] of texts.entries()) {
      if (!visible(node.parentElement)) continue;
      const range=document.createRange();range.selectNodeContents(node);
      if ([...range.getClientRects()].some(inside)) return {lane:'label',slot};
    }
    for (const [slot,layer] of [['icon','icon'],['art','background']]) {
      const node=stage.querySelector('[data-film="'+slot+'"]');
      if (node && inside(node.getBoundingClientRect())) return {lane:'image',layer};
    }
    return {lane:'shot'};
  }
  return {host,artwork,stage,animations,start,duration,caption,chunks,transition,animatedVector,objects,styleCaption,pick,labelCount:texts.length};
});
let time = 0, origin = 0, playing = false, raf = 0, speed = 1;
// Long illustrated films can contain hundreds of cuts. Touch just the
// current frame and its outgoing transition on the playback clock.
let displayed=-1;
if(plateNodes.size) for(const shot of shots) shot.host.style.display='none';
function visitFrames(sample) {
  if(!plateNodes.size) return shots.forEach(sample);
  let index=displayed;
  if(index<0 || time<shots[index].start || (shots[index+1] && time>=shots[index+1].start)) {
    let low=0,high=shots.length;
    while(low+1<high) {
      const mid=(low+high)>>1;
      if(shots[mid].start<=time) low=mid;else high=mid;
    }
    index=low;
    if(displayed>=0) shots[displayed].host.style.display='none';
    if(displayed>0) shots[displayed-1].host.style.display='none';
    displayed=index;
  }
  if(index) sample(shots[index-1],index-1);
  sample(shots[index],index);
}
function draw(t) {
  time = Math.max(0, Math.min(total,t));
  if (updateGuide) updateGuide(time);
  visitFrames(({host,artwork,animations,start,duration,caption,chunks,transition,animatedVector,objects}, i) => {
    const next = shots[i+1];
    const active = time >= start && (!next || time < next.start);
    const blend = next && (next.transition === 'fade' || next.transition === 'slide') && time >= next.start && time < next.start+Math.min(.4,next.duration/3);
    host.style.display = active || blend ? 'block' : 'none';
    if (!active && !blend) return;
    if(active) loadPictures(i);
    // Layers have an exclusive end. Hold the last visible pose of the outgoing
    // frame instead of dropping its overlays at the very start of a dissolve.
    const elapsed = blend ? Math.max(0,duration-.00001) : Math.min(duration,time-start);
    const u = i === 0 ? 1 : Math.min(1,elapsed/Math.min(.4,duration/3));
    const progress = u*u*(3-2*u);
    if (transition==='fade') artwork.style.opacity = progress;
    if (transition==='slide') artwork.style.transform = 'translateX('+((1-progress)*100)+'%)';
    if (chunks.length) {
      const cue=active && chunks.find(c=>elapsed>=c.start && elapsed<c.end);
      shots[i].styleCaption(cue);
      caption.hidden=!cue;
      if (caption.textContent!==(cue?.text || '')) caption.textContent=cue?.text || '';
    }
    for (const {item,node} of objects) {
      node.hidden=elapsed<item.start || elapsed>=item.end;
      if (node.hidden) continue;
      const u=Math.min(1,((item.elapsed||0)+elapsed-item.start)/.35);
      const ease=1-(1-u)**3;
      node.style.opacity=String(item.opacity*(item.entrance==='none'?1:ease));
      node.style.transform='rotate('+item.rotation+'deg) translateY('+(item.entrance==='rise'?(1-ease)*32:0)+'px) scale('+(item.entrance==='zoom'?.75+.25*ease:1)+')';
    }
    const sourceTime=(data[i].from || 0)+elapsed*(data[i].rate || 1);
    if (animatedVector) animatedVector.setCurrentTime(sourceTime);
    for (const sample of animations) sample(sourceTime);
  });
}
function tick() {
  draw((performance.now()-origin)*speed/1000);
  if (time < total) raf = requestAnimationFrame(tick); else playing = false;
}
// Check visible text at a representative frame of each scene, before playback.
const overflow = [],overlap=[];
shots.forEach(({stage,start,duration,caption,chunks}, i) => {
  if (!data[i].ready || perFrame.has(i)) return;
  const shotIndex=data[i].index || i+1;
  // Measure the settled composition, not just the entrance. A second sample
  // catches a late pan carrying a partially visible label across an edge.
  draw(start + duration * 0.65);
  const captionBoxes=[];
  if (chunks.length) {
    caption.hidden=false;
    const largest=new Map();
    for (const c of chunks) {
      const k=JSON.stringify(c.style || {});
      if (!largest.has(k) || largest.get(k).text.length<c.text.length) largest.set(k,c);
    }
    for (const cue of largest.values()) {
      shots[i].styleCaption(cue);caption.textContent=cue.text;
      const captionRange=document.createRange();captionRange.selectNodeContents(caption);
      captionBoxes.push(...captionRange.getClientRects());
      const box=caption.getBoundingClientRect();
      if (caption.scrollWidth>caption.clientWidth+2 || box.top<0 || box.bottom>innerHeight+2) {
        if (!overflow.includes(shotIndex)) overflow.push(shotIndex);break;
      }
    }
  }
  for (const {item,node} of shots[i].objects) if (item.type==='text') {
    node.hidden=false;
    if ((node.scrollHeight>node.clientHeight+2 || node.scrollWidth>node.clientWidth+2) && !overflow.includes(shotIndex)) overflow.push(shotIndex);
  }
  for (const fraction of [.65,.92]) {
    if (fraction!==.65) draw(start+duration*fraction);
    const rect=stage.getBoundingClientRect();
    const bounds={left:Math.max(0,rect.left),right:Math.min(innerWidth,rect.right),top:Math.max(0,rect.top),bottom:Math.min(innerHeight,rect.bottom)};
    const nodes = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    // A shared stage also contains labels for future chapters. Do not
    // count hidden ancestors against this frame's label or collision budget.
    const visible=textVisibility(stage);
    let count = 0;
    while (count < 150 && nodes.nextNode()) {
      const parent=nodes.currentNode.parentElement;
      if (!nodes.currentNode.textContent.trim() || parent.closest('defs,desc,title,style,script') || !visible(parent)) continue;
      count++;
      const range = document.createRange();
      range.selectNodeContents(nodes.currentNode);
      const box = range.getBoundingClientRect();
      if (!overlap.includes(shotIndex) && captionBoxes.some(c=>Math.min(box.right,c.right)-Math.max(box.left,c.left)>3 && Math.min(box.bottom,c.bottom)-Math.max(box.top,c.top)>3)) overlap.push(shotIndex);
      if (box.width && box.height && box.right>bounds.left && box.left<bounds.right && box.bottom>bounds.top && box.top<bounds.bottom && (box.left < bounds.left-2 || box.top < bounds.top-2 || box.right > bounds.right+2 || box.bottom > bounds.bottom+2)) {
        if (!overflow.includes(shotIndex)) overflow.push(shotIndex); break;
      }
    }
    if (overflow.includes(shotIndex) || !shots[i].animations.length) break;
  }
});
draw(0);
if(plateNodes.size) setInterval(()=>{
  for(const [slot,req] of requests) if(!req.failed && !loadedPlates.has(slot) && Date.now()-req.when>4500) requestPlate(slot);
},1000);
window.mainTimeline = {
  missingPictures:()=>visiblePlates.filter(slot=>!loadedPlates.has(slot)),
  decodingPictures:()=>pictureState==="loading",
  mountPlate,
  decodePictures:()=>Promise.all(visiblePlates.flatMap(slot=>plateNodes.get(slot).filter(inView).map(e=>e.node.decode()))),
  pick(x,y) {
    let index=shots.findLastIndex(s=>time>=s.start);
    const inside=rect=>x>=rect.left && x<=rect.right && y>=rect.top && y<=rect.bottom;
    const {artwork,caption,chunks,transition}=shots[index];
    if (chunks.length && !caption.hidden && inside(caption.getBoundingClientRect())) return {index:data[index].index || index+1,lane:'text',time};
    if (index>0 && (transition==='slide' && x<artwork.getBoundingClientRect().left || transition==='fade' && Number(artwork.style.opacity)<.5)) index--;
    const picked=shots[index].pick(inside);
    const owner=data[index].index || index+1;
    if (picked.lane==='label') for (let j=0;j<index;j++) if (data[j].index===owner) picked.slot+=shots[j].labelCount;
    return {index:owner,...picked};
  },
  imagesReady: Promise.allSettled(imageLoads).then(states=>states.every(item=>item.status==='fulfilled')),
  overflow,overlap,
  duration:()=>total, time:()=>time, isActive:()=>playing,
  pause(t){playing=false;cancelAnimationFrame(raf);if (Number.isFinite(t)) draw(t)},
  timeScale(v){speed=v;if(playing)this.play(time)},
  play(t){this.pause(t);origin=performance.now()-time*1000/speed;playing=true;tick()}
};`;

const FLUENT_NOTICE = "MIT License\n\n    Copyright (c) Microsoft Corporation.\n\n    Permission is hereby granted, free of charge, to any person obtaining a copy\n    of this software and associated documentation files (the \"Software\"), to deal\n    in the Software without restriction, including without limitation the rights\n    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell\n    copies of the Software, and to permit persons to whom the Software is\n    furnished to do so, subject to the following conditions:\n\n    The above copyright notice and this permission notice shall be included in all\n    copies or substantial portions of the Software.\n\n    THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\n    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\n    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\n    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\n    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\n    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\n    SOFTWARE";

// Only the single-shot layout dialog opts into this listener. Published,
// rendered and downloaded documents never carry the edit protocol.
const LAYOUT_RUNTIME = `
window.addEventListener('message',event=>{
  const update=event.data;
  if (event.source!==parent || update?.type!=='layout-frame' || !Array.isArray(update.boxes) || update.boxes.length>12 || !Number.isFinite(update.time)) return;
  for (const shot of shots) for (const {item,node} of shot.objects) {
    const box=update.boxes.find(b=>b?.id===item.id);
    if (!box || ![box.x,box.y,box.w,box.h,box.rotation].every(Number.isFinite) || box.x<0 || box.y<0 || box.w<2 || box.h<2 || box.x+box.w>100.001 || box.y+box.h>100.001 || Math.abs(box.rotation)>180) continue;
    item.rotation=box.rotation;
    Object.assign(node.style,{left:box.x+'%',top:box.y+'%',width:box.w+'%',height:box.h+'%'});
  }
  window.mainTimeline.pause(update.time);
});`;

export function sceneDocument(scenes, width, height, seconds, captions = "off", pictures = {}, layoutEditor = false) {
  // 发布文档只保留播放所需数据，作品之外的脚本说明与素材 ID 不进入源码。
  // Read the parent shot before expanding its splice windows. The canvas
  // remains opaque on dissolves even when captions hide the chapter guide.
  // A shot that walks through this site's own interface plays the captured
  // pages. Its drawing stays in the project as the fallback, and is used
  // whenever the captures are not loaded.
  let covered=false;
  scenes=scenes.map(scene=>{
    // 用户交来的操作截图同理：截图到齐就播放真实界面，否则用这一镜原本的画。
    const tour=scene.tour && tourScene(scene,width,height,pictures,shotCaptions(scene,width)) ||
      scene.replay && replayScene(scene,width,height,pictures,shotCaptions(scene,width));
    const after=covered && !tour && Array.isArray(scene.tracks);
    covered=!!tour;
    if (after) return {...scene,tracks:clearLeftovers(scene.tracks)};
    return tour?{...scene,...tour,vector:undefined,imageId:undefined,imageLayout:undefined,film:undefined,camera:undefined,styleTemplate:undefined}:scene;
  });
  const color=scenes[0]?.paper;
  const paper=typeof color==="string" && /^#[0-9a-f]{6}$/i.test(color)?"--film-paper:"+color+";":"";
  const images = {}, keys = new Map();
  let licensed = false;
  const playback = scenes.flatMap(scene=>playbackPieces(scene,width)).map(({ index,from,rate,layers:stack,html, css, tracks, start, duration, transition, narration, ready, imageId, imageLayout, film, subtitles, phraseCaptions, phraseTiming, captionStyle,voiceReview,voiceTiming,voiceDuration, voiceOffset, voiceId, camera, vector,styleTemplate,tourLayers }) => {
    const localPaper=styleTemplate?.palette?.paper;
    const layers = {};
    for (const [slot,id] of Object.entries(tourLayers || {})) {
      if (!keys.has(id)) keys.set(id, `image${keys.size}`);
      layers[slot] = keys.get(id);
      images[layers[slot]] = pictures[id];
    }
    for (const slot of ["art","icon"]) {
      const source = film && pictures[`film:${film}:${slot}`];
      if (!source) continue;
      if (slot === "icon") licensed = true;
      const id = `film:${film}:${slot}`;
      if (!keys.has(id)) keys.set(id, `image${keys.size}`);
      layers[slot] = keys.get(id);
      images[layers[slot]] = source;
    }
    let key;
    if (imageId && Object.hasOwn(pictures, imageId)) {
      if (!keys.has(imageId)) keys.set(imageId, `image${keys.size}`);
      key = keys.get(imageId); images[key] = pictures[imageId];
    }
    const overlays=(stack || []).filter(item=>!item.hidden).map(({imageId,sticker:icon,...item})=>{
      const asset=item.type==="sticker"?sticker(icon)?.key:imageId;
      if (item.type==="sticker") licensed=true;
      if (!asset || !Object.hasOwn(pictures,asset)) return item;
      if (!keys.has(asset)) keys.set(asset,`image${keys.size}`);
      const picture=keys.get(asset);images[picture]=pictures[asset];
      return {...item,picture};
    });
    return { index,from,rate,overlays,html, css, tracks, start, duration, transition, ready, layers, vector, imageLayout,
      ...(typeof localPaper==="string" && /^#[0-9a-f]{6}$/i.test(localPaper)?{localPaper}:{}),
      layout:cameraLayout(camera,film,canvasSize),imageId: key, captionStyle, chunks: captions === "off" ? [] : shotCaptions({duration,narration,subtitles,phraseCaptions,phraseTiming,captionStyle,voiceReview,voiceTiming,voiceDuration,voiceOffset,voiceId},width) };
  });
  if (playback.length && scenes[0].guide && captions!=="top") {
    const {ink,paper,accent,points}=scenes[0].guide;
    playback[0].guide={ink,paper,accent,points,offset:scenes[0].guideStart-scenes[0].start || 0};
  }
  const json = JSON.stringify(playback).replaceAll("<", "\\u003c");
  const markStyle = filmWatermarkStyle(playback, color);
  return `<!doctype html><html><head><meta charset="utf-8">${licensed ? `<!-- Microsoft Fluent Emoji. ${FLUENT_NOTICE} -->` : ""}<style>body{margin:0;font-family:system-ui;overflow:hidden;${paper}${markStyle}background:var(--film-paper,white)}section{position:absolute;inset:0;width:${width}px;height:${height}px;overflow:hidden}</style></head><body><script>(()=>{const data=${json},total=${seconds},captions=${JSON.stringify(captions).replaceAll("<", "\\u003c")},pictures=${JSON.stringify(images).replaceAll("<", "\\u003c")};${SCENE_RUNTIME}${layoutEditor?LAYOUT_RUNTIME:""}})()</script></body></html>`;
}

export function previewDocument(kind, content, legacy = false, engine = "", duration = 8, stillTime = null, { review = false } = {}) {
  // Posters, editing references and internal review frames are source material.
  // Only the playable document gets the mark, including the MP4 renderer input.
  const mark = review || Number.isFinite(stillTime) ? "" : filmWatermark;
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'${legacy && !engine ? ` ${GSAP_URL}` : ""}; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer">`;
  if (kind === "svg") {
    const svg = content.replace(/^\s*<\?xml[^>]*\?>/, "");
    return `<!doctype html><html><head><meta charset="utf-8">${policy}<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${svg}<script>const total=${Number(duration)};${SVG_RUNTIME}${Number.isFinite(stillTime)?`window.mainTimeline.pause(${stillTime});`:HTML_RUNTIME}</script>${mark}</body></html>`;
  }
  // A poster has a single paused scene and no postMessage listener or polling loop.
  const tag = Number.isFinite(stillTime) ? `<script>window.mainTimeline.pause(${stillTime})</script>` : `<script>${HTML_RUNTIME}</script>`;
  const source = engine && legacy ? content.replace(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*<\/script>/gi, "") : content;
  const library = engine ? `<script data-engine>${engine}</script>` : "";
  const head = `<meta charset="utf-8">${policy}${library}`;
  const doc = !legacy && source.includes("<head>") ? source.replace("<head>", () => `<head>${head}`)
    : `<!doctype html>${head}` + source.replace(/^\s*<!doctype html>/i, "");
  return /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${tag}${mark}</body>`) : doc + tag + mark;
}

// 分享与离线文件共用同一套播放器。外层只读取经过筛选的时钟，不执行作品代码。
export function standaloneDocument(preview, width, height, tracks = [],notices="") {
  const attribution=notices?`<details style="position:fixed;left:12px;bottom:64px;max-width:65vw;max-height:45vh;overflow:auto;z-index:1;padding:6px 10px;background:#16161acc;color:white;font:12px system-ui;border-radius:10px"><summary style="cursor:pointer">署名 / Credits</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${notices.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}</pre></details>`:"";
  const sources=new Map();
  const cells=playbackTracks(tracks).map(({src,...track})=>{
    if (!sources.has(src)) sources.set(src,sources.size);
    return {...track,input:sources.get(src)};
  });
  const source = JSON.stringify(preview).replaceAll("<", "\\u003c");
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animation</title>
<style>*{box-sizing:border-box}body{margin:0;background:#16161a;color:white;font:13px system-ui;display:grid;place-items:center;height:100dvh;overflow:hidden}
iframe{position:absolute;border:0;pointer-events:none;transform-origin:center;top:calc(50% - 27px);left:50%}nav{position:fixed;bottom:0;left:0;right:0;padding:7px 12px max(7px,env(safe-area-inset-bottom));display:flex;gap:8px;align-items:center;background:#202127}
button{border:0;background:#36373f;color:inherit;min-width:34px;min-height:36px;border-radius:10px;cursor:pointer}button:disabled{opacity:.45}button:first-child{background:#f58441;color:#17181b}input{flex:1;min-width:30px;accent-color:#f58441}output{font-variant-numeric:tabular-nums}p{position:fixed;top:12px;padding:6px;background:#16161ad9}button:focus-visible{outline:2px solid #ff984d}</style>
<iframe title="Animation" sandbox="allow-scripts" width="${width}" height="${height}"></iframe>${attribution}
<p hidden role="alert"></p><nav aria-label="播放控制 / Playback"><button disabled title="播放或暂停 / Play or pause" id="toggle">▶</button><button disabled title="重播 / Replay" id="replay">↻</button><input type="range" step="0.01" min="0" max="1" value="0" disabled aria-label="定位 / Seek"/><output>0.0s</output>${tracks.length?'<button title="静音 / Mute" id="audio" aria-pressed="false">♪</button>':''}</nav><script>
const f=document.querySelector('iframe'),bar=document.querySelector('nav'),toggle=document.querySelector('#toggle'),replay=document.querySelector('#replay'),slider=document.querySelector('input'),clock=document.querySelector('output'),mute=document.querySelector('#audio'),warning=document.querySelector('p');
function fit(){f.style.top=(innerHeight-bar.offsetHeight)/2+'px';f.style.transform='translate(-50%,-50%) scale('+Math.max(.01,Math.min(innerWidth/${width},(innerHeight-bar.offsetHeight)/${height}))+')'}
let total=0,time=0,running=false,muted=false,armed=false;
const timeout=setTimeout(()=>{if(!total){warning.hidden=false;warning.textContent='播放引擎未就绪 / Player unavailable'}},12000);
const send=data=>f.contentWindow.postMessage(data,'*');
function failed(error){if(error?.name==='AbortError')return;warning.hidden=false;warning.textContent='音轨播放失败，请点击播放重试。 / Audio unavailable. Press play to retry.';pause()}
const sources=${JSON.stringify([...sources.keys()]).replaceAll("<", "\\u003c")};
const tracks=${JSON.stringify(cells).replaceAll("<", "\\u003c")}.map(item=>({...item,a:new Audio(sources[item.input])}));
${offlineGain}
function sync(t,playing){for(const track of tracks){
  const {a,start,duration,loop,offset=0}=track;
  if(!playing||t<start||t>=start+duration){a.pause();continue}
  a.muted=muted;a.volume=gainAt(track,t-start);a.loop=loop&&!track.region;
  a.playbackRate=track.tempo || 1;
  const elapsed=(t-start)*a.playbackRate+offset;
  const region=track.region,period=region&&region.to-region.from;
  const local=loop&&region?region.from+((elapsed-region.from)%period+period)%period:loop&&a.duration?elapsed%a.duration:elapsed;
  if(!loop&&local>=a.duration){a.pause();continue}
  if(a.paused||(region&&a.currentTime>=region.to)||Math.abs(a.currentTime-local)>.18)a.currentTime=local;
  if(a.paused)a.play().catch(failed);
}}
function update(t,playing){
  running=playing;time=Math.max(0,Math.min(total,t));slider.value=String(time);
  toggle.textContent=playing?'Ⅱ':'▶';clock.textContent=time.toFixed(2)+' / '+total.toFixed(1)+'s';
  sync(time,playing);
}
function pause(){send({type:'pause'});update(time,false)}
function play(from){
  if(!total)return;
  warning.hidden=true;
  const position=from>=total?0:from;
  if(!armed){
    armed=true;
    for(const {a,start,duration} of tracks){
      if(position>=start && position<start+duration)continue;
      a.muted=true;
      a.play().then(()=>{if(!running || time<start || time>=start+duration)a.pause()}).catch(error=>{if(error.name!=='AbortError')armed=false}).finally(()=>{a.muted=muted});
    }
  }
  if(tracks.length)send({type:'audio-clock',enabled:true});
  send({type:'play',time:position});update(position,true);
}
toggle.onclick=()=>running?pause():play(time);replay.onclick=()=>play(0);
slider.oninput=()=>{const t=Number(slider.value);send({type:'seek',time:t});update(t,false)};
if(mute)mute.onclick=()=>{muted=!muted;mute.setAttribute('aria-pressed',String(muted));mute.textContent=muted?'×':'♪';for(const {a} of tracks)a.muted=muted};
fit();addEventListener('resize',fit);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
addEventListener('message',e=>{
  const data=e.data;
  if(e.source!==f.contentWindow || data?.source!=='animation-preview')return;
  if(data.type==='ready' && data.controllable && Number.isFinite(data.duration) && data.duration>0 && data.duration<=${MAX_FILM_SECONDS}){
    clearTimeout(timeout);const initial=!total;total=data.duration;slider.max=String(total);slider.disabled=toggle.disabled=replay.disabled=false;
    if(initial){update(0,false);if(!tracks.length && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches)play(0)}
  }
  if(data.type==='audio-clock' && running && !document.hidden && Number.isFinite(data.time))sync(data.time,true);
  if(data.type==='time' && total && Number.isFinite(data.time))update(data.time,!!data.playing && !document.hidden);
});f.srcdoc=${source};</script>`;
}
