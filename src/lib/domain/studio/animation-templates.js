import { captionChunks } from "../../video/animation-director.js";
/**
 * 动画工程的起始文件与预览文档。
 *
 * 预览文档在服务端生成：把作品内容和一段运行时脚本拼在一起，放进不带 allow-same-origin 的
 * 沙箱 iframe，由父页面通过 postMessage 控制播放、暂停与跳转。
 */

const CANVAS = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [1080, 1080], "4:3": [1280, 960] };

export const ANIMATION_MEDIA_BYTES = 16000000;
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
  function report() {
    if (!timeline) return;
    const time = timeline.time(), playing = timeline.isActive();
    const ended = running && !playing && time >= timeline.duration();
    if (ended) running = false;
    if (time === lastTime && playing === lastPlaying && !ended) return;
    lastTime = time; lastPlaying = playing;
    post({ type: "time", time, playing, ended });
  }
  function post(message) { message.source = "animation-preview"; parent.postMessage(message, "*"); }
  function ready() {
    var candidate = window.mainTimeline;
    const initial = timeline !== candidate;
    timeline = candidate && typeof candidate.pause === "function" && typeof candidate.duration === "function" ? candidate : null;
    if (initial && timeline && !timeline.isActive()) timeline.pause(0);
    post({ type: "ready", controllable: Boolean(timeline && timeline.duration() > 0), duration: timeline ? timeline.duration() : 0, overflow: timeline && timeline.overflow || [] });
  }
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (event.source !== parent) return;
    if (data.type === "probe" && document.readyState === "complete") { ready(); return; }
    if (!timeline) return;
    if (data.type === "pause" || data.type === "seek") running = false;
    if (data.type === "play") { running = true; if (typeof data.time === "number") timeline.play(data.time); else timeline.play(); }
    else if (data.type === "speed" && [0.5,1,1.5,2].includes(data.value) && timeline.timeScale) timeline.timeScale(data.value);
    else if (data.type === "pause") timeline.pause();
    else if (data.type === "seek" && typeof data.time === "number") timeline.pause(data.time);
    report();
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
    duration:()=>total,time:()=>time,isActive:()=>playing,
    pause(t){playing=false;cancelAnimationFrame(raf);if(Number.isFinite(t))seek(t)},
    play(t){this.pause(t);origin=performance.now()-time*1000/speed;playing=true;tick()},
    timeScale(v){speed=v;if(playing)this.play(time)}
  };
})();`;

// 新工程优先使用内嵌 GSAP，浏览器原生暂停动画作后备。统一时钟负责切换分镜和定位，独立播放时无需 CDN。
const SCENE_RUNTIME = `
const imageLoads = [];
const shots = data.map(({html,css,tracks,start,duration,imageId,chunks,transition}) => {
  const host = document.createElement('section');
  document.body.append(host);
  const root = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = '*{box-sizing:border-box}'+css;
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  stage.innerHTML = html;
  root.append(style, stage);
  if (imageId && pictures[imageId]) {
    const image = new Image();
    image.src = pictures[imageId];
    image.style.cssText = 'position:absolute;right:5%;top:10%;width:38%;height:70%;object-fit:contain;z-index:100';
    imageLoads.push(image.decode());
    root.append(image);
  }
  const caption = document.createElement('div');
  if (chunks.length) {
    caption.style.cssText = 'position:absolute;left:6%;width:88%;text-align:center;font:600 32px/1.4 system-ui;color:white;overflow-wrap:anywhere;padding:8px;z-index:200;text-shadow:0 1px 4px black,0 0 3px black;' +
      (captions==='top'?'top:6%':'bottom:6%') + (captions==='panel'?';background:#000a;border-radius:12px':'');
    root.append(caption);
  }
  // Only animate the requested channels. An opacity or stroke track must not
  // reset an SVG element's existing translation, rotation or fill opacity.
  function frame(track, {x=0,y=0,scale=1,rotate=0,opacity=1,strokeDashoffset=0}) {
    const uses = key => key in track.from || key in track.to;
    const values = {};
    if (uses('strokeDashoffset')) values.strokeDashoffset = String(strokeDashoffset);
    if (uses('opacity')) values.opacity = opacity;
    if (['x','y','scale','rotate'].some(uses)) {
      values.transform = 'translate('+x+'px,'+y+'px) rotate('+rotate+'deg) scale('+scale+')';
    }
    return values;
  }
  const curves = {
    linear:['none','linear'], in:['power2.in','cubic-bezier(.32,0,.67,0)'],
    inOut:['power2.inOut','cubic-bezier(.65,0,.35,1)'], out:['power2.out','cubic-bezier(.22,.68,.3,1)']
  };
  // Combine tracks per actual element (a class and an id can select the same node).
  // Sampling absolute local time makes reverse seeks identical to linear playback.
  const grouped = new Map();
  for (const track of tracks) stage.querySelectorAll(track.target).forEach((node,index) => {
    if (!grouped.has(node)) grouped.set(node, []);
    grouped.get(node).push({track,index});
  });
  const animations = Array.from(grouped, ([node,parts]) => {
    if (parts.length > 1) {
      const defaults = {x:0,y:0,scale:1,rotate:0,opacity:1,strokeDashoffset:0};
      const channels = {};
      for (const {track:t,index:i} of parts) {
        const start = t.start + i*(t.stagger || 0);
        for (const k of new Set([...Object.keys(t.from),...Object.keys(t.to)])) {
          (channels[k] ||= []).push({start,d:t.duration,a:t.from[k] ?? defaults[k],b:t.to[k] ?? defaults[k],ease:t.ease});
        }
      }
      const entries = Object.entries(channels);
      for (const [,segments] of entries) segments.sort((a,b)=>a.start-b.start);
      return {set currentTime(ms){
        const values = {}, time=ms/1000;
        for (const [key,segments] of entries) {
          let seg=segments[0];
          for (const next of segments) { if (next.start>time) break; seg=next; }
          const u=Math.min(1,Math.max(0,(time-seg.start)/seg.d));
          const p=seg.ease==='linear'?u:seg.ease==='in'?u**3:seg.ease==='inOut'?(u<.5?4*u**3:1-4*(1-u)**3):1-(1-u)**3;
          values[key]=seg.a+(seg.b-seg.a)*p;
        }
        Object.assign(node.style,frame({from:values,to:values},values));
      }};
    }
    const [{track,index}] = parts;
    const offset = track.start + index * (track.stagger || 0);
    const [ease,easing] = curves[track.ease] || curves.out;
    const from = frame(track,track.from), to = frame(track,track.to);
    if (window.gsap) {
      const tween = window.gsap.fromTo(node, from, {...to,paused:true,duration:track.duration,ease,immediateRender:true});
      return {set currentTime(ms){tween.time(Math.max(0,ms/1000-offset),true)}};
    }
    const a = node.animate([from,to], {duration:track.duration*1000,delay:offset*1000,fill:'both',easing});
    a.pause(); return a;
  });
  return {host,stage,animations,start,duration,caption,chunks,transition};
});
let time = 0, origin = 0, playing = false, raf = 0, speed = 1;
function draw(t) {
  time = Math.max(0, Math.min(total,t));
  shots.forEach(({host,animations,start,duration,caption,chunks,transition}, i) => {
    const active = time >= start && (time < start+duration || i === shots.length-1);
    const next = shots[i+1];
    const blend = next && (next.transition === 'fade' || next.transition === 'slide') && time >= next.start && time < next.start+Math.min(.4,next.duration/3);
    host.style.display = active || blend ? 'block' : 'none';
    if (!active && !blend) return;
    const elapsed = Math.min(duration,time-start), progress = i === 0 ? 1 : Math.min(1,elapsed/Math.min(.4,duration/3));
    if (transition==='fade') host.style.opacity = progress;
    if (transition==='slide') host.style.transform = 'translateX('+((1-progress)*100)+'%)';
    if (chunks.length) caption.textContent = (chunks.find(chunk=>chunk.until>elapsed/duration) || chunks[chunks.length-1]).text;
    for (const animation of animations) animation.currentTime = elapsed*1000;
  });
}
function tick() {
  draw((performance.now()-origin)*speed/1000);
  if (time < total) raf = requestAnimationFrame(tick); else playing = false;
}
// Check visible text at a representative frame of each scene, before playback.
const overflow = [];
shots.forEach(({stage,start,duration}, i) => {
  if (!data[i].ready) return;
  draw(start + duration * 0.65);
  const bounds = stage.getBoundingClientRect();
  const nodes = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  let count = 0;
  while (nodes.nextNode() && count++ < 150) {
    if (!nodes.currentNode.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(nodes.currentNode);
    const box = range.getBoundingClientRect();
    if (box.width && box.height && (box.left < bounds.left-2 || box.top < bounds.top-2 || box.right > bounds.right+2 || box.bottom > bounds.bottom+2)) {
      overflow.push(i+1); break;
    }
  }
});
draw(0);
window.mainTimeline = {
  imagesReady: Promise.allSettled(imageLoads).then(states=>states.every(item=>item.status==='fulfilled')),
  overflow,
  duration:()=>total, time:()=>time, isActive:()=>playing,
  pause(t){playing=false;cancelAnimationFrame(raf);if (Number.isFinite(t)) draw(t)},
  timeScale(v){speed=v;if(playing)this.play(time)},
  play(t){this.pause(t);origin=performance.now()-time*1000/speed;playing=true;tick()}
};`;

export function sceneDocument(scenes, width, height, seconds, captions = "off", pictures = {}) {
  // 发布文档只保留播放所需数据，作品之外的脚本说明与素材 ID 不进入源码。
  const images = {}, keys = new Map();
  const playback = scenes.map(({ html, css, tracks, start, duration, transition, narration, ready, imageId }) => {
    let key;
    if (imageId && Object.hasOwn(pictures, imageId)) {
      if (!keys.has(imageId)) keys.set(imageId, `image${keys.size}`);
      key = keys.get(imageId); images[key] = pictures[imageId];
    }
    return { html, css, tracks, start, duration, transition, ready, imageId: key, chunks: captions === "off" ? [] : captionChunks(narration, width) };
  });
  const json = JSON.stringify(playback).replaceAll("<", "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:system-ui;overflow:hidden;background:white}section{position:absolute;inset:0;width:${width}px;height:${height}px;overflow:hidden}</style></head><body><script>(()=>{const data=${json},total=${seconds},captions=${JSON.stringify(captions).replaceAll("<", "\\u003c")},pictures=${JSON.stringify(images).replaceAll("<", "\\u003c")};${SCENE_RUNTIME}})()</script></body></html>`;
}

export function previewDocument(kind, content, legacy = false, engine = "", duration = 8, stillTime = null) {
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'${legacy && !engine ? ` ${GSAP_URL}` : ""}; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer">`;
  if (kind === "svg") {
    const svg = content.replace(/^\s*<\?xml[^>]*\?>/, "");
    return `<!doctype html><html><head><meta charset="utf-8">${policy}<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${svg}<script>const total=${Number(duration)};${SVG_RUNTIME}${HTML_RUNTIME}</script></body></html>`;
  }
  // A poster has a single paused scene and no postMessage listener or polling loop.
  const tag = Number.isFinite(stillTime) ? `<script>window.mainTimeline.pause(${stillTime})</script>` : `<script>${HTML_RUNTIME}</script>`;
  const source = engine && legacy ? content.replace(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*<\/script>/gi, "") : content;
  const library = engine ? `<script data-engine>${engine}</script>` : "";
  const head = `<meta charset="utf-8">${policy}${library}`;
  const doc = !legacy && source.includes("<head>") ? source.replace("<head>", () => `<head>${head}`)
    : `<!doctype html>${head}` + source.replace(/^\s*<!doctype html>/i, "");
  return /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${tag}</body>`) : doc + tag;
}

// 下载后仍隔离作品代码。外层仅提供缩放、自动播放与重新播放。
export function standaloneDocument(preview, width, height, tracks = []) {
  const source = JSON.stringify(preview).replaceAll("<", "\\u003c");
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animation</title>
<style>body{margin:0;background:#16161a;display:grid;place-items:center;height:100vh;overflow:hidden}iframe{position:absolute;border:0;pointer-events:none}button{position:fixed;bottom:12px;right:16px;border:0;padding:8px 14px;border-radius:20px;cursor:pointer}</style>
<iframe sandbox="allow-scripts" width="${width}" height="${height}"></iframe><button>${tracks.length ? "▶ Play / Replay" : "↻ Replay"}</button><script>
const f=document.querySelector('iframe'),fit=()=>f.style.transform='scale('+Math.min(innerWidth/${width},innerHeight/${height})+')';
const tracks=${JSON.stringify(tracks).replaceAll("<", "\\u003c")}.map(item=>({...item,a:new Audio(item.src)}));
function sync(t,playing){for(const {a,start,duration,volume,loop} of tracks){
  if(!playing||t<start||t>=start+duration){a.pause();continue}
  a.volume=volume;a.loop=loop;
  const local=loop&&a.duration?(t-start)%a.duration:t-start;
  if(!loop&&local>=a.duration){a.pause();continue}
  if(a.paused||Math.abs(a.currentTime-local)>.18)a.currentTime=local;
  if(a.paused&&!a.ended)a.play().catch(()=>{});
}}
fit();addEventListener('resize',fit);
const play=()=>{
  for(const {a,start,volume,loop} of tracks){
    a.pause();a.currentTime=0;a.volume=volume;a.loop=loop;
    if(start===0)a.play().catch(()=>{});
    else {a.muted=true;a.play().then(()=>a.pause()).catch(()=>{}).finally(()=>{a.muted=false})}
  }
  f.contentWindow.postMessage({type:'play',time:0},'*');
};document.querySelector('button').onclick=play;
addEventListener('message',e=>{if(e.source===f.contentWindow&&e.data?.source==='animation-preview'&&e.data.type==='time')sync(e.data.time,e.data.playing)});
addEventListener('message',e=>{if(e.source===f.contentWindow&&e.data?.source==='animation-preview'&&e.data.type==='ready'&&!tracks.length)play()});f.srcdoc=${source};</script>`;
}
