import {parseFragment,serialize} from "parse5";
import {AppError} from "../../http.js";
import {authoredSize,checkScene} from "./animation-checks.js";

// Match the sandbox's tree walker, including repeated labels and mixed HTML/SVG.
// The client submits plain text, never selectors, HTML or executable fragments.
function labels(root) {
  const nodes=[];
  function visit(node) {
    if (nodes.length>=96 || ["title","defs","desc","style","script"].includes(node.tagName)) return;
    if (node.nodeName==="#text" && node.value.trim() && node.value.trim().length<=400) nodes.push(node);
    for (const child of node.childNodes || []) visit(child);
  }
  visit(root);
  return nodes;
}
export function sceneLabels(part) {
  if (part.pieces) return part.pieces.flatMap(sceneLabels).slice(0,96);
  return labels(parseFragment(part.html)).map(node=>node.value.trim());
}
export function editLabels(part,edits,duration) {
  if (part.pieces) {
    let start=0,used=0;
    const pieces=part.pieces.map(clip=>{
      const offset=start;start+=sceneLabels(clip).length;
      const changes=edits.filter(e=>e.slot>=offset && e.slot<start).map(e=>({...e,slot:e.slot-offset}));
      used+=changes.length;
      return changes.length?editLabels(clip,changes,clip.original):clip;
    });
    if (used!==edits.length) throw new AppError("ANIMATION_EDIT_CONFLICT",422);
    return {...part,pieces};
  }
  const root=parseFragment(part.html),nodes=labels(root);
  const used=new Set();
  for (const {slot,original,text} of edits) {
    const node=nodes[slot];
    if (used.has(slot) || !node || node.value.trim()!==original || !text.trim() || text.length>400) throw new AppError("ANIMATION_EDIT_CONFLICT",422);
    used.add(slot);
    node.value=node.value.replace(/\S[\s\S]*\S|\S/u,()=>text.trim());
  }
  const updated={...part,html:serialize(root)};
  try { checkScene(updated,duration); } catch {throw new AppError("ANIMATION_INVALID_FILE",422);}
  if (!part.vector && authoredSize(updated)>64000) throw new AppError("ANIMATION_INVALID_FILE",422);
  return updated;
}
