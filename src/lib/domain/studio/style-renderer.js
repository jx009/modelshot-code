import {hasSceneProgram,renderStyleScene} from "../../video/style-scenes/index.js";
import {actionClock} from "../../video/storyboard-review.js";
import {shotCaptions} from "../../video/animation-director.js";
import {checkScene} from "./animation-checks.js";
import {canvasSize} from "./animation-templates.js";
import {DrawingIssue,inspectDrawing} from "./drawing-review.js";

// Only expose a specialist for compositions actually supported by its geometry.
// Use the director's explicit composition, never infer a renderer from title words.
const compositions={
  map:["route"],network:["process","route","cutaway"],data:["data","compare"],
  layers:["cutaway","process"],interface:["process","macro"],cast:["character"],
  heritage:["timeline"],board:["process","cutaway"],motion:["route","process","cutaway"]
};
const actions={
  cast:["talk","point","react","walk","gap"],layers:["assemble","separate"],
  board:["triangle","compass"],motion:["city","field"]
};
// A fixed program draws the same picture for every film and only swaps its
// labels, which is the look of a style preview card. An open brief is always
// drawn by the illustrator. The programs stay for the preview cards and for a
// future fixed template, which opts in with session.fixedTemplate.
export function drawingProgram(template,session,scene) {
  if (!session?.fixedTemplate) return null;
  if (!hasSceneProgram(template) || session.direction?.noText || session.frameRef ||
      session.design?.subject || session.design?.color || session.visualTurn?.recovery?.quality) return null;
  const {id,renderer}=template;
  const types=compositions[renderer.family];
  if (!types || (scene?.composition && !types.includes(scene.composition))) return null;
  if (renderer.family==="heritage" && id!=="dynasty" ||
      renderer.family==="motion" && !["signal","tunnel"].includes(id) ||
      renderer.family==="board" && !["chalk","ruler","formula","ink","ocean"].includes(id)) return null;
  return {...renderer,id};
}

function supportsDesign({family,id},design) {
  const rows=design?.items;
  if (!Array.isArray(rows) || !rows.length || rows.length>6 || !rows.every(r=>typeof r?.label==="string" && r.label.trim())) return false;
  const action=design.action;
  if (actions[family] && !actions[family].includes(action)) return false;
  switch (family) {
    case "data": return rows.every(r=>Number.isFinite(r.value)) &&
      (id==="dial" || rows.length>=2 && rows.some(r=>r.value!==0));
    case "map": return rows.length>=2;
    case "heritage": return rows.length>=2;
    case "cast": return rows.length<=2 && (action!=="walk" || rows.length===1) && (action!=="gap" || id==="stick");
    case "network": return action==="exchange" || rows.length>=2;
    case "layers": return rows.length>=2 && rows.length<=4;
    case "board": return action==="triangle" || ["ruler","ocean"].includes(id);
    case "motion": return action===(id==="signal"?"field":"city");
    default: return true;
  }
}

export function composeStyle(template,design,scene,previous,session,captions) {
  const program=drawingProgram(template,session,scene);
  if (!program || !supportsDesign(program,design)) return null;
  const [width,height]=canvasSize(scene.camera?.source || session.promptRatio);
  return renderStyleScene(template,design,{
    width,height,index:scene.index,duration:scene.duration,top:!!scene.guide || captions==="top",
    previous:previous?.sceneAnchor,clock:actionClock(scene,width),
    phrases:scene.phraseCaptions?shotCaptions(scene,width):[]
  });
}

// Never silently discard an original illustration supplied next to stale design data.
export function shotIllustration(template,args,scene,prior,session,captions) {
  if (args.html?.includes?.("#cast-kit-")) throw new DrawingIssue(scene,"Preview symbols are unavailable.");
  if (!args.design || args.html?.trim?.()) return null;
  const rendered=composeStyle(template,args.design,scene,prior,session,captions);
  if (!rendered) throw new DrawingIssue(scene,"A design alone is not a drawing. Draw this shot yourself with html, css and tracks.");
  return rendered;
}

// Batch authoring and one-shot recovery use the exact same scene compiler.
// Validate a chapter before advancing its handoff. A truncated later chapter
// cannot invalidate a successful prefix or move a single audio boundary.
export function compileStyleBatch(args,shots,prior,session,plan,options) {
  if (!args.chapters.length || args.chapters.length>shots.length) throw new Error("Only supply unfinished chapters");
  const parts=[];
  for (const [i,chapter] of args.chapters.entries()) {
    const shot=shots[i];
    try {
      if (chapter?.index!==shot.index || shot.ready || shot.locked) throw new Error("Use consecutive unfinished shots");
      const template=Object.hasOwn(shot,"styleTemplate")?shot.styleTemplate:plan.styleTemplate;
      const part=shotIllustration(template,chapter,shot,parts.at(-1) || prior,session,plan.captions) ||
        {html:options.resolve(chapter,shot),css:chapter.css || "",tracks:chapter.tracks};
      const targets=checkScene(part,shot.duration,options.requireLabel,options.inspect);
      if (options.inspect) inspectDrawing(part,shot,targets,options.distinct,chapter.effects,session.directedArtwork);
      options.remember(part,shot);
      parts.push(part);
    } catch (error) {
      if (!parts.length || !options.onPartial) throw error;
      options.onPartial(error);
      break;
    }
  }
  return parts;
}

const directions={
  map:"Use real place names as labels in travel order. Use hub only for independent links from the first city. For a journey spanning shots repeat the full stop list, use advance and move focus forward. Use verified numeric latitude/longitude only when available. No invented borders, maritime paths or geocoding.",
  cast:"Keep the same one or two characters in stable left-to-right order. Use label for identity and note for a short spoken reaction. Choose talk, point, react or walk. Walk is a solo shot. Use gap only for a stick figure approaching a gap.",
  heritage:"Only for an actual historical timeline: ordered dates and events. Use parallel only for concurrent periods.",
  network:"For a topology, first item is the central system. Supply 2–4 connected components and short roles in a stable order. For a message exchange use action exchange, endpoints [left name, right name] and one item per actual message. Set item.direction to forward for left to right, return for right to left. Keep the same endpoints and full ordered message list across shots, and advance focus to the last message sent in each shot. The diagram retains earlier messages. Do not imply a reply that was not sent.",
  layers:"Supply 2–4 actual layers in top-down assembly order. Use assemble or separate. Name each part and its role.",
  interface:"List controls or terminal entries in a stable order. Focus selects the active control, note describes its outcome.",
  data:"Use only measured values in the approved material, in one common unit. For qualitative comparisons draw the two states yourself.",
  board:"Only for a right triangle (triangle) or, in ruler/ocean, a perpendicular bisector (compass).",
  motion:"Only city for a car in tunnel or field for a separating boundary in signal."
};
const variants={
  dial:"Only set range.min and range.max if the actual scale is known. Otherwise the renderer displays the reading without a gauge.",
  dynasty:"Use parallel for periods that coexist. Repeat the ordered event labels and move focus to preserve an existing timeline.",
  "night-map":"Use hub for direct connections from one airport and advance for a stop-by-stop route. Moving lights show the path of each connection.",
  comic:"Use talk, point and react for two recurring characters. Give each a short dialogue line and use phrase to cue it.",
  tunnel:"Use city only for a car following a model road. Draw all other subjects yourself.",
  signal:"Use field only for a separating boundary in a schematic without underlying measurements. Draw other subjects and measured waveforms yourself."
};
export function drawingInstructions(program) {
  return "Default to original SVG, css and tracks for every shot. Optional specialist for "+program.id+
    " only if it can depict the entire planned action: "+directions[program.family]+" "+(variants[program.id] || "")+
    " Use design alone in that case, with short factual labels, one-based focus and item.phrase timed to spokenBeats. "+
    "If the scene needs specific props, a setting, a different action or camera, omit design. Never use a diagram as decoration.";
}

export function drawingHandoff(part) {
  const anchor=part?.sceneAnchor;
  if (!anchor) return null;
  const {style,labels,mode,active,focus,exchange,mapFrame,streetZ,cast}=anchor;
  return JSON.stringify({style,labels,mode,
    ...(Number.isInteger(active)?{lastStop:active+1,coordinates:mapFrame}:{}),
    ...(Number.isInteger(focus)?{focus:focus+1}:{}),
    ...(Number.isFinite(streetZ)?{camera:"continues along the same road"}:{}),
    ...(cast?{characters:cast.map(character=>character.label)}:{}),
    ...(exchange?{endpoints:exchange.endpoints,directions:exchange.directions,throughMessage:exchange.focus+1}:{})});
}
