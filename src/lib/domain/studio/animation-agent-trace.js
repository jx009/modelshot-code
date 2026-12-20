// Tool arguments, generated source, provider errors and user text must never
// flow into the admin trace. Persist only known names and fixed categories.
const tools=new Set(["read_scene","write_scene","repair_scene","write_film","confirm_script","write_story",
  "plan_narration","write_narration","review_narration","stage_narration","suggest_copy",
  "read_svg","read_file","write_file","write_svg","write_score","edit_file","contract_check","complete",
  "set_duration","search_icon","search_photos","report_error","ask_user_question","web_research"]);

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
const issueCode=value=>issues.find(([pattern])=>pattern.test(value))?.[1] || "validation";

export function dispatchTrace(run,worker) {
  return {source:worker?"worker":run.tokenUsage?.background?"fallback":"page",
    retry:run.tokenUsage?.retryAttempts || 0,waitMs:Math.max(0,Date.now()-run.updatedAt.getTime())};
}

export function resultTrace(dispatch,reply,outcome,usage) {
  const trace={...dispatch};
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
        else if (info?.ok===false) item.issue=issueCode(info.error);
      } catch { /* non-JSON tool output */ }
    }
    return item;
  });
  if (outcome.names.includes("web_research")) trace.calls.push({name:"web_research"});
  if (outcome.problem) trace.issue=issueCode(outcome.problem);
  if (outcome.contextOnly) trace.context=true;
  if (usage.stalled) trace.stalled=usage.stalled;
  if (outcome.status==="running" && usage.visualRecovery) trace.next=usage.visualRecovery.draft?"repair":"focus";
  return trace;
}
