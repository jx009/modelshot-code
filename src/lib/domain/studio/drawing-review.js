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
    // Name the copied shot so the next attempt can be shown what to avoid.
    this.issue={index:shot.index,...(candidate?{candidate,repeated:!!repeated}:{}),...(Number.isInteger(repeated)?{duplicateOf:repeated}:{})};
  }
}

// The planner's subject is copied by hand into the drawing, so it comes back
// shortened, re-punctuated or in another case. Compare the words, not the bytes.
const plain=value=>(value || "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,"");
export function sameSubject(label,subject) {
  const a=plain(label),b=plain(subject);
  if (!a || !b) return false;
  if (a===b) return true;
  const [part,whole]=a.length<b.length?[a,b]:[b,a];
  return part.length>=(/\p{Script=Han}/u.test(part)?2:4) && whole.includes(part);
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
  let annotated=false,animatedSubject=false,animatedLabel=false;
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
  const stack=[[root,"",false,false,false]];
  while (stack.length) {
    let [node,poseKey,moving,marked,labelled]=stack.pop();
    const tag=node.tagName;
    if (omitted.has(tag) || attr(node,"hidden")!=null || attr(node,"display")==="none" || attr(node,"visibility")==="hidden" ||
        /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attr(node,"style") || "")) continue;
    const transform=attr(node,"transform");
    const id=attr(node,"id"),classes=attr(node,"class") || "";
    const selectors=[...(id?["#"+id]:[]),...classes.split(/\s+/).filter(Boolean).map(c=>"."+c)];
    const actions=selectors.map(key=>motion.get(key)).filter(Boolean);
    if (transform || actions.length) poseKey=digest(JSON.stringify([poseKey,transform && space(transform),actions]));
    moving ||= actions.length>0;
    const label=attr(node,"data-subject")?.trim();
    labelled ||= !!label;
    marked ||= !!subject && !!label && sameSubject(label,subject);
    if (shapes.has(tag)) {
      const href=attr(node,"href");
      if (href==="#cast-stage") continue;
      const coords=node.attrs.filter(a=>geometry.has(a.name)).map(a=>[a.name,space(a.value)]).sort();
      layers.push([tag,coords,poseKey,href && reference(href)]);
      if (marked && moving) animatedSubject=true;
      if (labelled && moving) animatedLabel=true;
    }
    for (const child of node.childNodes || []) stack.push([child,poseKey,moving,marked,labelled]);
  }
  return {key:layers.length?digest(JSON.stringify(layers)):null,annotated,animatedSubject,animatedLabel};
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
  const {key,repeat,annotated,animatedSubject,animatedLabel}=distinct(part,shot,subject);
  // Only a mark left on something that never moves shows the subject was not
  // staged. A moving illustration under a reworded mark is the model naming
  // its own subject, which the frame review can judge from the pixels.
  const problem=sceneMotionIssue(part,shot.duration,targets) ||
    (repeat && "duplicates scene "+repeat+". Changing labels is insufficient.") ||
    (subject && annotated && !animatedSubject && !animatedLabel &&
      "must place data-subject with the planned subject on a visible moving illustration.");
  if (!problem) {
    // Metadata alone cannot prove the artwork. Sample an unmarked or
    // differently marked but valid drawing during normal frame review
    // without spending a redraw on a tag.
    if (subject && !animatedSubject) part.needsVisualReview=true;
    part.drawingKey=key;
    return;
  }
  const {html,css,tracks}=part;
  const candidate={index:shot.index,html,css,tracks,...(Array.isArray(score)?{score}:{})};
  throw new DrawingIssue(shot,problem,JSON.stringify(candidate).length<=64000?candidate:null,repeat || false);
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

// A film without on-screen words, or a shot with no copy at all, still needs
// something to play so that the rest of the film can be finished. Draw a
// wordless mark in the approved colors. It is always flagged for a redraw.
export function emergencyPlate(shot,session,template) {
  const color=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  const ink=color(template?.palette?.ink,"#202331");
  const paper=color(template?.palette?.paper,"#f8f6f1");
  const accent=color(session.design?.color,color(template?.palette?.accent,"#d44e27"));
  const [w,h]=canvasSize(shot.camera?.source || session.promptRatio);
  const width=960,height=width*h/w,cx=width/2,cy=height/2,r=Math.min(width,height)*.22;
  return {index:shot.index,css:"",
    html:'<svg data-backdrop="local" viewBox="0 0 960 '+height+'" width="100%" height="100%"><rect width="100%" height="100%" fill="'+paper+'"/>'+
      '<circle id="ring" cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+accent+'" stroke-width="6" pathLength="1" stroke-dasharray="1"/>'+
      '<g id="mark"><circle cx="'+cx+'" cy="'+cy+'" r="'+r*.18+'" fill="'+ink+'"/></g></svg>',
    tracks:[{target:"#mark",start:0,duration:shot.duration*.32,from:{y:14,opacity:.2},to:{y:0,opacity:1}},
      {target:"#ring",start:shot.duration*.12,duration:shot.duration*.7,from:{strokeDashoffset:1},to:{strokeDashoffset:0}}]};
}
