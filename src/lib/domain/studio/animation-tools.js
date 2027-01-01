import {scoreStyleIds} from "../../video/score-styles.js";
import {storyRoles} from "../../video/film-story.js";
import {compositions} from "../../video/shot-composition.js";
import { instruments } from "../../video/animation-score.js";

// 新 HTML 工程先规划 spec，再编排连续动作或修改单镜。旧版保留 index.html。
const string = { type: "string" }, number = { type: "number" };
const array = items => ({ type: "array", items });
const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const tool = (name, description, properties = {}, required) => ({ type: "function", function: { name, description, parameters: object(properties, required) } });
export const photoSearch = tool("search_photos", "Find stock photography for the user to select in Media. Use a short non-sensitive English subject. Never send personal details, brand secrets or text from supplied files.", { query: string });
const question = tool("ask_user_question", "Ask one precise question, optionally with short choices. Wait for the reply.", { question: string, options: array(string) }, ["question"]);
const report = tool("report_error", "Stop when the request cannot be fulfilled.", { error: string });
// Local paths share a 24-unit grid and need no network, fonts or external sprite.
const icons = [
  ["chart growth data 增长 数据", "M3 3V21H21M6 15L11 9L15 12L21 5M16 5H21V10"],
  ["arrow right next 箭头 下一步", "M2 12H22M14 4L22 12L14 20"],
  ["check success 完成 成功", "M3 12L9 18L21 5"],
  ["clock time 时间 时钟", "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2M12 6V12L17 15"],
  ["pin map location 地图 定位", "M12 22Q4 15 4 10A8 8 0 0 1 20 10Q20 15 12 22ZM12 7A3 3 0 1 0 12 13A3 3 0 1 0 12 7"],
  ["product package box 产品 包裹", "M2 7L12 2L22 7V17L12 22L2 17ZM2 7L12 12L22 7M12 12V22M7 5L17 10"],
  ["bag shopping retail 购物 商店", "M4 8H20L21 21H3ZM8 11V6A4 4 0 0 1 16 6V11"],
  ["person user 用户 人物", "M12 2A4 4 0 1 0 12 10A4 4 0 1 0 12 2M3 21C3 10 21 10 21 21Z"],
  ["heart like favorite 爱心 收藏", "M12 21L3 12C-2 5 7 0 12 7C17 0 26 5 21 12Z"],
  ["star rating 星星 评分", "M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z"],
  ["book study education 书本 教育", "M12 6Q8 3 2 4V19Q8 18 12 21Q16 18 22 19V4Q16 3 12 6V21"],
  ["light idea bulb 灯泡 创意", "M9 18V16C0 7 9 2 12 2S24 7 15 16V18ZM10 22H14"],
  ["phone mobile 手机", "M6 2H18V22H6ZM10 19H14"],
  ["camera photo 相机 图片", "M2 7H7L9 4H15L17 7H22V20H2ZM12 9A4 4 0 1 0 12 17A4 4 0 1 0 12 9"],
  ["leaf nature green 叶子 自然", "M5 19Q0 5 21 3Q20 23 5 19ZM2 22L15 9"],
  ["energy lightning power 闪电 能量", "M14 2L4 14H11L10 22L20 10H13Z"],
];
export function searchIcons(query) {
  if (typeof query !== "string") return [];
  const terms = query.trim().slice(0, 80).toLowerCase().split(/\s+/).filter(Boolean);
  return icons.filter(([name]) => terms.some(term => name.includes(term))).slice(0, 4)
    .map(([name, d]) => ({ name: name.split(" ")[0], d }));
}
const iconSearch = tool("search_icon", "Find local outline icon paths. Query a short keyword like chart, arrow, check, clock, pin, product, bag, person, heart, star, book, idea, phone, camera, leaf or energy. Use returned d on an inline SVG path with viewBox 0 0 24 24, fill none and a visible stroke.", { query: string });
const shared = [
  question, report, iconSearch,
  tool("contract_check", "Check the current work for missing scenes or invalid animation structure."),
  tool("complete", "Finish after successful checks. Include a short summary.", { message: string }),
];
const duration = tool("set_duration", "Set the total duration in whole seconds.", { duration: number });
const edit = tool("edit_file", "Replace a unique exact substring in the current file, keeping unrelated content unchanged.", { before: string, after: string });
export const repairSvgTool = tool("repair_svg", "Fix only the unsaved SVG draft. Replace one to eight unique exact fragments in order. Preserve all other geometry, animation and sound.", {
  edits:{type:"array",minItems:1,maxItems:8,items:object({before:string,after:string})}
});
const frame = object({ x: number, y: number, scale: number, rotate: number, opacity: number, strokeDashoffset: number }, []);
const track = object({ target: string, start: number, duration: number, from: frame, to: frame,
  ease: { type: "string", enum: ["linear", "inOut", "out", "in"] },
  stagger: { type: "number", minimum: 0, description: "Delay per matched element in DOM order, in seconds. End all elements inside the scene." },
}, ["target", "start", "duration", "from", "to"]);
const coverage={type:"array",minItems:2,items:{type:"string",maxLength:80},description:"For surveys, short distinct names of the major periods or branches taught, copied verbatim from the spoken lines or silent actions. No shot numbers."};
const outline=tool("write_story","Plan the full requested subject before dividing it into shots. Each beat needs a new idea and a visible demonstration.",{
  question:string,takeaway:string,thread:{type:"string",description:"What connects the whole film, such as a timeline, comparison, process or recurring example."},
  beats:array(object({role:{type:"string",enum:storyRoles},point:string,proof:string,
    line:{type:"string",description:"Spoken draft in the audience language, up to 400 characters. Empty for silent beats."}}))
});
const script = tool("confirm_script", "Propose spec.json for approval, at least 0.5 seconds per scene. Include style, titles, visual action, and duration in seconds. Use fractional seconds. Only fixed-length briefs must total the specified duration. Add concise narration for captions and voiceover, plus a transition to each scene. Wait for approval.", {
  more:{type:"boolean",description:"Only when the storyboard needs another batch. Supply only new shots. Set false for the last batch."},
  title: string, style: string,templateId:string,summary:string,purpose:string,language:string,genre:string,
  visualDirection:object({
    styleName:string,theme:string,colors:object({background:string,text:string,subText:string,accent:string,accent2:string}),
    font:string,background:string,typography:string,layout:string,motion:string
  }),
  acceptanceChecklist:{type:"array",maxItems:8,items:string},notes:{type:"array",maxItems:6,items:string},
  guide:object({
    ink:string,accent:string,paper:string,
    points:{type:"array",minItems:2,maxItems:12,items:object({
      chapter:{type:"integer",minimum:1},label:string,phrase:string
    })}
  }),
  audioPlan:object({
    style:{type:"string",enum:scoreStyleIds,description:"Instrumentation and rhythm suited to the subject."},
    peakPhrase:{type:"string",maxLength:80,description:"Short verbatim excerpt from the climax shot scriptText. Empty for unspoken action."},
    mood:{type:"string",enum:["history","clear","gentle","pulse"]},
    bpm:{type:"integer",minimum:60,maximum:132},
    motif:{type:"array",minItems:4,maxItems:8,items:{type:"integer",minimum:0,maximum:4},description:"Recurring pentatonic scale degrees."},
    climax:{type:"integer",minimum:1,description:"Chapter containing the narrative climax, counted from 1."}
  }),
  premise: { type:"string", description:"In the audience's language, the central question and takeaway. Max 160 characters." },
  audience: { type:"string", description:"Intended viewer in the user's language. Max 60 characters." },
  delivery: { type:"string", description:"One consistent vocal performance direction, without spoken text, max 140 characters." },
  voice: { type:"string", description:"Best matching native voice ID from the supplied roster; empty if unavailable." }, scenes: array(object({ title:string,visualSummary:string,durationSec:number,scriptText:string,
    beat:{type:"integer",minimum:1,description:"One-based editorial beat when an outline is provided. Multiple shots can share a beat."},
    focusPhrase:{type:"string",description:"Short verbatim phrase in scriptText on which the key visual event should occur."},
    layout:string,animation:string,imagePlan:object({subject:string,note:string}),
    acceptance:{type:"array",maxItems:4,items:string},
    intent:{type:"string",description:"What new idea this shot demonstrates, in the audience language. Not dialogue or code. Up to 120 characters."},
    handoff:{type:"string",description:"Last pose and visual element carried into the next shot, in the audience language, up to 100 characters."},
    sources:{type:"array",items:{type:"integer",minimum:1,maximum:6},maxItems:6,description:"Optional one-based citations into the supplied research source list. Omit when not supported."},
    composition:{type:"string",enum:compositions.map(([id])=>id),description:"Pick a shot composition appropriate to the explanation and vary it across the film."},
    transition: { type: "string", enum: ["cut", "fade", "slide"] } }, ["title","visualSummary","durationSec","scriptText","layout","animation","acceptance"])),
}, ["title","style","summary","purpose","language","visualDirection","scenes","acceptanceChecklist"]);
// Each writing turn has its own output contract. Only the director sees
// drawing fields. Only the intake planner can mark parts of the raw input.
const id={type:"integer",minimum:1};
const paragraph=object({beat:id,text:string,sources:array(id)},["beat","text"]);
const outlineFields=outline.function.parameters.properties;
const {role,point,proof}=outlineFields.beats.items.properties;
const idea={role,point,proof,facts:array(object({
  blocks:array(id),meaning:string,kind:{type:"string",enum:["fact","experience","claim","estimate","comparison","example","qualification","definition","reason"]}
}))};
const planning=tool("plan_narration","Interpret the input and plan the substance of the spoken script.",{
  kind:{type:"string",enum:["topic","source","mixed"]},
  instructions:array(object({block:id,text:string})),
  treatment:{type:"string",enum:["create","adapt","expand","digest","polish","verbatim"]},
  basis:string,title:string,intent:string,audience:string,voice:string,language:string,genre:string,templateId:string,
  controls:object({duration:string,shots:string,mute:string,noMusic:string,noVoice:string,noEffects:string,noCaptions:string},[]),
  seconds:number,count:id,question:string,takeaway:string,thread:string,
  beats:array(object(idea)),
  omissions:array(object({blocks:array(id),reason:string})),quick:array(paragraph),
  more:{type:"boolean",description:"Only when the remaining source blocks require another planning batch."}
},["kind","instructions","treatment","basis","title","intent","audience","voice","language","genre","beats","omissions"]);
// Offered only when the author's text holds a timed storyboard.
function storyboardPlanning(settled) {
  const {name,description,parameters}=planning.function;
  return tool(name,description,{...parameters.properties,...(settled?{treatment:{type:"string",enum:["verbatim"]}}:{}),
    storyboard:{type:"string",enum:["visual","spoken","none"],description:"What the marked lines are: pictures to show, words to say, or neither."},
    cues:{...array(object({cue:id,block:id})),description:"For verbatim only. For every storyboard cue in order, the source block where its narration begins."},
    beats:array(object({...idea,cue:{...id,description:"The first storyboard cue shown during this idea."}},Object.keys(idea)))
  },[...parameters.required,"storyboard"]);
}
const writing=tool("write_narration","Write continuous spoken paragraphs. No design fields.",{
  paragraphs:array(paragraph),more:{type:"boolean"}
});
const review=tool("review_narration","Review and correct the spoken draft against its sources. Return only changed ideas and checks.",{
  changes:array(object({beat:id,paragraphs:array(string),reason:string})),
  restored:{type:"array",description:"Additional source passages for callbacks or restored details. For each give its source part and a short exact quote from the corrected narration. The final paragraph number is optional.",items:object({part:id,paragraph:id,excerpt:string},["part","excerpt"])},
  references:array(object({paragraph:id,sources:array(id)})),
  checks:array(object({facts:array(id),paragraph:id,excerpt:string},["facts","excerpt"])),note:string,coverage:array(string)
},["changes","checks","note"]);
const board=script.function.parameters.properties;
const drawing=board.scenes.items.properties;
const storyboard=tool("stage_narration","Illustrate approved paragraphs in order. The application binds words, timing and identity.",{
  style:string,visualDirection:board.visualDirection,audioPlan:board.audioPlan,guide:board.guide,acceptanceChecklist:board.acceptanceChecklist,
  scenes:array(object({number:id,visualSummary:string,layout:string,animation:string,composition:drawing.composition,
    focusPhrase:string,acceptance:drawing.acceptance,handoff:string,imagePlan:drawing.imagePlan},["number","visualSummary","animation","handoff"]))
},["scenes"]);
export function writingTools(stage,focus,timed=false,settled=false) {
  const planner=timed?storyboardPlanning(settled):settled && stage==="plan"?
    tool("plan_narration",planning.function.description,{...planning.function.parameters.properties,
      treatment:{type:"string",enum:["verbatim"]}},planning.function.parameters.required):planning;
  // For repairs the server knows the destination. Don't ask the model to
  // reconstruct stable fields, paragraph offsets or continuation flags.
  if (focus && stage==="plan") {
    const fields=planner.function.parameters.properties;
    return [tool("plan_narration","Return only new or corrected fields. Continue with appendBeats or appendOmissions, or correct one idea via replaceBeat.",
      {...fields,appendBeats:fields.beats,appendOmissions:fields.omissions,replaceBeat:object({number:id,beat:fields.beats.items})},[])];
  }
  if (focus && stage==="write") return [tool("write_narration","Write one spoken paragraph for idea "+focus.beat+".",
    {text:string,sources:array(id)},["text"])];
  if (focus?.reviewBeats && stage==="review") return [tool("review_narration","Verify the listed ideas only. Quote the final words of each idea. Never give paragraph numbers.",
    {ideas:array(object({beat:id,paragraphs:array(string),reason:string,checks:array(object({facts:array(id),excerpt:string})),
      restored:array(object({part:id,excerpt:string}))},["beat","checks"]))})];
  if (focus && stage==="review") return [tool("review_narration","Verify only idea "+focus.reviewBeat+". Quote its final words. Use a unique excerpt instead of a paragraph number.",
    {paragraphs:array(string),reason:string,checks:array(object({facts:array(id),excerpt:string})),
      restored:array(object({part:id,excerpt:string}))},["checks"])];
  if (focus && stage==="board") return [tool("stage_narration","Direct only approved paragraph "+focus.number+".",
    {style:string,visualSummary:string,animation:string,handoff:string},[...(focus.needsStyle?["style"]:[]),"visualSummary","animation","handoff"])];
  if (stage==="plan") return [planner,question];
  return [{write:writing,review,board:storyboard}[stage]];
}
const score = { type: "array", maxItems: 64,
  description: "Original audio cues timed to the shot in local seconds. MIDI note 60=C4, endNote for glides. Use [] for intentional silence.",
  items: object({ sound: { type: "string", enum: instruments }, start: number, duration: number,
    note: { type: "number", minimum: 28, maximum: 96 }, endNote: number, gain: { type: "number", minimum: .01, maximum: 1 },
  }, ["sound", "start", "duration"]),
};
const film = tool("write_film", "Animate the approved spec on one shared stage. First call supplies the whole SVG and CSS and optional initial poses. Subsequent calls supply chapters only. Target unique #ids. Only send changed destination properties. The editor carries the remaining properties across all cuts. Chapter times are local seconds. Use phrase instead of start for a spoken cue (one-based, duration defaults to the phrase length).", {
  html:string,css:string,initial:array(object({target:string,values:frame})),
  chapters:array(object({index:{type:"integer",minimum:1},
    moves:array(object({target:string,start:number,duration:number,phrase:{type:"integer",minimum:1},
      onFocus:{type:"boolean",description:"Use the full actionClock.focus time window instead of a start or phrase number for the decisive move."},
      to:frame,ease:track.properties.ease},["target","to"])),effects:score
  },["index","moves"]))
},["chapters"]);
export const repairSceneTool = tool("repair_scene", "Fix only the current rejected draft. Each edit replaces one unique literal in html or css. Supply tracks or score only to replace that entire list. The server validates the complete result again.", {
  index: {type:"integer", minimum:1},
  edits: {type:"array",maxItems:8,items:object({field:{type:"string",enum:["html","css"]},before:string,after:string})},
  tracks:array(track),score
}, ["index"]);
const sceneTools = audio => [
  tool("read_scene", "Read one scene by its 1-based number.", { index: { type: "integer" } }),
  tool("write_scene", "Create or replace one scene by 1-based index. HTML fragment, local CSS and motion tracks and optional audio score. Use a simple #id or .class per target. Times relative to scene in seconds. x/y in px, rotate in degrees. No scripts, outside URLs, feTurbulence, feDisplacementMap or CSS animations. Avoid overlapping keyframes on the same property.", { index: { type: "integer" }, html: string, css: string, tracks: array(track), ...audio }),
];

// Only advertise the structured form on eligible drawing turns. Old projects,
// bespoke stages, vector editors and precise frame edits keep their old schemas.
const design=object({
  heading:{type:"string",maxLength:32},kicker:{type:"string",maxLength:36},
  unit:{type:"string",maxLength:10},focus:{type:"integer",minimum:1,maximum:6},
  action:{type:"string",enum:["reveal","advance","hub","walk","talk","point","react","assemble","separate","triangle","compass","gap","city","field","parallel","exchange"]},
  endpoints:{type:"array",minItems:2,maxItems:2,items:{type:"string",maxLength:18}},
  range:object({min:number,max:number}),
  items:{type:"array",minItems:1,maxItems:6,items:object({
    label:{type:"string",maxLength:18},note:{type:"string",maxLength:32},
    value:number,lon:number,lat:number,phrase:{type:"integer",minimum:1},
    direction:{type:"string",enum:["forward","return"]},
    motif:{type:"string",enum:["person","place","document","object"]}
  },["label"])}
},["heading","items"]);
export function sceneProgramTools(tools) {
  const fields={index:{type:"integer",minimum:1},design,html:string,css:string,tracks:array(track)};
  return tools.map(entry=>{
    const {name,parameters}=entry.function;
    if (name==="write_film") return tool(name,"Draw each approved shot with its own html, css and tracks. Use design only for a matching supported diagram or action. Never mix both forms in a chapter.",
      {chapters:array(object({...fields,effects:score},["index"]))});
    if (name==="write_scene") return tool(name,"Draw this shot's approved subject and action with original html, css and tracks. Only substitute design for an explicitly supported diagram or action.",
      {...fields,...(parameters.properties.score?{score}:{})},["index"]);
    return entry;
  });
}
const legacy = [tool("read_file", "Read index.html."), tool("write_file", "Replace the entire index.html.", { path: string, content: string }), edit, duration];
// Only surveys need coverage terms. A multi-batch script supplies them
// on completion, unless its outline already records the terms.
function surveyTool(base) {
  const {name,description,parameters}=base.function;
  const required=base===outline?[...parameters.required,"coverage"]:parameters.required;
  return tool(name,description,{...parameters.properties,coverage},required);
}

function manuscriptTool(base) {
  const result=structuredClone(base);
  const scene=result.function.parameters.properties.scenes.items;
  scene.properties.sourcePart={type:"integer",minimum:1,description:"Absolute manuscript part number, in order."};
  scene.required.push("sourcePart");
  scene.properties.scriptText={type:"string",description:"Empty for locked parts. Otherwise the optimized narration of this part."};
  result.function.description="Stage the supplied manuscript in source order. The server fills locked text and sets the clock. Wait for review.";
  return result;
}

// The planner identifies the evidence to carry into the narration. The
// storyboard writer can develop it over multiple shots and multiple calls.
function editorialTool(level) {
  const methods=level==="auto"?["adapt","expand","digest","verbatim","polish"]:["adapt","digest"];
  const {question,takeaway,thread,beats}=outline.function.parameters.properties;
  const {role,point,proof}=beats.items.properties;
  const part={type:"integer",minimum:1};
  return tool("write_story","Plan an adaptation of the entire source. Do not draft the finished narration yet.",{
    treatment:{type:"string",enum:methods},
    intent:{type:"string",maxLength:180,description:"Short public description of what to preserve and how to tell the story, in the user's language."},
    basis:{type:"string",maxLength:180,description:"Exact wording from the user's request for a short digest or verbatim reading. Empty otherwise."},
    question,takeaway,thread,
    beats:array(object({role,point,proof,details:{type:"array",minItems:1,items:object({part,
      phrase:{type:"string",minLength:1,maxLength:80,description:"Specific fact or qualification to speak literally in the target language. One or more per retained source passage."}
    })}})),
    omissions:array(object({parts:{type:"array",minItems:1,items:part},reason:{type:"string",maxLength:120}}))
  });
}

export function animationTools(kind, mode, autoSound = false, sharedStage = false, outlining = false, subjectScope, manuscript = false) {
  const audio = autoSound ? { score } : {};
  const soundTools = autoSound ? [tool("write_score", "Replace only the score for one finished shot (1-based, SVG is 1). Leave artwork intact.", { index: { type: "integer" }, score })] : [];
  if (kind === "svg") return [...shared, ...soundTools, tool("read_svg", "Read animation.svg."), tool("write_svg",
    "Save one standalone SMIL SVG. Select musicStyle to automatically arrange the separate soundtrack.",
    {content:string,...audio,...(autoSound?{musicStyle:{type:"string",enum:scoreStyleIds}}:{})},
    autoSound?["content","score"]:["content"]), edit, duration];
  if (mode === "legacy") return [...shared, ...legacy];
  const planner=mode==="plan" && outlining?outline:script;
  if (mode==="plan" && subjectScope?.adaptation) {
    if (outlining) return [editorialTool(subjectScope.adaptation),question,report];
    const result=structuredClone(script);
    result.function.description="Write the full spoken script against the editorial plan, with as many shots per idea as needed. The server sets the clock. Wait for review.";
    result.function.parameters.properties.scenes.items.required.push("beat");
    return [result,question,report];
  }
  const proposal=subjectScope?.survey?surveyTool(planner):planner;
  if (mode === "plan") return [manuscript ? manuscriptTool(proposal) : proposal, question, report];
  return [...shared, ...soundTools, ...(sharedStage?[film]:[]), ...sceneTools(audio), proposal];
}
