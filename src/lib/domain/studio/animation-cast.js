import {parseFragment,serializeOuter} from "parse5";
import {checkScene} from "./animation-checks.js";

// A shot owns its materialized SVG. Reuse an earlier drawing by name, never
// a live DOM node or URL. Subsequent edits, reorders and exports are independent.
const castId=/^cast-[a-z][a-z0-9-]{0,39}$/;
const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
function viewBox(node) {
  const box=attr(node,"viewBox")?.trim().split(/[\s,]+/).map(Number);
  return box?.length===4 && box.every(Number.isFinite) && box[2]>0 && box[3]>0 ? box : null;
}
function drawing(node) {
  const box=viewBox(node);
  if (!box) return null;
  const markup=serializeOuter(node);
  if (markup.length>6000 || /(?:href=|url\s*\(|<text\b)/i.test(markup) || /\sid=/.test(markup.slice(markup.indexOf(">")+1))) return null;
  return {box,markup};
}
function visit(content,callback,locations=false) {
  const queue=[parseFragment(content,{sourceCodeLocationInfo:locations})];
  while (queue.length) {
    const node=queue.pop();
    callback(node);
    for (let i=(node.childNodes?.length || 0)-1;i>=0;i--) queue.push(node.childNodes[i]);
  }
}

function sceneSources(files,through=Infinity) {
  const sources=[];
  for (const [path,content] of files) {
    const match=/^scenes\/(\d+)\.json$/.exec(path);
    if (match && Number(match[1])<=through && content) sources.push([Number(match[1]),content]);
  }
  return sources.sort(([a],[b])=>a-b);
}

// A long film introduces more recurring figures than any fixed budget, so a
// reference resolves against every saved shot. The first portable drawing of
// a name keeps its identity. Only the names offered to the model are bounded.
const CAST_OFFERED=48;
export function castLibrary(files,wanted) {
  const cast=new Map();
  for (const [shot,content] of sceneSources(files)) {
    if (wanted && cast.size===wanted.size) break;
    if (!content.includes("cast-") || (wanted && ![...wanted].some(id=>content.includes(id)))) continue;
    const part=JSON.parse(content);
    for (const {html} of part.pieces || [part]) {
      if (!html) continue;
      visit(html,node=>{
        if (node.tagName!=="symbol") return;
        const id=attr(node,"id");
        if (!castId.test(id) || id==="cast-stage" || id.startsWith("cast-kit-") || (wanted && !wanted.has(id))) return;
        const known=cast.get(id);
        if (known) {known.last=shot;return;}
        const item=drawing(node);
        if (item) cast.set(id,{...item,last:shot});
      });
    }
  }
  return cast;
}

// A backdrop is scoped to a run of shots, independently of the subject limit.
// Only a displayed, full-canvas symbol opts in. Never copy a whole first frame.
const paintsBackground=css=>/\bbackground(?:-color|-image)?\s*:(?!\s*(?:transparent|none)\s*(?:!important\s*)?(?:;|}|$))/i.test(css || "");
const matchesBox=(a,b)=>a && b && a.every((n,i)=>n===b[i]);
function fullCanvas(node,box) {
  return !!box && ["width","height"].every((name,i)=>{
    const value=attr(node,name);
    return !value || value==="100%" || Number(value)===box[i+2];
  });
}
function canvasInfo(html) {
  const used=new Set(),local=new Set();
  let insert,root,stage,showsStage=false;
  visit(html,node=>{
    if (insert==null && node.tagName==="svg" && attr(node,"viewBox") && node.sourceCodeLocation?.endTag) {
      insert=node.sourceCodeLocation.startTag.endOffset;
      if (node.parentNode.nodeName==="#document-fragment" && node.parentNode.childNodes.filter(n=>n.tagName).length===1) root=node;
    }
    // SVG lets <use> show any element that has an id. A figure the shot
    // defines as a group in defs is as present as one in a symbol, so it is
    // never looked up in, or rejected against, the saved cast.
    const named=node.tagName && node.tagName!=="use" && attr(node,"id");
    if (named && castId.test(named)) local.add(named);
    if (node.tagName==="symbol") {
      const id=attr(node,"id");
      local.add(id);
      if (id==="cast-stage") {
        stage=drawing(node);
        // A class on a copied shape would join unrelated stagger tracks.
        if (stage && /\sclass=/i.test(stage.markup)) stage=null;
      }
    }
    if (node.tagName!=="use") return;
    const href=attr(node,"href");
    if (href==="#cast-stage" && root && node.parentNode===root && fullCanvas(node,viewBox(root)) &&
        !attr(node,"transform") && Number(attr(node,"x") || 0)===0 && Number(attr(node,"y") || 0)===0) showsStage=true;
    if (href?.startsWith("#") && castId.test(href.slice(1))) used.add(href.slice(1));
  },true);
  const box=root && viewBox(root);
  const independent=!fullCanvas(root,box) || attr(root,"data-backdrop")==="local" || paintsBackground(attr(root,"style"));
  const backdrop=!independent && matchesBox(stage?.box,box)?stage:null;
  return {insert,box,independent,local,used,backdrop,stage:showsStage?backdrop:null};
}

function localStyle(scene,piece) {
  const frame=scene?.panels?.[piece] || scene;
  return frame && Object.hasOwn(frame,"styleTemplate");
}
function stageAt(files,index,pieceIndex=0,scenes) {
  const isolated=localStyle(scenes?.[index-1],pieceIndex);
  // The edited shot may itself own the backdrop. Look back only as far as
  // needed and never peek at later chapters or later pieces of a merged shot.
  for (const [i,content] of sceneSources(files,index).reverse()) {
    if (!content.includes("#cast-stage")) continue;
    const part=JSON.parse(content),clips=part.pieces || [part];
    for (let j=i===index?Math.min(pieceIndex,clips.length-1):clips.length-1;j>=0;j--) {
      if ((isolated || localStyle(scenes?.[i-1],j)) && (i!==index || j!==pieceIndex)) continue;
      const html=clips[j].html;
      if (!html?.includes("#cast-stage")) continue;
      const {stage}=canvasInfo(html);
      if (stage) return stage;
    }
  }
  return null;
}

function withBackdrop(html,canvas,stage,css) {
  const {independent,used,local,box,insert,backdrop}=canvas;
  if (!stage || independent || used.has("cast-stage") || paintsBackground(css) || !matchesBox(stage.box,box)) return html;
  if (local.has("cast-stage") && !backdrop) return html;
  const defs=backdrop?"":"<defs>"+stage.markup+"</defs>";
  const background=defs+'<use href="#cast-stage" width="100%" height="100%"/>';
  // Leave room for the authored foreground. The player still supplies the paper color.
  if (html.length+background.length>40000) return html;
  return html.slice(0,insert)+background+html.slice(insert);
}

export function reuseDrawings(files,html,carryStage=false,{index,pieceIndex,css,scenes,restyling}={}) {
  if (typeof html!=="string" || html.length>40000) return html;
  // Saved clips already contain their figures. Never inject picker symbols into new work.
  if (html.includes("#cast-kit-")) throw new Error("Preview symbols are unavailable. Draw the approved subject in local SVG.");
  const stage=!restyling && (carryStage || html.includes("#cast-stage")) && stageAt(files,index,pieceIndex,scenes);
  if (!stage && !html.includes("#cast-")) return html;
  const canvas=canvasInfo(html);
  const {insert,used,local}=canvas;
  const missing=[...used].filter(id=>!local.has(id));
  if (!missing.length) return carryStage?withBackdrop(html,canvas,stage,css):html;
  const cast=missing.some(id=>id!=="cast-stage")?castLibrary(files,new Set(missing.filter(id=>id!=="cast-stage"))):new Map();
  if (stage) cast.set("cast-stage",stage);
  // A revision may reference the previous stage by name. A transparent
  // placeholder keeps the new paper visible without importing old scenery.
  else if (restyling && missing.includes("cast-stage")) cast.set("cast-stage",{
    markup:'<symbol id="cast-stage" viewBox="0 0 160 90"></symbol>'
  });
  // Name every missing figure at once, and say what can be reused instead.
  const unknown=missing.filter(id=>!cast.has(id));
  if (unknown.length) {
    const saved=[...castLibrary(files).keys()].slice(-12).map(id=>"#"+id);
    throw new Error("No saved drawing named "+unknown.map(id=>"#"+id).join(", ")+". Draw "+(unknown.length>1?"each":"it")+
      " inside this shot as <symbol id=\"...\" viewBox=\"...\"> before the <use>"+(saved.length?", or reuse a saved one: "+saved.join(", "):"")+".");
  }
  const definitions=missing.map(id=>cast.get(id).markup);
  // The complete fragment still passes the standard scene sanitizer, motion
  // validation and size limits before any write takes place.
  const defs="<defs>"+definitions.join("")+"</defs>";
  if (insert!=null) {
    const resolved=html.slice(0,insert)+defs+html.slice(insert);
    return carryStage?withBackdrop(resolved,canvas,stage,css):resolved;
  }
  return '<svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">'+defs+'</svg>'+html;
}

// Repair earlier versions in a read-only projection. Resolve before selecting
// a thumbnail or frame window so seeking doesn't depend on playing prior shots.
export function playbackFiles(files,scenes,only=null) {
  // A single unmerged still can look up its own backdrop by walking backwards.
  // Avoid reparsing and repairing the entire prefix of a film at every cut.
  const single=only && !only.panels ? only : null;
  let result=files,stage=null,pending=single?{index:single.index,piece:0}:null;
  for (const scene of single?[single]:scenes) {
    const path="scenes/"+scene.index+".json",source=files.get(path);
    if (!source || (!stage && !pending && !source.includes("#cast-stage"))) continue;
    const part=JSON.parse(source);
    let changed=false;
    for (const [i,clip] of (part.pieces || [part]).entries()) {
      const layer=scene.panels?.[i] || scene;
      // A deliberate local change can neither inherit nor replace the film's
      // shared backdrop. The following global shot can still use the prior one.
      if (localStyle(scene,i) || clip.vector || !clip.html || layer.film || layer.imageLayout?.layer==="background") continue;
      // Healthy projects already embed the backdrop. Parse a prior drawing
      // only when we actually encounter a clip missing its reference.
      if (clip.html.includes("#cast-stage")) {pending={index:scene.index,piece:i};continue;}
      if (scene.locked || clip.sharedStage) continue;
      if (pending) {
        stage=stageAt(files,pending.index,pending.piece,scenes);
        pending=null;
      }
      if (!stage) continue;
      const html=withBackdrop(clip.html,canvasInfo(clip.html),stage,clip.css);
      if (html===clip.html) continue;
      // Keep the original clip if it cannot pass normal safety and timing checks.
      try {checkScene({...clip,html},clip.original ?? scene.duration);} catch {continue;}
      clip.html=html;
      changed=true;
    }
    if (changed) {
      if (result===files) result=new Map(files);
      result.set(path,JSON.stringify(part));
    }
  }
  return result;
}

export function handoffContext(files,frame,index,scenes) {
  // Offer the figures seen most recently. Every name here resolves, and so
  // does any earlier one the model still remembers.
  const library=castLibrary(files);
  const cast=[...library].sort(([,a],[,b])=>b.last-a.last).slice(0,CAST_OFFERED).map(([id,{box}])=>({id,viewBox:box}));
  const stage=stageAt(files,index,0,scenes);
  if (stage) cast.unshift({id:"cast-stage",viewBox:stage.box});
  const finalPose=(frame?.tracks || []).slice(-12).map(({target,to})=>[target,to]);
  const uses=[],layout=[],labels=[];
  if (frame?.html) visit(frame.html,node=>{
    if (node.tagName==="text" && labels.length<6) {
      const text=node.childNodes?.find(child=>child.value)?.value;
      if (text) labels.push([text.slice(0,48),attr(node,"x")?.slice(0,12),attr(node,"y")?.slice(0,12)]);
    }
    if (node.tagName==="g" && layout.length<12 && (attr(node,"id") || attr(node,"transform"))) {
      layout.push([attr(node,"id")?.slice(0,40),attr(node,"transform")?.slice(0,80),attr(node,"fill")?.slice(0,24)]);
    }
    if (node.tagName!=="use" || attr(node,"href")?.startsWith("#cast-kit-") || uses.length>=10 || !attr(node,"href")?.startsWith("#cast-")) return;
    // A figure that only its own shot can display is not a reference to repeat.
    const name=attr(node,"href").slice(1);
    if (name==="cast-stage"?!stage:!library.has(name)) return;
    uses.push(Object.fromEntries(["href","x","y","width","height","transform"].map(k=>[k,attr(node,k)?.slice(0,80)])));
  });
  return JSON.stringify({cast,previousUses:uses,previousEndTracks:finalPose,previousGroups:layout,previousLabels:labels});
}
