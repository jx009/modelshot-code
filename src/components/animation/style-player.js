// Preview the same absolute motion channels as sceneDocument. Each study
// has a private SVG namespace, including when two galleries are mounted.
export function mountStudy(node,frames,expanded) {
  if (!frames.length) return null;
  const root=node.shadowRoot || node.attachShadow({mode:"open"});
  const total=frames.reduce((s,frame)=>s+frame.duration,0);
  let active,channels,raf,elapsed=0,origin=0;
  const defaults={x:0,y:0,rotate:0,opacity:1,scale:1,strokeDashoffset:0};
  const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  function load(frame) {
    // Data is entirely local. Never mount model-authored SVG in the picker.
    root.innerHTML=frame.html;
    active=frame;
    const groups=new Map();
    for (const {target,start,duration,from,to,ease} of frame.tracks) {
      let cell=groups.get(target);
      if (!cell) {
        cell={el:root.querySelector(target),keys:{}};
        groups.set(target,cell);
      }
      for (const key of new Set([...Object.keys(from),...Object.keys(to)])) {
        (cell.keys[key] ||= []).push({start,duration,a:from[key]??defaults[key],b:to[key]??defaults[key],ease});
      }
    }
    channels=Array.from(groups.values(),({el,keys})=>({el,values:{},keys:Object.entries(keys)}));
    for (const {keys} of channels) for (const [,segments] of keys) segments.sort((a,b)=>a.start-b.start);
  }
  function sample(t) {
    let idx=0;
    while (idx<frames.length-1 && t>=frames[idx].duration) t-=frames[idx++].duration;
    const frame=frames[idx];
    if (active!==frame) load(frame);
    for (const {el,keys,values} of channels) {
      for (const [key,segments] of keys) {
        let seg=segments[0];
        for (const next of segments) {if (next.start>t) break;seg=next;}
        const u=Math.min(1,Math.max(0,(t-seg.start)/seg.duration));
        const p=seg.ease==="linear"?u:seg.ease==="in"?u**3:seg.ease==="inOut"?(u<.5?4*u**3:1-4*(1-u)**3):1-(1-u)**3;
        const v=seg.a+(seg.b-seg.a)*p;
        if (values[key]===v) continue;
        values[key]=v;
        if (key==="x" || key==="y") el.style.translate=(values.x || 0)+"px "+(values.y || 0)+"px";
        else el.style[key]=key==="rotate"?v+"deg":String(v);
      }
    }
    const progress=node.parentElement?.querySelector("[data-progress]");
    if (progress) progress.style.transform="scaleX("+elapsed/total+")";
  }
  function frame(now) {
    elapsed=((now-origin)*.001+total)%total;
    sample(elapsed);
    raf=requestAnimationFrame(frame);
  }
  function pause() {
    if (raf!=null) cancelAnimationFrame(raf);
    raf=null;
  }
  function play() {
    if (raf!=null || reduced?.matches || typeof requestAnimationFrame!=="function") return;
    origin=performance.now()-elapsed*1000;
    raf=requestAnimationFrame(frame);
  }
  function poster() {
    pause();
    elapsed=0;
    sample(frames[0].duration*.916);
  }
  const parent=node.closest("button");
  function hover(e) {
    if (e.pointerType!=="touch") play();
  }
  if (!expanded && parent) {
    parent.addEventListener("pointerenter",hover);
    parent.addEventListener("pointerleave",poster);
    parent.addEventListener("focus",play);
    parent.addEventListener("blur",poster);
  }
  poster();
  if (parent?.matches(":hover, :focus-visible")) play();
  return {play,pause,poster,dispose(){
    pause();
    parent?.removeEventListener("pointerenter",hover);
    parent?.removeEventListener("pointerleave",poster);
    parent?.removeEventListener("focus",play);
    parent?.removeEventListener("blur",poster);
    root.replaceChildren();
  }};
}
