import {auditEvidence,checkedParagraph,copyField,planWriting,requireWriting as check,verifyNumbers} from "./writing-brief.js";
import {sourceText,spokenSeconds} from "../../video/manuscript.js";
import {chapterTimes} from "../../video/film-pacing.js";
import {narrationFits,soundFlags} from "../../video/animation-director.js";
import {directSpec,artDirection,sceneBrief,SPEC_FILE} from "../../video/film-spec.js";
import {arrangement} from "../../video/film-score.js";
import {chapterGuide,bindGuide} from "../../video/film-guide.js";
import {sourceNumbers} from "../../video/storyboard-review.js";
import {compositionFor} from "../../video/shot-composition.js";
import {planSeconds,validFilmSeconds,TIMELINE_SLOTS} from "../../video/shot-plan.js";
import {checkCoverage,editorialScope} from "../../video/film-scope.js";

export const pendingScript=call=>["confirm_script","plan_narration","review_narration"].includes(call?.function?.name);

export function writingStart(raw,source,options) {
  return {stage:"plan",input:{raw,...(source?{source}:{}),...options}};
}
export function replanWriting(plan) {
  const {input}=plan.writing;
  return {draft:true,scenes:[],orientation:plan.orientation,writing:{stage:"plan",input}};
}
// Keep only what the editor needs in the conversation. Submission and
// rewrites always reload the authoritative private draft from spec.json.
export function scriptCard(plan) {
  if (!plan.writing) return plan;
  const {stage,meta,review,input}=plan.writing;
  return {...plan,writing:{stage,meta,review,limit:input?.limit}};
}

export function approveWriting(plan) {
  if (plan.writing?.stage!=="approval") return plan;
  // Neither extracted evidence nor the original paste goes into art direction.
  // Keep raw input on the private owner record for future comparisons.
  const {meta,review,input}=plan.writing;
  const approved={...plan,writing:{stage:"board",meta,review,...(!input.source && plan.manuscript?{original:input.raw}:{})}};
  // Never ask the illustrator to restore a discarded idea from an old outline.
  if (plan.story && (plan.scenes.at(-1)?.beat!==plan.story.beats.length || plan.scenes.some((row,i)=>{
    const prior=plan.scenes[i-1]?.beat || 0;
    return !row.beat || (row.beat!==prior && row.beat!==prior+1);
  }))) delete approved.story;
  return approved;
}

function resolveSound(sound,settings,manual) {
  if (!sound) return {};
  const next={...sound};
  const disable=(key,value)=>{if (!manual?.includes(key)) next[key]=value;};
  if ((settings.mute || settings.noVoice) && next.voice.mode!=="upload") disable("voice",{mode:"off"});
  if ((settings.mute || settings.noMusic) && next.music==="original") disable("music","off");
  if (settings.mute || settings.noEffects) disable("effects",false);
  if (settings.noCaptions) disable("captions","off");
  return soundFlags(next);
}

function validateCopy(plan,rows,ctx,partial=false) {
  const {story,manuscript,writing}=plan;
  check(Array.isArray(rows) && rows.length && rows.length<=TIMELINE_SLOTS,"Supply spoken paragraphs within the film capacity.");
  let beat=0;
  const paragraphs=rows.map(row=>{
    check(Number.isInteger(row?.beat) && row.beat>=1 && story.beats[row.beat-1] && (row.beat===beat || row.beat===beat+1),
      "Use consecutive beat numbers in the approved order.");
    beat=row.beat;
    const text=copyField(row.text,writing.input.limit,"spoken paragraph");
    if (manuscript) verifyNumbers(manuscript,manuscript.citations[beat-1],text);
    const sources=sourceNumbers(row.sources,ctx.sourceCount);
    return {beat,text,...(sources.length?{sources}:{})};
  });
  if (!partial) check(beat===story.beats.length,"Finish all ideas or continue with more=true.");
  const remaining=story.beats.length-beat;
  if (ctx.voiced) check(paragraphs.length+remaining<=ctx.voiceInputs,"Combine paragraphs to fit available voice tracks.");
  if (writing.meta.settings.count) check(partial?paragraphs.length+remaining<=writing.meta.settings.count:
    paragraphs.length===writing.meta.settings.count,"Meet the requested shot count, or ask to adjust the constraint.");
  const duration=paragraphs.reduce((sum,row)=>sum+spokenSeconds(row.text),0);
  if (ctx.flexible) check(validFilmSeconds(Math.round((duration+remaining)*1000)/1000),"Condense the copy to fit the render capacity.");
  if (!ctx.flexible) {
    const reserved=partial?Math.max(1,remaining,(writing.meta.settings.count || 0)-paragraphs.length):0;
    const times=chapterTimes(paragraphs.map(p=>({narration:p.text})),ctx.seconds-reserved*.5);
    check(times.every((s,i)=>s.duration>=.5 && (!ctx.voiced || narrationFits(paragraphs[i].text,s.duration))),
      "Shorten the draft at natural speed to fit the author's fixed duration.");
  }
  return paragraphs;
}

function reviewCopy(plan,args,ctx) {
  const {paragraphs,facts}=plan.writing;
  check(Array.isArray(args.changes) && Array.isArray(args.checks),"Return changes and checks, even when empty.");
  const changes=new Map();
  for (const item of args.changes) {
    check(Number.isInteger(item.beat) && plan.story.beats[item.beat-1] && !changes.has(item.beat)
      && Array.isArray(item.paragraphs) && item.paragraphs.length,"Replace each affected idea once. Keep all of its substance.");
    changes.set(item.beat,{reason:copyField(item.reason,180,"reason"),paragraphs:item.paragraphs});
  }
  const edited=[];
  for (const [i] of plan.story.beats.entries()) {
    const original=paragraphs.filter(p=>p.beat===i+1);
    const update=changes.get(i+1);
    if (update) {
      for (const text of update.paragraphs) edited.push(original.find(p=>p.text===text) || {text,beat:i+1});
    } else edited.push(...original);
  }
  // A reviewer may recover facts the planner missed, including figures
  // absent from the initial outline. Rebind them to the actual source first.
  const restored=new Set();
  let manuscript=plan.manuscript;
  if (args.restored?.length) {
    check(manuscript && Array.isArray(args.restored),"Only manuscripts have source passages.");
    const citations=manuscript.citations.map(parts=>parts.slice());
    for (const row of args.restored) {
      const paragraph=checkedParagraph(edited,row);
      check(Number.isInteger(row.part) && manuscript.parts[row.part-1],"Identify the original passage for the restored detail.");
      const parts=citations[paragraph.beat-1];
      if (!parts.includes(row.part)) parts.push(row.part);
      restored.add(row.part);
    }
    const omissions=manuscript.editorial.omissions.map(row=>({...row,parts:row.parts.filter(n=>!restored.has(n))})).filter(row=>row.parts.length);
    manuscript={...manuscript,citations,editorial:{...manuscript.editorial,omissions}};
  }
  const revised=validateCopy({...plan,manuscript},edited,ctx);
  auditEvidence(facts,revised,args.checks);
  for (const row of args.restored || []) {
    const p=revised[row.paragraph-1];
    p.sourceParts=[...new Set([...(p.sourceParts || []),row.part])];
  }
  for (const row of args.references || []) {
    const p=Number.isInteger(row.paragraph) && revised[row.paragraph-1];
    const sources=sourceNumbers(row.sources,ctx.sourceCount);
    check(p && sources.length,"Cite a supplied web source by number for the correct paragraph.");
    p.sources=sources;
  }
  const coverage=Array.isArray(args.coverage)?args.coverage.filter(s=>typeof s==="string" && s.length<=80).slice(0,20):[];
  return {revised,manuscript,review:{...(coverage.length?{coverage}:{}),note:copyField(args.note,300,"review summary"),checked:facts.length,
    changes:[...changes].map(([beat,{reason}])=>({beat,reason}))}};
}

function proposal(plan,paragraphs,review,ctx) {
  const {meta,input}=plan.writing;
  const exact=meta.method==="verbatim";
  if (!plan.manuscript) {
    const scope=editorialScope([{role:"user",text:meta.brief},...ctx.followups.map(text=>({role:"user",text}))],ctx.hasMaterial);
    if (scope.dynasticSurvey || scope.survey && review?.coverage?.length) checkCoverage(scope,review?.coverage,paragraphs.map(p=>p.text));
  }
  const scenes=paragraphs.map(({text,beat,sources,sourceParts},i)=>{
    const idea=plan.story?.beats[beat-1];
    const title=idea?.point || text.trim() || meta.title;
    return {title:Array.from(title).slice(0,36).join(""),description:idea?.proof || Array.from(title).slice(0,150).join(""),
      narration:text,duration:spokenSeconds(text),transition:"cut",...(beat?{beat}:{}),...(sources?{sources}:{}),
      ...(exact?{sourcePart:i+1,verbatim:true,phraseTiming:"verbatim"}:
        plan.manuscript?{sourceParts:sourceParts || plan.manuscript.citations[beat-1]}:{})};
  });
  if (!ctx.flexible) {
    const times=chapterTimes(scenes,ctx.seconds);
    scenes.forEach((s,i)=>{s.duration=times[i].duration;});
  }
  check(validFilmSeconds(planSeconds(scenes)) && scenes.every(s=>s.duration>=.5 && (!ctx.voiced || narrationFits(s.narration,s.duration))),
    "The copy must fit the available duration at a natural pace.");
  const base={title:meta.title,style:meta.style,scenes,audience:meta.audience,delivery:meta.voice,
    autoDuration:ctx.flexible,writing:{stage:"approval",meta,review,input},...(plan.story?{story:plan.story}:{}),
    ...(plan.manuscript?{manuscript:plan.manuscript}:{})};
  const result=directSpec(base,{summary:meta.intent,purpose:meta.intent,language:meta.language,genre:meta.genre,scenes},
    {ratio:ctx.ratio,voiceover:ctx.voiced,styleId:ctx.styleId});
  if (exact) for (const scene of result.scenes) scene.phraseTiming="verbatim";
  result.arrangement=arrangement(null,meta.genre,scenes.length,{identity:ctx.sessionId,subject:meta.title,scenes});
  return result;
}

function stageBoard(plan,args,ctx) {
  const {writing}=plan,first=writing.next || 1;
  check(Array.isArray(args.scenes) && args.scenes.length && first+args.scenes.length-1<=plan.scenes.length,"Supply a consecutive batch of remaining shots.");
  const scenes=plan.scenes.slice();
  for (const [i,row] of args.scenes.entries()) {
    check(row.number===first+i,"Continue at paragraph "+first+" in order.");
    const prior=scenes[row.number-1];
    const description=copyField(row.visualSummary,500,"visual action");
    const animation=copyField(row.animation,320,"motion");
    const {layout,imagePlan,acceptance}=sceneBrief(row);
    const focus=typeof row.focusPhrase==="string" && row.focusPhrase.length<=80 && prior.narration.includes(row.focusPhrase)?row.focusPhrase:"";
    const composition=prior.composition && prior.composition!=="auto"?prior.composition:compositionFor({...prior,description,composition:row.composition});
    const handoff=prior.handoff || (typeof row.handoff==="string"?row.handoff.slice(0,100).replace(/[\uD800-\uDBFF]$/u,""):"");
    check(handoff.trim(),"Describe the transition to the next shot or the closing pose.");
    scenes[row.number-1]={...prior,description:prior.authorVisual?prior.description:description,
      animation,layout,imagePlan,acceptance,composition,handoff,...(focus?{focusPhrase:focus}:{})};
  }
  const staged={...plan,scenes};
  if (first===1) {
    staged.style=plan.style || copyField(args.style,500,"coherent art style");
    const design=artDirection(args.visualDirection,staged.style);
    if (Object.hasOwn(plan,"originalDirection") || plan.styleId && plan.styleId!=="custom") {
      design.colors=plan.visualDirection.colors;
      design.theme=plan.visualDirection.theme;
    }
    staged.visualDirection=design;
    if (Array.isArray(args.acceptanceChecklist)) staged.acceptanceChecklist=args.acceptanceChecklist.filter(x=>typeof x==="string").slice(0,8).map(x=>x.slice(0,160));
    staged.arrangement=arrangement({...args.audioPlan,...(ctx.sound?.scoreStyle?{style:ctx.sound.scoreStyle}:{})},
      plan.genre,scenes.length,{identity:ctx.sessionId,subject:plan.title,scenes});
    const guide=!ctx.noText && chapterGuide(args.guide,scenes,plan.genre==="history");
    if (guide) {
      const {background:paper,text:ink,accent}=design.colors;
      staged.guide={...guide,paper,ink,accent};
      bindGuide(staged);
    }
  }
  const next=first+args.scenes.length;
  const done=next>scenes.length;
  staged.writing={...writing,stage:done?"done":"board",next:done?undefined:next};
  return staged;
}

// The normal operation, lease and settlement code owns every model request.
// This reducer performs no I/O, and commits only validated checkpoints.
export function applyNarration(plan,turn,args,ctx) {
  const {writing}=plan;
  const {input}=writing;
  const out={status:"running",errorCode:null,names:[turn],changes:new Map(),results:[],planned:true,usagePatch:{}};
  let next,final;
  if (turn==="plan_narration") {
    const {meta,source,story,facts}=planWriting(input,args,ctx,ctx.followups);
    const sound=resolveSound(ctx.sound,meta.settings,input.manual);
    const flexible=input.flexible && !meta.settings.seconds;
    const seconds=meta.settings.seconds || input.seconds;
    Object.assign(out.usagePatch,sound,{flexible,autoApprove:!source && ctx.autoApprove,
      researchPending:!!(!source && input.research && !ctx.research),storyPass:true});
    out.brief=meta.brief || meta.title;
    out.title=meta.title;
    ctx={...ctx,flexible,seconds,voiced:sound.nativeVoice ?? ctx.voiced};
    if (!flexible) out.duration=seconds;
    next={draft:true,scenes:[],writing:{input,meta,facts,stage:"write",paragraphs:[]},manuscript:source,story};
    out.note=meta.intent;
    if (meta.method==="verbatim") {
      final=proposal(next,source.parts.map(part=>({text:sourceText(source,part)})),null,ctx);
    } else if (!source && !ctx.voiced && sound.sound?.captions==="off" && sound.sound.voice.mode==="off") {
      // A silent animation with no on-screen copy has no spoken draft.
      next={draft:true,scenes:[]};
      out.usagePatch.storyPass=false;
      out.usagePatch.manuscriptChannel=null;
    } else if (!source && input.quick && !input.research && args.quick?.length) {
      next.writing.paragraphs=validateCopy(next,args.quick,ctx);
      next.writing.stage="review";
    }
  } else if (turn==="write_narration") {
    check(typeof args.more==="boolean" && Array.isArray(args.paragraphs) && args.paragraphs.length,"Write at least one new paragraph and set more.");
    const prior=writing.paragraphs;
    const paragraphs=validateCopy(plan,[...prior,...args.paragraphs],ctx,args.more);
    check(!prior.length || prior.at(-1).text!==paragraphs[prior.length].text,"Do not replay the last saved paragraph.");
    next={...plan,writing:{...writing,paragraphs,stage:args.more?"write":"review"}};
  } else if (turn==="review_narration") {
    const {revised,manuscript,review}=reviewCopy(plan,args,ctx);
    final=proposal({...plan,manuscript},revised,review,ctx);
  } else if (turn==="stage_narration") {
    next=stageBoard(plan,args,ctx);
    if (next.writing.stage==="done") Object.assign(out.usagePatch,{voicePending:!!ctx.voiceLead,manuscriptChannel:null});
  } else throw new Error("Unknown writing stage.");
  if (final) {
    out.planned=false;
    out.status="waiting_input";
    out.question={kind:"script",plan:final,text:final.writing.review?.note || final.premise,options:[],voiceSteps:ctx.voiced?final.scenes.length:0};
  } else out.changes.set(SPEC_FILE,JSON.stringify(next));
  out.usagePatch.writingStage=final?"approval":next.writing?.stage || null;
  out.usagePatch.writingProblem=null;
  return out;
}

// Only this turn's tool may advance the checkpoint. Invalid responses are
// metered and repaired by the existing bounded retry loop, with no partial save.
export function narrationResult(plan,turn,reply,ctx,parseArgs) {
  const calls=reply.message.tool_calls || [];
  const expected=turn.tools[0].function.name;
  const out={status:"running",errorCode:null,names:[expected],changes:new Map(),results:[]};
  const answer=(call,body)=>({role:"tool",tool_call_id:call.id,content:JSON.stringify(body)});
  try {
    check(!reply.truncated,"Response truncated. Send a shorter complete call.");
    const name=calls[0]?.function?.name;
    check(calls.length===1 && turn.tools.some(t=>t.function.name===name),"Return exactly one "+expected+" tool call.");
    const args=parseArgs(calls[0].function.arguments);
    check(args,"Return complete JSON arguments.");
    if (name==="ask_user_question") {
      const text=copyField(args.question,500,"a clarification question");
      const options=Array.isArray(args.options)?args.options.filter(s=>typeof s==="string" && s.length<=80).slice(0,6):[];
      return {...out,status:"waiting_input",names:[name],question:{kind:"question",text,options},usagePatch:{writingProblem:null}};
    }
    const result=applyNarration(plan,name,args,ctx);
    if (!result.question) result.results.push(answer(calls[0],{ok:true}));
    return result;
  } catch (error) {
    const problem=error instanceof TypeError?"Check all required fields and arrays for "+expected+".":error.message.slice(0,300);
    return {...out,problem,usagePatch:{writingProblem:problem},results:calls.map(call=>answer(call,{ok:false,error:problem}))};
  }
}
