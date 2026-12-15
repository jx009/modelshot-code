import {parseFragment,serializeOuter} from "parse5";

// A shot owns its materialized SVG. Reuse an earlier drawing by name, never
// a live DOM node or URL. Subsequent edits, reorders and exports are independent.
const castId=/^cast-[a-z][a-z0-9-]{0,39}$/;
const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
function visit(content,callback,locations=false) {
  const queue=[parseFragment(content,{sourceCodeLocationInfo:locations})];
  while (queue.length) {
    const node=queue.pop();
    callback(node);
    for (let i=(node.childNodes?.length || 0)-1;i>=0;i--) queue.push(node.childNodes[i]);
  }
}

export function castLibrary(files) {
  const cast=new Map();
  const sources=[...files].filter(([path,content])=>/^scenes\/\d+\.json$/.test(path) && content?.includes("cast-"));
  sources.sort(([a],[b])=>a.localeCompare(b,"en",{numeric:true}));
  for (const [,content] of sources) {
    const part=JSON.parse(content);
    for (const {html} of part.pieces || [part]) {
      if (!html || cast.size>=12) break;
      visit(html,node=>{
        if (node.tagName!=="symbol" || cast.size>=12) return;
        const id=attr(node,"id"),box=attr(node,"viewBox")?.trim().split(/[ ,]+/).map(Number);
        if (!castId.test(id) || cast.has(id) || box?.length!==4 || !box.every(Number.isFinite) || box[2]<=0 || box[3]<=0) return;
        const markup=serializeOuter(node);
        if (markup.length>6000 || /(?:href=|url\s*\(|<text\b)/i.test(markup) || /\sid=/.test(markup.slice(markup.indexOf(">")+1))) return;
        cast.set(id,{box,markup});
      });
    }
  }
  return cast;
}

export function reuseDrawings(files,html,carryStage=false) {
  if (typeof html!=="string" || html.length>40000) return html;
  const stage=carryStage && files.get("scenes/1.json")?.includes("#cast-stage");
  if (!stage && !html.includes("#cast-")) return html;
  const used=new Set(),local=new Set();
  let insert;
  visit(html,node=>{
    if (insert==null && node.tagName==="svg" && attr(node,"viewBox") && node.sourceCodeLocation?.endTag) {
      insert=node.sourceCodeLocation.startTag.endOffset;
    }
    if (node.tagName==="symbol") local.add(attr(node,"id"));
    if (node.tagName!=="use") return;
    const href=attr(node,"href");
    if (href?.startsWith("#") && castId.test(href.slice(1))) used.add(href.slice(1));
  },true);
  // A first-shot cast-stage is an opt-in, fixed background. Materialize it
  // below new foreground objects on each subsequent canvas in this run.
  const cast=castLibrary(files);
  let background="";
  if (stage && insert!=null && cast.has("cast-stage") && !used.has("cast-stage") && !local.has("cast-stage")) {
    used.add("cast-stage");
    background='<use href="#cast-stage" width="100%" height="100%"/>';
  }
  const missing=[...used].filter(id=>!local.has(id));
  if (!missing.length) return html;
  const definitions=missing.map(id=>{
    if (!cast.has(id)) throw new Error("Unknown reusable drawing #"+id+". Define it in a local SVG symbol first.");
    return cast.get(id).markup;
  });
  // The complete fragment still passes the standard scene sanitizer, motion
  // validation and size limits before any write takes place.
  const defs="<defs>"+definitions.join("")+"</defs>";
  if (insert!=null) return html.slice(0,insert)+defs+background+html.slice(insert);
  return '<svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">'+defs+'</svg>'+html;
}

export function handoffContext(files,frame) {
  const cast=[...castLibrary(files)].map(([id,{box}])=>({id,viewBox:box}));
  const finalPose=(frame?.tracks || []).slice(-12).map(({target,to})=>[target,to]);
  const uses=[];
  if (frame?.html?.includes("#cast-")) visit(frame.html,node=>{
    if (node.tagName!=="use" || uses.length>=10 || !attr(node,"href")?.startsWith("#cast-")) return;
    uses.push(Object.fromEntries(["href","x","y","width","height","transform"].map(k=>[k,attr(node,k)?.slice(0,80)])));
  });
  return JSON.stringify({cast,previousUses:uses,previousEndTracks:finalPose});
}
