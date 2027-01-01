import {drawingFailures,isolatedDrawingStrategy,lostAttempts,stepAttempts} from "./animation-recovery.js";
import {svgStrategy} from "./animation-svg-turn.js";

// Tool arguments, generated source, provider errors and user text must never
// flow into the admin trace. Persist only known names and fixed categories.
const tools=new Set(["read_scene","write_scene","repair_scene","write_film","confirm_script","write_story",
  "plan_narration","write_narration","review_narration","stage_narration","suggest_copy",
  "read_svg","read_file","write_file","write_svg","repair_svg","write_score","edit_file","contract_check","complete",
  "set_duration","search_icon","search_photos","report_error","ask_user_question","web_research"]);

// Historical runs stored a short private explanation in writingProblem.
// Classify it here too, so neither the UI nor the admin log needs the text.
const writingIssues=[
  [/^Response truncated\. Send a shorter complete call/i,"script_length"],
  [/^Return exactly one (?:plan|write|review|stage)_narration tool|^Check all required fields and arrays for .*_narration|^Return changes and checks/i,"script_format"],
  [/^Paragraph \d+: visualSummary has \d/i,"board_summary_long"],[/^Paragraph \d+: visualSummary/i,"board_summary"],
  [/^Paragraph \d+: animation has \d/i,"board_animation_long"],[/^Paragraph \d+: animation/i,"board_animation"],
  [/^Paragraph \d+: handoff has \d/i,"board_handoff_long"],[/^Paragraph \d+: handoff/i,"board_handoff"],
  [/^Style has \d/i,"board_style_long"],[/^Style is missing/i,"board_style"],[/^Start at paragraph/i,"board_order"],
  [/^Continue at paragraph|^Supply a consecutive batch of remaining shots|^Supply coherent art style/i,"script_board"],
  [/unsupported numbers|figures against cited|figures and qualifications/i,"script_numbers"],
  [/missing facts|fact IDs|fact and paragraph|revised narration|source blocks|missing blocks|original passage|verified by this excerpt/i,"script_evidence"],
  [/spoken paragraph|new paragraph|consecutive beat|saved paragraph|finish all ideas|requested shot count/i,"script_paragraphs"],
  [/adjust the voice or duration|natural speed|natural pace|voice tracks|available voice clips|render capacity|length constraint/i,"script_duration"],
];
export function writingIssue(problem) {
  return typeof problem==="string" ? writingIssues.find(([pattern])=>pattern.test(problem))?.[1] : undefined;
}
// One reply can fail several checks. The feedback names all of them, and so
// does the trace. Anchored patterns describe a whole reply, not one part.
const partIssues=writingIssues.filter(([pattern])=>!pattern.source.startsWith("^"));
const writingParts=problem=>typeof problem==="string" ? partIssues.filter(([pattern])=>pattern.test(problem)).map(([,code])=>code) : [];
// What a rejected write contained, and what a reply held, as counts only.
const faults=new Set(["empty","replayed","text","order"]);
const shapeKeys=["paragraphs","numbered","first","ideas","changes","checks","restored","beats","facts","scenes"];
function replyCounts(shape) {
  const counts={};
  for (const key of shapeKeys) if (Number.isSafeInteger(shape?.[key]) && shape[key]>=0 && shape[key]<=9999) counts[key]=shape[key];
  return counts;
}

const issues=[
  [/No drawing submitted/i,"no_drawing"],
  [/truncated/i,"truncated"],[/JSON arguments/i,"arguments"],[/draft fragment|draft correction|rejected draft/i,"patch"],
  [/outside scene duration|stagger/i,"timing"],[/overlapping/i,"overlap"],[/duplicate element/i,"duplicate_id"],
  [/target/i,"target"],[/tracks|keyframes|easing|opacity|motion|animate/i,"motion"],
  [/duplicates scene/i,"duplicate_scene"],[/label|keyword/i,"label"],[/brand|color/i,"palette"],
  [/score|music|audio/i,"audio"],[/illustration|empty scene|graphic/i,"art"],
  [/selected shot|selected visual|locked|only scene|remaining selected|before finishing/i,"scope"],
  [/cast-|shared stage|symbol/i,"continuity"],[/CSS|element|attribute|reference|HTML|SVG/i,"markup"],
  [/script|beat|narration|outline/i,"script"],
];
// A standalone SVG has no shot range. In particular the SMIL check also
// ends in "before finishing", which used to hide the actual failure.
const svgIssues=[
  [/^Add visible artwork and SMIL/,"svg_motion"],
  [/^No SVG submitted|^Resolve errors and write/,"svg_missing"],
  [/^Unsupported SVG element|^Unsupported element/,"svg_element"],
  [/^Unsupported (animated )?attribute|^Missing attributeName/,"svg_attribute"],
  [/^Only local #id|^External resources/,"svg_resource"],
  [/^The SVG root/,"svg_viewbox"],[/SMIL duration/,"svg_duration"],
  [/^SVG is too complex|^Too many nodes|^Expected 1–300000/,"svg_size"],
  [/^Expected a standalone SVG|^\d+:\d+:/,"svg_xml"],
  [/sound cues|known sound|sound layers/,"audio"],
];
const issueCode=value=>writingIssue(value) || issues.find(([pattern])=>pattern.test(value))?.[1] || "validation";

// What a rejected drawing was made of, as sizes and counts only. Without it
// the cause of a rejection can only be guessed from the saved result, which
// is by then a later, corrected drawing.
function drawingCounts(source) {
  if (typeof source!=="string" || source.length>200000) return undefined;
  try {
    const {html,css,tracks,design}=JSON.parse(source) || {};
    const count=pattern=>typeof html==="string"?(html.match(pattern) || []).length:0;
    const list=Array.isArray(tracks)?tracks:[];
    return {html:typeof html==="string"?html.length:0,css:typeof css==="string"?css.length:0,tracks:list.length,
      compoundTargets:list.filter(t=>typeof t?.target!=="string" || !/^[.#][A-Za-z_][\w-]*$/.test(t.target)).length,
      symbols:count(/<symbol\b/gi),uses:count(/<use\b/gi),castSymbols:count(/<symbol\b[^>]*\sid=["']cast-/gi),
      castOther:count(/<(?!symbol\b|use\b)[a-z]+\b[^>]*\sid=["']cast-/gi),castUses:count(/<use\b[^>]*href=["']#cast-/gi),
      ...(design?{design:true}:{})};
  } catch { return undefined; }
}

export function dispatchTrace(run,worker) {
  const usage=run.tokenUsage;
  const retry=usage?.visualRecovery ? drawingFailures(usage) : lostAttempts(usage) || stepAttempts(usage);
  return {source:worker?"worker":run.tokenUsage?.background?"fallback":"page",
    retry,waitMs:Math.max(0,Date.now()-run.updatedAt.getTime())};
}

export function resultTrace(dispatch,reply,outcome,usage) {
  const trace={...dispatch};
  const svg=dispatch.strategy?.startsWith("svg_") || outcome.names.some(name=>name.endsWith("_svg")) ||
    outcome.problem?.startsWith("Add visible artwork and SMIL");
  const classify=svg ? value=>svgIssues.find(([pattern])=>pattern.test(value))?.[1] || issueCode(value) : issueCode;
  trace.calls=(reply.message.tool_calls || []).slice(0,32).map((call,i)=>{
    const name=call.function?.name;
    const result=outcome.results[i]?.content;
    const item={name:tools.has(name)?name:"unknown"};
    if (["write_scene","repair_scene","read_scene","write_score"].includes(name)) {
      try {
        const index=JSON.parse(call.function.arguments)?.index;
        if (Number.isSafeInteger(index) && index>0) item.shot=index;
      } catch { /* handled by the tool validator */ }
    }
    if (reply.truncated || (!result && !outcome.question)) item.skipped=true;
    else if (result && result.length<=1500) {
      try {
        const info=JSON.parse(result);
        if (info?.skipped) item.skipped=true;
        else if (info?.ok===false) item.issue=classify(info.error);
      } catch { /* non-JSON tool output */ }
    }
    if (item.issue && ["write_scene","repair_scene"].includes(name)) item.drawing=drawingCounts(call.function?.arguments);
    return item;
  });
  if (outcome.names.includes("web_research")) trace.calls.push({name:"web_research"});
  if (outcome.problem) trace.issue=classify(outcome.problem);
  const parts=writingParts(outcome.problem);
  if (parts.length>1) trace.issues=parts;
  if (faults.has(outcome.fault)) trace.fault=outcome.fault;
  if (outcome.shape) trace.shape=replyCounts(outcome.shape);
  if (outcome.extended) trace.extended=true;
  if (outcome.visualFallback) trace.visualFallback=outcome.visualFallback;
  if (["length","duration","capacity","tracks","requested","draft","invalid"].includes(outcome.constraint)) {
    trace.constraint=outcome.constraint;
    trace.next="clarify";
  } else if (usage.capacityRepairs && trace.issue) trace.next="rebalance";
  if (outcome.contextOnly) trace.context=true;
  if (usage.stalled) trace.stalled=usage.stalled;
  if (outcome.status==="running" && usage.visualRecovery) {
    trace.next=isolatedDrawingStrategy(usage) || (usage.visualRecovery.draft?"repair":"focus");
  }
  if (outcome.status==="running" && usage.svgRecovery) trace.next=svgStrategy(usage.svgRecovery);
  return trace;
}
