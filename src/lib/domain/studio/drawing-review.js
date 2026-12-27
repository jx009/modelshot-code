import {parseFragment,serializeOuter} from "parse5";
import {createHash} from "node:crypto";
import {graphicSignature,movesGeometry,sceneMotionIssue} from "../../video/shot-composition.js";
import {canvasSize} from "./animation-templates.js";
import {text,widthOf} from "../../video/style-scenes/stage.js";

// Only visual direction failures are recoverable this way. Invalid markup,
// bad track targets, timing, permissions and size limits remain hard errors.
export class DrawingIssue extends Error {
  constructor(shot,reason,candidate,repeated=false) {
    super("Scene "+shot.index+" "+reason+" Redraw just this shot with original SVG and tracks. Follow imagePlan.subject and animation.");
    this.issue={index:shot.index,...(candidate?{candidate,repeated}:{})};
  }
}

const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
const omitted=new Set(["text","title","desc","defs","symbol","mask","clipPath","marker","pattern"]);
const shapes=new Set(["rect","path","line","ellipse","circle","polyline","polygon","use"]);
const geometry=new Set(["x","y","x1","x2","y1","y2","r","rx","ry","cx","cy","width","height","d","points"]);
const space=s=>s.trim().replace(/[\s,]+/g," ");
const pose=frame=>Object.entries(frame || {}).filter(([k])=>k!=="opacity").sort(([a],[b])=>a.localeCompare(b));
const digest=value=>createHash("sha256").update(value).digest("base64url");

// Compare geometry and its motion. Reuse compact references for shared
// symbols and parent transforms instead of expanding them at every leaf.
function profile(part,subject) {
  const root=parseFragment(part.html);
  const defs=new Map(),layers=[],motion=new Map();
  for (const track of part.tracks || []) {
    if (!movesGeometry(track)) continue;
    if (!motion.has(track.target)) motion.set(track.target,[]);
    motion.get(track.target).push([pose(track.from),pose(track.to)]);
  }
  let annotated=false,animatedSubject=false;
  const nodes=[root];
  while (nodes.length) {
    const node=nodes.pop(),id=attr(node,"id");
    if (id) defs.set("#"+id,node);
    if (attr(node,"data-subject")!=null) annotated=true;
    for (const child of node.childNodes || []) nodes.push(child);
  }
  const symbols=new Map();
  function reference(href) {
    if (!defs.has(href)) return href;
    if (!symbols.has(href)) symbols.set(href,digest(serializeOuter(defs.get(href))
      .replace(/\s(?:id|fill|stroke|class|data-subject)="[^"]*"/g,"").replace(/<text\b[^>]*>[\s\S]*?<\/text>/g,"")));
    return symbols.get(href);
  }
  const stack=[[root,"",false,false]];
  while (stack.length) {
    let [node,poseKey,moving,marked]=stack.pop();
    const tag=node.tagName;
    if (omitted.has(tag) || attr(node,"hidden")!=null || attr(node,"display")==="none" || attr(node,"visibility")==="hidden" ||
        /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attr(node,"style") || "")) continue;
    const transform=attr(node,"transform");
    const id=attr(node,"id"),classes=attr(node,"class") || "";
    const selectors=[...(id?["#"+id]:[]),...classes.split(/\s+/).filter(Boolean).map(c=>"."+c)];
    const actions=selectors.map(key=>motion.get(key)).filter(Boolean);
    if (transform || actions.length) poseKey=digest(JSON.stringify([poseKey,transform && space(transform),actions]));
    moving ||= actions.length>0;
    marked ||= !!subject && attr(node,"data-subject")?.trim()===subject;
    if (shapes.has(tag)) {
      const href=attr(node,"href");
      if (href==="#cast-stage") continue;
      const coords=node.attrs.filter(a=>geometry.has(a.name)).map(a=>[a.name,space(a.value)]).sort();
      layers.push([tag,coords,poseKey,href && reference(href)]);
      if (marked && moving) animatedSubject=true;
    }
    for (const child of node.childNodes || []) stack.push([child,poseKey,moving,marked]);
  }
  return {key:layers.length?digest(JSON.stringify(layers)):null,annotated,animatedSubject};
}

export function distinctDrawings(previous) {
  const drawings=new Map(),legacy=new Map(),nearby=new Map();
  for (const [part,index] of previous) {
    if (!part?.html) continue;
    if (part.drawingKey) drawings.set(part.drawingKey,index);
    else {
      const signature=graphicSignature(part);
      if (signature) legacy.set(digest(signature),index);
      nearby.set(index,{part});
    }
  }
  return (part,shot,subject)=>{
    const {index}=shot;
    const current=profile(part,subject);
    const key=current.key || digest(graphicSignature(part));
    let repeat=drawings.get(key);
    if (!repeat && legacy.size) repeat=legacy.get(digest(graphicSignature(part)));
    // Old clips have no stored geometry key. Bound the extra parsing even
    // when an unfinished long project resumes on a different worker.
    for (let distance=1;!repeat && current.key && distance<=3;distance++) {
      for (const i of [index-distance,index+distance]) {
        const prior=nearby.get(i);
        if (!prior) continue;
        prior.profile ??= profile(prior.part);
        if (key===prior.profile.key) {repeat=i;break;}
      }
    }
    if (!repeat) drawings.set(key,index);
    return {...current,key,repeat};
  };
}

export function inspectDrawing(part,shot,targets,distinct,score,directed=false) {
  const subject=directed && !part.sceneAnchor && shot.imagePlan?.subject?.trim?.();
  const {key,repeat,annotated,animatedSubject}=distinct(part,shot,subject);
  const problem=sceneMotionIssue(part,shot.duration,targets) ||
    (repeat && "duplicates scene "+repeat+". Changing labels is insufficient.") ||
    (subject && annotated && !animatedSubject &&
      "must place data-subject with the exact planned subject on a visible moving illustration.");
  if (!problem) {
    // Metadata alone cannot prove the artwork. Sample an unmarked but valid
    // drawing during normal frame review without spending a redraw on a tag.
    if (subject && !annotated) part.needsVisualReview=true;
    part.drawingKey=key;
    return;
  }
  const {html,css,tracks}=part;
  const candidate={index:shot.index,html,css,tracks,...(Array.isArray(score)?{score}:{})};
  throw new DrawingIssue(shot,problem,JSON.stringify(candidate).length<=64000?candidate:null,!!repeat);
}

// A rejected design-only call has no pixels to retain. In this last-resort
// case use approved copy only, never drawing instructions or gallery artwork.
export function emergencyCaption(shot,session,template) {
  const phrase=[shot.focusPhrase,shot.narration,shot.title].find(v=>typeof v==="string" && v.trim());
  if (!phrase || session.direction?.noText) return null;
  const color=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  const ink=color(template?.palette?.ink,"#202331");
  const paper=color(template?.palette?.paper,"#f8f6f1");
  const accent=color(session.design?.color,color(template?.palette?.accent,"#d44e27"));
  const [w,h]=canvasSize(shot.camera?.source || session.promptRatio);
  const width=960,height=width*h/w;
  const copy=phrase.trim().replace(/\s+/g," ");
  const letters=[...copy];
  const excerpt=letters.length>56?letters.slice(0,55).join("")+"…":copy;
  const words=excerpt.match(/.{1,14}/gu) || [];
  const y=height*.5-(words.length-1)*32;
  const lines=words.map((v,i)=>text(width/2,y+i*64,v,49,ink,800,"middle")).join("");
  const half=Math.min(380,Math.max(...words.map(v=>widthOf(v)*23),36));
  const rule=y+(words.length-1)*64+24;
  return {index:shot.index,css:"",
    html:'<svg data-backdrop="local" viewBox="0 0 960 '+height+'" width="100%" height="100%"><rect width="100%" height="100%" fill="'+paper+'"/>'+
      '<g id="phrase">'+lines+'</g><path id="rule" d="M'+(480-half)+' '+rule+'h'+(2*half)+'" stroke="'+accent+'" stroke-width="5" pathLength="1" stroke-dasharray="1"/></svg>',
    tracks:[{target:"#phrase",start:0,duration:shot.duration*.32,from:{y:18,opacity:.2},to:{y:0,opacity:1}},
      {target:"#rule",start:shot.duration*.2,duration:shot.duration*.63,from:{strokeDashoffset:1},to:{strokeDashoffset:0}}]};
}
