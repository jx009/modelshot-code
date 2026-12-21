import {hasSceneProgram,renderStyleScene} from "../../video/style-scenes/index.js";
import {actionClock} from "../../video/storyboard-review.js";
import {shotCaptions} from "../../video/animation-director.js";
import {graphicSignature,sceneMotionIssue} from "../../video/shot-composition.js";
import {checkScene} from "./animation-checks.js";
import {canvasSize} from "./animation-templates.js";

export function drawingProgram(template,session) {
  if (!hasSceneProgram(template) || session.direction?.noText || session.frameRef ||
      session.design?.subject || session.design?.color) return null;
  return {...template.renderer,id:template.id};
}
export function composeStyle(template,design,scene,previous,session,captions) {
  if (!drawingProgram(template,session)) return null;
  const [width,height]=canvasSize(scene.camera?.source || session.promptRatio);
  const part=renderStyleScene(template,design,{
    width,height,index:scene.index,duration:scene.duration,top:!!scene.guide || captions==="top",
    previous:previous?.sceneAnchor,clock:actionClock(scene,width),
    phrases:scene.phraseCaptions?shotCaptions(scene,width):[]
  });
  if (!part) throw new Error(design?.action==="exchange"?
    "Supply two distinct endpoints and a direction for each message, or use original artwork.":
    "Supply short subject labels from this approved shot or use original artwork.");
  return part;
}

// Reusing a stage with new evidence is intentional. Check the same geometry
// and motion in both authoring paths. Original drawings keep the existing
// rule, while a template may reuse its geometry for different in-scene facts.
export function distinctDrawings(previous) {
  const stages=new Map();
  function add(part,index,check) {
    if (!part?.html) return;
    const details=Array.isArray(part.sceneAnchor?.details)?JSON.stringify(part.sceneAnchor.details):null;
    const html=details==null?part.html:part.html.replace(/<text\b[^>]* data-style-heading=""[^>]*>[^<]*<\/text>/g,"");
    const graphic=graphicSignature({...part,html});
    if (!graphic) return;
    const variants=stages.get(graphic) || [];
    const repeat=check && variants.find(row=>!details || !row.details || row.details===details);
    if (repeat) throw new Error(`Scene ${index} duplicates scene ${repeat.index}. Show a different visual action or new evidence on the stage.`);
    variants.push({index,details});
    stages.set(graphic,variants);
  }
  for (const [part,index] of previous) add(part,index,false);
  return (part,index)=>add(part,index,true);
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
      const part=chapter.design?composeStyle(template,chapter.design,shot,parts.at(-1) || prior,session,plan.captions):
        {html:chapter.html,css:chapter.css || "",tracks:chapter.tracks};
      if (!part) throw new Error("Use write_scene for this artwork");
      const targets=checkScene(part,shot.duration,options.requireLabel,options.inspect);
      if (options.inspect) {
        const problem=sceneMotionIssue(part,shot.duration,targets);
        if (problem) throw new Error(problem);
        options.distinct?.(part,shot.index);
      }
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
  heritage:"For an era axis supply ordered date labels and short event notes. Reuse the same list while shifting focus. Use action parallel only for concurrent periods. For an archive give 2–4 clues and what each proves. Identify a clue's motif as person, place, document or object (clock). For a landscape or object give one named subject and a detail.",
  network:"For a topology, first item is the central system. Supply 2–4 connected components and short roles in a stable order. For a message exchange use action exchange, endpoints [left name, right name] and one item per actual message. Set item.direction to forward for left to right, return for right to left. Keep the same endpoints and full ordered message list across shots, and advance focus to the last message sent in each shot. The diagram retains earlier messages. Do not imply a reply that was not sent.",
  layers:"Supply 2–4 actual layers in top-down assembly order. Use assemble or separate. Name each part and its role.",
  interface:"List controls or terminal entries in a stable order. Focus selects the active control, note describes its outcome.",
  data:"Only supply value for known observations stated in the approved material with one common unit. No estimated values for an illustration. Keep order for a trend. With no measurements, give qualitative labels and notes instead.",
  board:"Give short terms and the corresponding steps or reasoning as notes. Keep the same earlier steps and add the next one. Use triangle for right triangles or compass for perpendicular bisectors in ruler or ocean. Use a custom drawing when a symbolic illustration cannot show a specific construction.",
  motion:"Give one to three short keywords and the intended takeaway in a note, timed to the spoken beat. For tunnel use city when following a car. For signal use field for a schematic separating two groups. Never represent sample dots as observations.",
  editorial:"Supply a short headline followed by the actual evidence as label and note pairs.",
  orbit:"Name the orbiting subject and its observed change. Use a custom drawing for other physical systems."
};
const variants={
  dial:"Only set range.min and range.max if the actual scale is known. Otherwise the renderer displays the reading without a gauge.",
  dynasty:"Use parallel for periods that coexist. Repeat the ordered event labels and move focus to preserve an existing timeline.",
  "night-map":"Use hub for direct connections from one airport and advance for a stop-by-stop route. Moving lights show the path of each connection.",
  comic:"Use talk, point and react for two recurring characters. Give each a short dialogue line and use phrase to cue it.",
  tunnel:"Choose city only for a car following a model road and its surroundings. Other scenes use an abstract forward flight. For a different concrete subject draw an original scene.",
  signal:"Choose field to illustrate a separating boundary in a schematic without underlying measurements. For signal propagation, use the default waveform. Draw an original scene if the source provides actual time-series measurements."
};
export function drawingInstructions(program) {
  return "Use the built-in "+program.family+" scene renderer. Supply design data for each shot. Keep only approved facts. "+
    "Use brief on-screen copy in the audience language. Map item.phrase to the matching one-based spokenBeats entry and set one-based focus. "+
    "Keep stable subjects in the same order. Vary the visible action. "+directions[program.family]+" "+(variants[program.id] || "")+
    " The server draws and animates the geometry, labels, characters and camera. Do not include SVG, CSS or tracks alongside design. "+
    "If the shot requires a different subject, custom geometry or an unsupported action, omit design and supply your own complete html, css and tracks for this shot in the selected visual style. Use local SVG with numeric from/to tracks and no scripts or external resources.";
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
