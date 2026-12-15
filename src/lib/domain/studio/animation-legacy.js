import {parse,serialize} from 'parse5';
import {checkLegacyHtml,checkScene} from './animation-checks.js';
import {orientationFor} from '../../video/film-spec.js';
import {defaultBed} from '../../video/audio-plan.js';
import {MANIFEST,scenePath} from './animation-project.js';
import {AppError} from '../../http.js';

const unsupported=()=>new AppError('ANIMATION_LEGACY_COMPLEX',422);
const scalar=/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
const ease=new Map([['none','linear'],['linear','linear'],['power2.out','out'],['power2.in','in'],['power2.inOut','inOut']]);

// Read a deliberately small, declarative subset, never evaluate author JS.
// Refuse anything not fully accounted for (including loops, other calls,
// dynamic positions and generated art). The original stays intact.
function vars(source,settings) {
  const values={};
  for (const item of source.split(',')) {
    if (!item.trim()) continue;
    const field=item.trim().match(/^(["']?)([a-zA-Z]+)\1\s*:\s*(.+)$/);
    if (!field) throw unsupported();
    const key=field[2]==='rotation'?'rotate':field[2],raw=field[3].trim();
    if (Object.hasOwn(values,key)) throw unsupported();
    if (settings && key==='ease') {
      const value=ease.get(raw.match(/^(["'])([\w.]+)\1$/)?.[2]);
      if (!value) throw unsupported();
      values.ease=value;
    } else {
      if (!(['x','y','rotate','scale','opacity','strokeDashoffset'].includes(key) || settings && ['duration','stagger'].includes(key)) || !scalar.test(raw)) throw unsupported();
      values[key]=Number(raw);
    }
  }
  return values;
}
function position(value,cursor,previous) {
  if (value==null) return cursor;
  if (scalar.test(value)) return Number(value);
  const text=value.match(/^(["'])([^"']+)\1$/)?.[2];
  if (!text) throw unsupported();
  if (scalar.test(text)) return Number(text);
  const relative=text.match(/^([<>])?(?:([+-])=([\d.]+))?$/);
  if (!relative || (relative[1] && !previous) || (relative[3] && !scalar.test(relative[3]))) throw unsupported();
  const base=relative[1]==='<'?previous.start:relative[1]==='>'?previous.end:cursor;
  return base+(relative[2]==='-'?-1:1)*Number(relative[3] || 0);
}

// For implicit GSAP endpoints, reject any property with an ambiguous static
// value (including stylesheet, inline or presentation attributes). Explicit
// fromTo values need no inference. Keep per-node channels separate so a later
// .to() cannot accidentally inherit another target's final position.
function artwork(body,css) {
  const selectors=new Map();
  const add=(key,node)=>{
    if (!selectors.has(key)) selectors.set(key,[]);
    selectors.get(key).push(node);
  };
  function visit(node) {
    for (const attr of node.attrs || []) {
      if (attr.name==='id') add(`#${attr.value}`,node);
      if (attr.name==='class') for (const name of new Set(attr.value.split(/\s+/))) add(`.${name}`,node);
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(body);
  function baseline(node,key) {
    const property=key==='opacity'?'opacity':key==='strokeDashoffset'?'stroke-dashoffset':'transform';
    const declaration=new RegExp(`(?:^|[;{\\s])${property}\\s*:`, 'i');
    if (declaration.test(css) || node.attrs.some(a=>a.name===property || a.name==='style' && declaration.test(a.value))) throw unsupported();
    return ['opacity','scale'].includes(key)?1:0;
  }
  return {selectors,baseline};
}
function movements(script,{selectors,baseline}) {
  let source=script.replace(/^\s*\/\/[^\r\n]*/gm,'').trim();
  const init=source.match(/^window\.mainTimeline\s*=\s*gsap\.timeline\(\s*\{\s*paused\s*:\s*true\s*,?\s*\}\s*\)/);
  if (!init) throw unsupported();
  source=source.slice(init[0].length).trim();
  const tracks=[],state=new Map();
  let cursor=0,previous=null;
  while (source && source!==';') {
    const call=source.match(/^(?:;?\s*window\.mainTimeline\s*)?\.(fromTo|from|to)\(\s*(["'])([.#][\w-]+)\2\s*,\s*\{([^{}]*)\}\s*(?:,\s*\{([^{}]*)\}\s*)?(?:,\s*([\d.]+|'[^']*'|"[^"]*")\s*)?\)/);
    if (!call || tracks.length>=80) throw unsupported();
    const [,kind,,target,first,second,at]=call;
    if ((kind==='fromTo')!==(second!=null)) throw unsupported();
    const nodes=selectors.get(target);
    if (!nodes?.length || nodes.length>250) throw unsupported();
    const {duration,ease='out',stagger=0,...values}=vars(second ?? first,true);
    const start=position(at,cursor,previous);
    if (![duration,start,stagger].every(Number.isFinite) || duration<=0 || start<0 || stagger<0) throw unsupported();
    const keys=Object.keys(values).sort();
    let from=kind==='fromTo'?vars(first,false):{},to=values;
    if (kind==='fromTo' && Object.keys(from).sort().join()!==keys.join()) throw unsupported();
    for (const key of keys) {
      if (kind!=='fromTo') {
        const inferred=nodes.map((node,index)=>{
          const prior=state.get(node)?.[key];
          if (prior && (kind==='from' || prior.end>start+index*stagger+.000001)) throw unsupported();
          return prior?.value ?? baseline(node,key);
        });
        if (inferred.some(value=>value!==inferred[0])) throw unsupported();
        from[key]=inferred[0];
      }
    }
    if (kind==='from') [from,to]=[to,from];
    for (const [index,node] of nodes.entries()) {
      if (!state.has(node)) state.set(node,{});
      const saved=state.get(node);
      for (const key of keys) {
        if (saved[key]?.end>start+index*stagger+.000001) throw unsupported();
        saved[key]={value:to[key],end:start+index*stagger+duration};
      }
    }
    tracks.push({target,from,to,duration,ease,start,stagger});
    previous={start,end:start+duration+(nodes.length-1)*stagger};
    cursor=Math.max(cursor,previous.end);
    source=source.slice(call[0].length).trim();
  }
  if (!tracks.length) throw unsupported();
  return tracks;
}
export function upgradeLegacy(content,title,duration,shotId,ratio) {
  try {
    checkLegacyHtml(content);
    const root=parse(content);
    let body;
    const styles=[],scripts=[];
    function collect(node) {
      if (node.tagName==='body') body=node;
      if (!node.childNodes) return;
      node.childNodes=node.childNodes.filter(child=>{
        if (child.tagName==='style' || child.tagName==='script') {
          const text=child.childNodes.map(n=>n.value || '').join('').trim();
          if (text) (child.tagName==='style'?styles:scripts).push(text);
          return false;
        }
        collect(child);return true;
      });
    }
    collect(root);
    if (!body || body.attrs.length) throw unsupported();
    const css=styles.join('\n').replace(/(^|\})\s*(?:html\s*,\s*)?body\s*\{/gi,'$1.legacyRoot{');
    const part={html:`<div class="legacyRoot">${serialize(body)}</div>`,css:`.legacyRoot{position:absolute;inset:0}\n${css}`,tracks:movements(scripts.join('\n'),artwork(body,css))};
    checkScene(part,duration);
    const plan={title,orientation:orientationFor(ratio),bed:{...defaultBed},captions:'off',effects:false,originalMusic:false,
      scenes:[{shotId,title,description:title,transition:'cut',duration}]};
    return new Map([[MANIFEST,JSON.stringify(plan)],[scenePath(1),JSON.stringify(part)]]);
  } catch {throw unsupported();}
}
