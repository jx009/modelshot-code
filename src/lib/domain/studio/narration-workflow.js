import {auditEvidence,checkedParagraph,copyField,DraftCapacityError,planWriting,requireWriting as check,untimedCopy,untimedSource,validCopy,WritingConstraint,WritingError} from "./writing-brief.js";
import {compactPhrase} from "./manuscript-plan.js";
import {chooseStyle} from "./style-direction.js";
import {STALL_THRESHOLD} from "./animation-recovery.js";
import {figureChecks} from "./narration-figures.js";
import {divide,MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT,prepareManuscript,sourceText,spokenSeconds} from "../../video/manuscript.js";
import {chapterTimes,readingTime} from "../../video/film-pacing.js";
import {alignCues,pictureNotes,plannedTimes,shareCues} from "../../video/script-cues.js";
import {narrationFits,soundFlags} from "../../video/animation-director.js";
import {directSpec,artDirection,sceneBrief,SPEC_FILE} from "../../video/film-spec.js";
import {arrangement} from "../../video/film-score.js";
import {chapterGuide,bindGuide} from "../../video/film-guide.js";
import {sourceNumbers} from "../../video/storyboard-review.js";
import {compositionFor} from "../../video/shot-composition.js";
import {HANDOFF_LIMIT,SHOT_TEXT_LIMIT} from "../../video/shot-plan.js";
import {MAX_FILM_SECONDS,planSeconds,validFilmSeconds,TIMELINE_SLOTS} from "../../video/shot-plan.js";

// A fixed length the author picked gives way to the words: the voice sets the
// clock. The writer is given a budget for each idea before it writes. Copy
// that still runs longer is kept and the film grows, instead of sending the
// whole draft back to be rewritten. An uploaded recording cannot grow.
const extendable=(stage,ctx)=>!ctx.flexible && !ctx.fixed && ctx.sound?.voice?.mode!=="upload" &&
  (stage==="review" || stage==="write");
import {recognizeTour} from "../../video/tour-scene.js";
import {applyLook,applyMatch,screenSummary,screensOf,screensPending,skipLook,spreadScreens,wantsMatch} from "./screen-reading.js";
import {applyRebuild,rebuildDone,rebuildProgress,startRebuild} from "./page-rebuild.js";

// 看图每一批最多试两次，配图最多试三次。再不行就跳过这一步，影片照常往下做。
const SCREEN_ATTEMPTS={look:2,match:3,rebuild:2};
// 分镜设计完以后，如果有值得重画的操作截图、渲染服务也开着，先把截图重画成页面，再开始配音和画图。
function afterBoard(plan,ctx) {
  const {screens,...writing}=plan.writing;
  const rebuild=ctx.canRebuild && screens?startRebuild(plan,screens):null;
  return rebuild?{...plan,writing:{...writing,screens,stage:"rebuild",rebuild}}:{...plan,writing:{...writing,stage:"done"}};
}
// 重画全部结束：只留下每张截图的结果，看图清单和中间稿不再需要。
function closeRebuild(plan) {
  const {screens:_,rebuild,...writing}=plan.writing;
  return {...plan,writing:{...writing,stage:"done",...(rebuild?.results?{rebuilt:rebuild.results}:{})}};
}
// 带了操作截图的项目，先把截图看一遍再开始写稿。
const firstStage=input=>screensPending(input?.screens)?"look":"plan";

export function pendingScript(call,question) {
  if (call) return ["confirm_script","plan_narration","review_narration","assign_screens"].includes(call.function?.name);
  // 配图多次失败时，服务端按顺序分配截图。此时只有已保存的待确认稿，没有模型调用等着回答。
  const writing=question?.plan?.writing;
  return question?.kind==="script" && question.tools?.includes("assign_screens") &&
    writing?.stage==="approval" && Array.isArray(writing.screens) && writing.screens.some(item=>item.used);
}

export function writingStart(raw,source,options) {
  const input={raw,...(source?{source:source.mode==="exact"?source:untimedSource(raw,source)}:{}),...options};
  return {stage:firstStage(input),input};
}
// "Read my script" with only a storyboard attached. Ask instead of inventing
// the words, then plan again with the answer as part of the author's input.
function missingManuscript({raw}) {
  return /\p{Script=Han}/u.test(raw)?{text:"你要求照原稿配音，但这里只有分镜说明，没有看到原稿。请把原稿发过来（2000 字以内），我会照着念。也可以让我按分镜写旁白。",options:["按分镜写旁白"]}
    :{text:"You asked for your script to be read, but I only found the storyboard. Send the script here (up to 2000 characters), or let me write the narration.",options:["Write it from the storyboard"]};
}
const leadIn=/^\s*(?:好的?[，,。\s]*)?(?:(?:这|以下|下面)就?是)?\s*(?:我的|视频|完整的?)?\s*(?:原稿|稿子|文稿|口播稿?|文案|正文|(?:here(?:['’]s| is) )?(?:the |my )?(?:script|manuscript))\s*(?:如下|在这里?)?\s*[:：]\s*/iu;
const declined=/(?:没有?|不用|不需要|无需?|找不到).{0,4}(?:稿|文案)|(?:你|AI|帮|替|给我|直接|自动|随便|分镜).{0,4}写|\bwrite (?:it|one|the)\b/iu;
export function supplyManuscript(plan,text) {
  const {input}=plan.writing,copy=text.replace(leadIn,"").trim();
  // The author was asked for exactly this, so nothing has to tell it apart
  // from the directions again. A short reply can still be a request. It goes
  // in front, where it can never be read as part of the last cue.
  const {source}=copy.length>=40 && !declined.test(copy.slice(0,30))?
    prepareManuscript({mode:"guided",level:"auto",name:"",locks:[],text:untimedCopy(input.raw,copy)},{limit:input.limit}):{};
  return {...plan,writing:{...plan.writing,input:{...input,...(source?{source,final:true}:{raw:copy+"\n\n"+input.raw}),supplied:text}}};
}
export function replanWriting(plan,resolution) {
  const input={...plan.writing.input};
  delete input.condense;
  delete input.autoTiming;
  delete input.keepWords;
  if (resolution==="automatic") Object.assign(input,{flexible:true,autoTiming:true});
  if (resolution==="verbatimAuto") Object.assign(input,{flexible:true,autoTiming:true,keepWords:true});
  if (resolution==="condense") {
    input.condense=true;
    if (input.source?.mode==="exact") input.source={...input.source,mode:"guided",level:"auto",locks:[]};
  }
  return {draft:true,scenes:[],orientation:plan.orientation,...(plan.styleTemplate?{styleTemplate:plan.styleTemplate}:{}),writing:{stage:firstStage(input),input}};
}
// Keep only what the editor needs in the conversation. Submission and
// rewrites always reload the authoritative private draft from spec.json.
export function scriptCard(plan) {
  if (!plan.writing) return plan;
  const {stage,meta,review,input}=plan.writing;
  // 确认页要知道每张截图用没用上，但看图得到的控件清单留在服务器。
  const screens=screenSummary(plan);
  return {...plan,writing:{stage,meta,review,limit:input?.limit,...(screens?{screens}:{})}};
}

export function approveWriting(plan) {
  if (plan.writing?.stage!=="approval") return plan;
  // Neither extracted evidence nor the original paste goes into art direction.
  // Keep raw input on the private owner record for future comparisons.
  const {meta,review,input}=plan.writing;
  // 重画页面要用到看图时记下的控件清单，所以带着走到那一步为止。
  const screens=plan.scenes.some(scene=>scene.replay && !scene.replay.off) && input.screens;
  const approved={...plan,writing:{stage:"board",meta,review,...(!input.source && plan.manuscript?{original:input.raw}:{}),...(screens?{screens}:{})}};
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

function capacity(ok,reason) {
  if (!ok) throw new DraftCapacityError(reason);
}

// A storyboard says what to show. Neither its times nor its staging may reach
// the voice, unless the author's manuscript uses the same words. A slogan that
// is both on screen and spoken is fine.
const staging=/镜头|画面|字幕|特写|[全中近远]景|俯拍|航拍|推[近进]|拉[远开]|平移|切[至到入换回]?|转场|定格|淡[入出]|慢动作|高亮|动画|\b(?:shot|close[- ]?up|zoom|pan|cut to|fade|camera|caption)/iu;
function spokenDirection(text,{cues},source) {
  const copy=compactPhrase(text),original=source?.text || "";
  for (const {at="",picture=""} of cues) {
    if (at.length>3 && /\d\D+\d/u.test(at) && text.includes(at) && !original.includes(at)) return at;
    const note=compactPhrase(picture);
    if (note.length>=10 && staging.test(picture) && copy.includes(note) && !compactPhrase(original).includes(note)) return picture.slice(0,40);
  }
}

function validateCopy(plan,rows,ctx,partial=false) {
  const {story,writing}=plan;
  check(Array.isArray(rows) && rows.length && rows.length<=TIMELINE_SLOTS,"Supply spoken paragraphs within the film capacity.");
  let beat=0;
  const paragraphs=rows.map((row,i)=>{
    check(Number.isInteger(row?.beat) && row.beat>=1 && story.beats[row.beat-1] && (row.beat===beat || row.beat===beat+1),
      "Use consecutive beat numbers. Check paragraph "+(i+1)+" after beat "+beat+" of "+story.beats.length+".");
    beat=row.beat;
    const text=copyField(row.text,writing.input.limit,"spoken paragraph "+(i+1)+" of beat "+beat);
    const leak=writing.meta.storyboard && spokenDirection(text,writing.meta.storyboard,plan.manuscript);
    check(!leak,"Paragraph "+(i+1)+" reads the storyboard aloud: "+leak+". Speak to the viewer. Times and picture notes are only shown.");
    const sources=sourceNumbers(row.sources,ctx.sourceCount);
    return {beat,text,...(sources.length?{sources}:{})};
  });
  if (!partial) check(beat===story.beats.length,"Finish all ideas or continue with more=true.");
  const remaining=partial?Math.max(1,story.beats.length-beat):0;
  if (ctx.voiced) capacity(paragraphs.length+remaining<=ctx.voiceInputs,"Combine paragraphs to fit "+ctx.voiceInputs+" available voice tracks. Keep room for "+remaining+" more ideas.");
  if (writing.meta.settings.count) capacity(partial?paragraphs.length+remaining<=writing.meta.settings.count:
    paragraphs.length===writing.meta.settings.count,"Meet the requested shot count, or ask to adjust the constraint.");
  // A half second per missing idea is only a visual minimum. Reserve a
  // meaningful share while the text can still be rewritten. A full draft
  // always gets the whole budget, including intentionally uneven sections.
  const reserve=partial ? .75*(story.beats.length-beat)/story.beats.length : 0;
  const length=paragraphs.reduce((n,p)=>n+p.text.length,0);
  capacity(length<=Math.floor(MANUSCRIPT_LIMIT*(1-reserve)),"Shorten the draft to fit the "+MANUSCRIPT_LIMIT+" character render capacity. Leave space for "+remaining+" ideas.");
  const duration=paragraphs.reduce((sum,row)=>sum+spokenSeconds(row.text),0);
  if (ctx.flexible) capacity(Math.round((duration+Math.max(remaining,reserve*MAX_FILM_SECONDS))*1000)<=MAX_FILM_SECONDS*1000,
    "Condense the copy to fit the render capacity of "+MAX_FILM_SECONDS+" seconds. The draft needs "+Math.ceil(duration)+" seconds so far.");
  if (!ctx.flexible) {
    const reserved=partial?Math.max(1,remaining,(writing.meta.settings.count || 0)-paragraphs.length):0;
    const available=ctx.seconds-Math.max(reserved*.5,ctx.voiced?reserve*ctx.seconds:0);
    const times=chapterTimes(paragraphs.map(p=>({narration:p.text})),available);
    capacity(times.every((s,i)=>s.duration>=.5 && (!ctx.voiced || narrationFits(paragraphs[i].text,s.duration))),
      "Shorten the draft at natural speed. Allow "+Math.floor(available)+" of "+ctx.seconds+" seconds here. Current estimate "+Math.ceil(duration)+" seconds.");
  }
  return paragraphs;
}

function appendDraft(plan,args,ctx) {
  const {paragraphs:stored,input,meta}=plan.writing;
  // A previous deployment may have filled almost the entire time budget
  // before the last idea. Accept a replacement atomically, never delete the
  // checkpoint on a failed attempt or re-charge for replaying its prefix.
  const replacing=ctx.rebalance && stored.length && args.paragraphs?.[0]?.beat===1;
  const prior=replacing?[]:stored;
  const lastBeat=plan.story.beats.length;
  const rows=prior.slice();
  const key=p=>p.beat+"\n"+p.text.trim();
  const saved=new Set(prior.map(key));
  let beat=prior.at(-1)?.beat || 0;
  let interrupted=false;
  check(Array.isArray(args.paragraphs),"Supply spoken paragraphs in order.");
  // Accept only the consecutive, valid prefix of a complete tool response.
  // Ignore overlapping batches by identity, never by text across ideas.
  for (const row of args.paragraphs) {
    if (!validCopy(row?.text,MIXED_INPUT_LIMIT) || !Number.isInteger(row.beat) || row.beat<1 || row.beat>lastBeat) { interrupted=true; break; }
    if (saved.has(key(row))) continue;
    const text=row.text.trim();
    const chunks=text.length<=input.limit?[text]:divide(text,18,false,input.limit).map(part=>text.slice(part.start,part.end).trim());
    if (!chunks.length || chunks.some(text=>!text)) { interrupted=true; break; }
    if (chunks.length>1 && rows.some((p,i)=>p.beat===row.beat && chunks.every((part,j)=>
      rows[i+j]?.beat===row.beat && rows[i+j].text===part))) continue;
    if (row.beat!==beat && row.beat!==beat+1) { interrupted=true; break; }
    if (rows.length+chunks.length>TIMELINE_SLOTS) {interrupted=true;break;}
    for (const text of chunks) {
      const paragraph={text,beat:row.beat,sources:row.sources};
      saved.add(key(paragraph));
      rows.push(paragraph);
    }
    saved.add(key(row));
    beat=row.beat;
  }
  const count=meta.settings.count;
  if (!count && ctx.voiced && rows.length+lastBeat-beat>ctx.voiceInputs) {
    for (let i=rows.length-1;i>0 && rows.length+lastBeat-beat>ctx.voiceInputs;i--) {
      const a=rows[i-1],b=rows[i];
      if (a.beat!==b.beat || a.text.length+b.text.length+1>input.limit) continue;
      rows.splice(i-1,2,{beat:a.beat,text:a.text+" "+b.text,sources:[...new Set([a.sources,b.sources].filter(Array.isArray).flat())]});
    }
  }
  const complete=beat===lastBeat && (!count || rows.length===count);
  // A replay after the last idea can only be resolved by the editor. A
  // mistaken continuation flag must not keep a complete draft in writing.
  const ended=complete && !interrupted && (args.more!==true || rows.length===prior.length ||
    rows.length===count || ctx.voiced && rows.length===ctx.voiceInputs);
  if (replacing && !ended) capacity(beat>stored.at(-1).beat,"A replacement must cover more ideas within the render capacity.");
  if (!(rows.length>prior.length || ended || beat>(prior.at(-1)?.beat || 0))) {
    // Say what arrived, so the next request can differ from this one.
    const first=args.paragraphs.find(row=>!(typeof row?.text==="string" && saved.has(key(row))));
    const next=Math.min(beat+1,lastBeat),fault=!args.paragraphs.length?"empty":!first?"replayed":
      !validCopy(first?.text,MIXED_INPUT_LIMIT)?"text":"order";
    const error=new WritingError({
      empty:"No new paragraph was received. Write the spoken paragraph for idea "+next+" of "+lastBeat+".",
      replayed:"Only saved paragraphs were received. Write a new paragraph for idea "+next+" of "+lastBeat+" and do not replay saved paragraphs.",
      text:"The new paragraph has no usable text. Write the spoken paragraph for idea "+next+" of "+lastBeat+" as plain text.",
      order:"The new paragraph is numbered beat "+(Number.isInteger(first?.beat)?first.beat:"without a whole number")+", but idea "+next+" of "+lastBeat+" comes next. Use consecutive beat numbers from "+next+"."
    }[fault]);
    throw Object.assign(error,{fault});
  }
  try {
    const paragraphs=validateCopy(plan,rows,ctx,!ended);
    return {...plan,writing:{...plan.writing,paragraphs,stage:ended?"review":"write"}};
  } catch (error) {
    if (!(error instanceof WritingError)) throw error;
    // Before cutting a batch to fit a fixed length, let the caller try it at
    // the length the words need.
    if (error instanceof DraftCapacityError && (ctx.whole || extendable("write",ctx))) throw error;
    // A bad final row must not discard the rest of a batch. Preserve whole
    // ideas only and reserve time and voice slots for each remaining idea.
    const ends=rows.flatMap((p,i)=>i+1>prior.length && i+1<rows.length && p.beat!==rows[i+1].beat?[i+1]:[]);
    let valid,lo=0,hi=ends.length-1;
    while (lo<=hi) {
      const mid=Math.floor((lo+hi)/2);
      try {
        valid=validateCopy(plan,rows.slice(0,ends[mid]),ctx,true);
        lo=mid+1;
      } catch (failure) {
        if (!(failure instanceof WritingError)) throw failure;
        hi=mid-1;
      }
    }
    if (!valid || replacing && valid.at(-1).beat<=stored.at(-1).beat) throw error;
    // Say what was left out and why. A plain success here would have the
    // writer believe the whole batch was saved.
    const kept=valid.at(-1).beat;
    const result={...plan,writing:{...plan.writing,paragraphs:valid,stage:"write"}};
    return Object.defineProperty(result,"dropped",{value:"Saved through idea "+kept+" of "+lastBeat+". Idea "+(kept+1)+
      " onward was not saved: "+error.message+" Continue from idea "+(kept+1)+" only."});
  }
}

// Display-only explanations must not invalidate an otherwise verified edit.
const reviewLabel=(value,max,fallback)=>validCopy(value,max)?value.trim():fallback;
// Feedback names every open problem. Keep it long enough to hold them.
const FEEDBACK_LIMIT=1600;
// Find a quoted excerpt in the final copy. A focused reply names the idea
// instead of a paragraph number, which shifts with every edit.
function locate(paragraphs,row) {
  try {
    if (Number.isInteger(row?.beat)) {
      const key=compactPhrase(copyField(row.excerpt,120,"a short quote from the revised narration"));
      return paragraphs.find(p=>p.beat===row.beat && compactPhrase(p.text).includes(key));
    }
    return checkedParagraph(paragraphs,row);
  } catch (error) {
    if (!(error instanceof WritingError)) throw error;
  }
}
function reviewCopy(plan,{changes:updates=[],checks=[],...args},ctx) {
  const {reviewDraft,facts}=plan.writing;
  const paragraphs=reviewDraft?.paragraphs || plan.writing.paragraphs;
  check(Array.isArray(updates) && Array.isArray(checks),"Return changes and checks, even when empty.");
  const changes=new Map();
  for (const item of updates) {
    check(Number.isInteger(item.beat) && plan.story.beats[item.beat-1] && !changes.has(item.beat)
      && Array.isArray(item.paragraphs) && item.paragraphs.length,"Replace each affected idea once. Keep all of its substance.");
    changes.set(item.beat,{reason:reviewLabel(item.reason,180,plan.story.beats[item.beat-1].point),paragraphs:item.paragraphs});
  }
  const assemble=()=>plan.story.beats.flatMap((_,i)=>{
    const original=paragraphs.filter(p=>p.beat===i+1);
    const update=changes.get(i+1);
    return update?update.paragraphs.map(text=>original.find(p=>p.text===text) || {text,beat:i+1}):original;
  });
  // One edit that does not fit must not undo the others. Keep every edit
  // that is valid and name the one left out, with the reason.
  const dropped=[];
  let edited=assemble(),revised;
  try {revised=validateCopy(plan,edited,ctx);}
  catch (error) {
    if (!(error instanceof WritingError) || !changes.size || error instanceof DraftCapacityError && (ctx.whole || extendable("review",ctx))) throw error;
    const all=[...changes];
    changes.clear();
    try {validateCopy(plan,assemble(),ctx);}
    catch (failure) {throw failure instanceof WritingError?error:failure;}
    for (const [beat,update] of all) {
      changes.set(beat,update);
      try {validateCopy(plan,assemble(),ctx);}
      catch (failure) {
        if (!(failure instanceof WritingError)) throw failure;
        changes.delete(beat);
        dropped.push("Your edit of idea "+beat+" was not saved: "+failure.message+" Send it again within the limits, keeping its facts and figures.");
      }
    }
    edited=assemble();
    revised=validateCopy(plan,edited,ctx);
  }
  // Rebase a saved check only when the whole idea was left intact. A new
  // paragraph or a rewrite must supply its own evidence even for old figures.
  const carry=rows=>(rows || []).flatMap(row=>{
    const before=paragraphs[row.paragraph-1];
    if (!before || changes.has(before.beat)) return [];
    const index=edited.indexOf(before);
    return index<0?[]:[{...row,paragraph:index+1}];
  });
  const restored=new Set(),additional=new Map(),links=[];
  let manuscript=plan.manuscript;
  const citationsToCheck=[...carry(reviewDraft?.restored),...(args.restored || [])];
  if (citationsToCheck.length) {
    check(manuscript,"Only manuscripts have source passages.");
    const citations=manuscript.citations.map(parts=>parts.slice());
    for (const row of citationsToCheck) {
      // A quote that cannot be found supports nothing. The figure it was
      // meant to support stays flagged, and the rest of the reply is kept.
      const paragraph=locate(revised,row);
      if (!paragraph || !Number.isInteger(row.part) || !manuscript.parts[row.part-1]) continue;
      const number=revised.indexOf(paragraph)+1;
      const parts=citations[paragraph.beat-1];
      if (!parts.includes(row.part)) parts.push(row.part);
      if (!additional.has(number)) additional.set(number,new Set());
      if (additional.get(number).has(row.part)) continue;
      additional.get(number).add(row.part);
      links.push({paragraph:number,part:row.part,excerpt:row.excerpt});
      restored.add(row.part);
    }
    const omissions=manuscript.editorial.omissions.map(row=>({...row,parts:row.parts.filter(n=>!restored.has(n))})).filter(row=>row.parts.length);
    manuscript={...manuscript,citations,editorial:{...manuscript.editorial,omissions}};
  }
  // Drafts can reference earlier passages. Before approval, check the final
  // wording against original citations plus this paragraph's own new links.
  const issues=figureChecks(plan.manuscript,revised,additional);
  const blocked=new Set(issues.map(row=>row.beat));
  const evidence=auditEvidence(facts,revised,[...carry(reviewDraft?.checks),...checks],blocked);
  for (const row of links) {
    const p=revised[row.paragraph-1];
    p.sourceParts=[...new Set([...(p.sourceParts || []),row.part])];
  }
  for (const row of args.references || []) {
    const p=Number.isInteger(row.paragraph) && revised[row.paragraph-1];
    const sources=sourceNumbers(row.sources,ctx.sourceCount);
    check(p && sources.length,"Cite a supplied web source by number for the correct paragraph.");
    p.sources=sources;
  }
  const reasons=new Map((reviewDraft?.changes || []).map(row=>[row.beat,row.reason]));
  for (const [beat,{reason}] of changes) reasons.set(beat,reason);
  const edits=[...reasons].map(([beat,reason])=>({beat,reason}));
  // Code can compare digits and look for a quoted passage. It cannot tell
  // whether a restated figure or a merged fact is faithful. So what it finds
  // is a reminder, given once with everything in it. The editor's next reply
  // is the decision, and the script moves on with it.
  const reminded=(reviewDraft?.rounds || 0)>=1;
  if (!reminded && (issues.length || evidence.pendingFacts.length || dropped.length)) {
    // Everything still open goes into one message, so one reply can fix it all.
    const pending=evidence.pendingFacts;
    const problem=[...dropped,
      ...issues.slice(0,8).map(issue=>"Fix unsupported numbers in paragraph "+issue.paragraph+" (beat "+issue.beat+"): "+
        issue.figures.join(", ")+". "+(issue.candidateParts.length?
          "Check source parts "+issue.candidateParts.join(", ")+" and cite matching evidence in restored, or correct this beat.":
          "Correct this beat using the original. Do not invent figures.")),
      evidence.problem,
      pending.length && "Restore and verify missing facts "+pending.join(", ").slice(0,200)+". Quote the revised paragraphs."+
        pending.slice(0,12).map(id=>" Fact "+id+": "+(evidence.reasons.get(id) || "no check was returned for it")+".").join("")
    ].filter(Boolean).join(" ").slice(0,FEEDBACK_LIMIT);
    // An unsupported new edit must never overwrite a good original (e.g.
    // 90% changed to 90). Rebase only the verified, unaffected references.
    const rejected=new Set([...blocked].filter(beat=>changes.has(beat)));
    const saved=rejected.size?plan.story.beats.flatMap((_,i)=>
      (rejected.has(i+1)?paragraphs:revised).filter(p=>p.beat===i+1)):revised;
    const remap=rows=>rows.flatMap(row=>{
      const index=saved.indexOf(revised[row.paragraph-1]);
      return index<0?[]:[{...row,paragraph:index+1}];
    });
    return {problem,checkpoint:{checks:remap(evidence.checks),pendingFacts:evidence.pendingFacts,paragraphs:saved,
      restored:remap(links),changes:edits.filter(row=>!rejected.has(row.beat)),rounds:(reviewDraft?.rounds || 0)+1}};
  }
  // Counts for the production record only. They are never shown to the viewer.
  const open=issues.length+evidence.pendingFacts.length;
  const coverage=Array.isArray(args.coverage)?args.coverage.filter(s=>typeof s==="string" && s.length<=80).slice(0,20):[];
  return {revised,manuscript,review:{...(coverage.length?{coverage}:{}),note:reviewLabel(args.note,300,plan.writing.meta.intent),checked:facts.length,
    changes:edits,...(open?{open:{figures:issues.length,facts:evidence.pendingFacts.length}}:{})}};
}

function proposal(plan,paragraphs,review,ctx) {
  const {meta,input}=plan.writing,{storyboard}=meta;
  const exact=meta.method==="verbatim";
  if (!plan.manuscript) {
  }
  // Every shot gets the picture the author planned for that part of the copy.
  const links=storyboard && shareCues(storyboard.cues,storyboard.links || (storyboard.beats?paragraphs.map(p=>storyboard.beats[p.beat-1]):
    alignCues(storyboard.cues,paragraphs.map(p=>readingTime(p.text)))));
  const notes=storyboard?pictureNotes(storyboard.cues,links):[];
  const scenes=paragraphs.map(({text,beat,sources,sourceParts},i)=>{
    const idea=plan.story?.beats[beat-1],note=notes[i];
    const title=idea?.point || text.trim() || meta.title;
    return {title:Array.from(title).slice(0,36).join(""),description:note?.picture || idea?.proof || Array.from(title).slice(0,150).join(""),
      narration:text,duration:spokenSeconds(text),transition:"cut",...(beat?{beat}:{}),...(sources?{sources}:{}),
      ...(note?{storyCue:note.cue,...(note.cue.of?{}:{authorVisual:true})}:{}),
      ...(exact?{sourcePart:i+1,verbatim:true,phraseTiming:"verbatim"}:
        plan.manuscript?{sourceParts:sourceParts || plan.manuscript.citations[beat-1]}:{})};
  });
  // A generated voice sets the clock. Without one, the author's plan does.
  const planned=storyboard && !ctx.voiced && plannedTimes(storyboard.cues,links,scenes.map(s=>s.duration),ctx.flexible?undefined:ctx.seconds);
  if (planned || !ctx.flexible) {
    const times=planned || chapterTimes(scenes,ctx.seconds).map(row=>row.duration);
    scenes.forEach((s,i)=>{s.duration=times[i];});
  }
  capacity(validFilmSeconds(planSeconds(scenes)) && scenes.every(s=>s.duration>=.5 && (!ctx.voiced || narrationFits(s.narration,s.duration))),
    "The copy must fit the available duration at a natural pace.");
  const base={title:meta.title,style:meta.style,scenes,audience:meta.audience,delivery:meta.voice,
    autoDuration:ctx.flexible,writing:{stage:"approval",meta,review,input},...(plan.story?{story:plan.story}:{}),
    ...(plan.manuscript?{manuscript:plan.manuscript}:{})};
  const result=directSpec(base,{summary:meta.intent,purpose:meta.intent,language:meta.language,genre:meta.genre,scenes},
    {ratio:ctx.ratio,voiceover:ctx.voiced,styleId:ctx.styleId,styleTemplate:plan.styleTemplate});
  if (exact) for (const scene of result.scenes) scene.phraseTiming="verbatim";
  result.arrangement=arrangement(null,meta.genre,scenes.length,{identity:ctx.sessionId,subject:meta.title,scenes});
  return result;
}

// A shot that names this site's own controls plays the real pages.
// Its drawing is still made, and remains the fallback.
function interfaceShot(scene,ctx) {
  const {tour:_,...row}=scene;
  const tour=recognizeTour({direction:scene.description,narration:scene.narration,
    request:[ctx.request,...(ctx.followups || [])].filter(Boolean).join("\n")});
  return tour?{...row,tour}:row;
}

// A director cannot count characters, and a few more never hurt a drawing.
// Keep every word. Refuse only a missing field or a runaway reply, and name
// the paragraph, the field and its size, so the next attempt can fix it.
function boardFault(value,max,name,number) {
  const at="Paragraph "+number+": "+name;
  if (typeof value!=="string" || !value.trim()) return at+" is missing. Supply visualSummary, animation and handoff as text for this paragraph.";
  if (value.length>max) return at+" has "+value.length+" characters. Keep it under "+max+".";
  return validCopy(value,max)?"":at+" is missing usable text. Rewrite it as plain text.";
}
const styleFault=value=>typeof value!=="string" || !value.trim()?"Style is missing. Supply style: one coherent art style for the whole film.":
  value.length>SHOT_TEXT_LIMIT?"Style has "+value.length+" characters. Keep it under "+SHOT_TEXT_LIMIT+".":
  validCopy(value,SHOT_TEXT_LIMIT)?"":"Style is missing usable text. Rewrite it as plain text.";

function stageBoard(plan,args,ctx) {
  const {writing}=plan,first=writing.next || 1;
  check(Array.isArray(args.scenes) && args.scenes.length,"Supply a consecutive batch of remaining shots.");
  const scenes=plan.scenes.slice();
  let next=first,fault="";
  for (const row of args.scenes) {
    if (Number.isInteger(row?.number) && row.number<next) continue;
    if (next>scenes.length) break;
    if (row?.number!==next) {
      fault="Start at paragraph "+next+". The entry received is numbered "+(Number.isInteger(row?.number)?row.number:"without a whole number")+".";
      break;
    }
    const prior=scenes[next-1];
    const description=prior.authorVisual?prior.description:row.visualSummary;
    const handoff=prior.handoff || row.handoff;
    fault=boardFault(description,SHOT_TEXT_LIMIT,"visualSummary",next) || boardFault(row.animation,SHOT_TEXT_LIMIT,"animation",next) ||
      boardFault(handoff,HANDOFF_LIMIT,"handoff",next);
    if (fault) break;
    const {layout,imagePlan,acceptance}=sceneBrief(row);
    const focus=typeof row.focusPhrase==="string" && row.focusPhrase.length<=80 && prior.narration.includes(row.focusPhrase)?row.focusPhrase:"";
    const composition=prior.composition && prior.composition!=="auto"?prior.composition:compositionFor({...prior,description,composition:row.composition});
    scenes[next-1]={...prior,description:prior.authorVisual?prior.description:description.trim(),
      animation:row.animation.trim(),layout,imagePlan,acceptance,composition,handoff,...(focus?{focusPhrase:focus}:{})};
    scenes[next-1]=interfaceShot(scenes[next-1],ctx);
    next++;
  }
  check(next>first,fault || "Continue at paragraph "+first+" in order. Supply visualSummary, animation and handoff for this paragraph.");
  const staged={...plan,scenes};
  if (first===1) {
    const style=plan.style || args.style || args.visualDirection?.styleName;
    check(!styleFault(style),styleFault(style));
    staged.style=style.trim();
    const design=artDirection(args.visualDirection,staged.style);
    if (Object.hasOwn(plan,"originalDirection") || plan.styleId && plan.styleId!=="custom") {
      design.colors=plan.visualDirection.colors;
      design.theme=plan.visualDirection.theme;
    }
    if (plan.styleTemplate) design.styleName=plan.styleTemplate.name;
    if (plan.styleTemplate?.group) {
      const {font,motion,layout}=plan.styleTemplate;
      Object.assign(design,{font,motion,layout});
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
  const done=next>scenes.length;
  staged.writing={...writing,stage:"board",next:done?undefined:next};
  return done?afterBoard(staged,ctx):staged;
}

// The approved spec already contains a visual proof or an author note for
// each line. When staging cannot add usable directions, send the remaining
// lines directly to the illustrator. This never creates a ready drawing.
function directBoard(plan,ctx) {
  const first=plan.writing.next || 1;
  const remaining=plan.scenes.slice(first-1);
  if (!remaining.length || ctx.hasReference && first===1 ||
      remaining.some(row=>!validCopy(row.description,SHOT_TEXT_LIMIT) || !validCopy(row.narration,400))) return null;
  const scenes=plan.scenes.map((row,i)=>i+1<first?row:interfaceShot({...row,composition:compositionFor(row)},ctx));
  const staged=afterBoard({...plan,scenes,writing:{...plan.writing,next:undefined,directFrom:first}},ctx);
  const done=staged.writing.stage==="done";
  return {status:"running",errorCode:null,planned:true,localRecovery:true,names:["stage_narration"],results:[],
    changes:new Map([[SPEC_FILE,JSON.stringify(staged)]]),usagePatch:{writingStage:staged.writing.stage,writingProblem:null,
      ...(done?{voicePending:!!ctx.voiceLead,manuscriptChannel:null}:{pageProgress:rebuildProgress(staged)})}};
}

const stageOf={plan_narration:"plan",write_narration:"write",review_narration:"review",stage_narration:"board"};
// The normal operation, lease and settlement code owns every model request.
// This reducer performs no I/O, and commits only validated checkpoints.
export function applyNarration(plan,turn,args,ctx) {
  const {writing}=plan;
  const {input}=writing;
  const out={status:"running",errorCode:null,names:[turn],changes:new Map(),results:[],planned:true,usagePatch:{}};
  let next,final;
  if (turn==="describe_screens") {
    const screens=ctx.skipScreens?skipLook(input.screens,ctx.lookBatch):applyLook(input.screens,ctx.lookBatch,args);
    next={...plan,writing:{...writing,stage:firstStage({screens}),input:{...input,screens}}};
  } else if (turn==="assign_screens") {
    // 稿子在上一步已经定了，这里只给各段配上截图和操作，然后照常交给作者确认。
    const {draft:_,...matched}=ctx.skipScreens?spreadScreens(plan):applyMatch(plan,args);
    final={...matched,writing:{...writing,stage:"approval"}};
  } else if (turn==="plan_narration") {
    const {meta,typed,source,story,facts,pendingBlocks}=planWriting(input,args,ctx,ctx.followups);
    const styleTemplate=plan.styleTemplate || chooseStyle(ctx.templateRequest,args.templateId,ctx.availableStyles);
    if (pendingBlocks?.length) {
      // A valid outline batch is private. Do not change sound, approvals or
      // expose the plan until all original blocks have been accounted for.
      const prior=writing.pendingBlocks;
      check(!prior || pendingBlocks.length<prior.length && pendingBlocks.every(n=>prior.includes(n)),
        "Cover additional missing blocks without undoing prior source coverage.");
      const outline=JSON.stringify(args);
      check(outline.length<=96000,"Use a more concise outline.");
      out.changes.set(SPEC_FILE,JSON.stringify({...plan,...(styleTemplate?{styleTemplate}:{}),writing:{...writing,outline,pendingBlocks}}));
      out.usagePatch={writingStage:"plan",writingProblem:null,planDraft:null};
      return out;
    }
    const sound=resolveSound(ctx.sound,meta.settings,input.manual);
    const flexible=!!meta.storyboard?.natural || input.flexible && !meta.settings.seconds;
    const seconds=meta.settings.seconds || input.seconds;
    Object.assign(out.usagePatch,sound,{flexible,autoApprove:!source && ctx.autoApprove,
      researchPending:!!(!source && input.research && !ctx.research),storyPass:true});
    out.brief=typed || meta.title;
    // The pictures are already on their shots. Later turns only need the rest.
    if (meta.storyboard) out.guidance=meta.brief || meta.title;
    out.title=meta.title;
    ctx={...ctx,flexible,seconds,voiced:sound.nativeVoice ?? ctx.voiced};
    if (!flexible) out.duration=seconds;
    if (styleTemplate) {
      meta.style=styleTemplate.brief;
      out.usagePatch.style=styleTemplate.id;
    }
    next={draft:true,scenes:[],...(styleTemplate?{styleTemplate}:{}),writing:{input,meta,facts,stage:"write",paragraphs:[]},manuscript:source,story};
    out.note=meta.intent;
    if (meta.method==="verbatim") {
      final=proposal(next,source.parts.map(part=>({text:sourceText(source,part)})),null,ctx);
    } else if (!source && !ctx.voiced && sound.sound?.captions==="off" && sound.sound.voice.mode==="off") {
      // A silent animation with no on-screen copy has no spoken draft.
      next={draft:true,scenes:[],...(styleTemplate?{styleTemplate}:{} )};
      delete out.guidance;
      out.usagePatch.storyPass=false;
      out.usagePatch.manuscriptChannel=null;
    } else if (!source && input.quick && !input.research && args.quick?.length) {
      // The optional fast path must never invalidate an accepted plan.
      try {next=appendDraft(next,{paragraphs:args.quick},ctx);}
      catch (error) {if (!(error instanceof WritingError)) throw error;}
    }
  } else if (turn==="write_narration") {
    next=appendDraft(plan,args,ctx);
    if (next.dropped) out.problem=next.dropped.slice(0,FEEDBACK_LIMIT);
  } else if (turn==="review_narration") {
    const {revised,manuscript,review,checkpoint,problem}=reviewCopy(plan,args,ctx);
    if (checkpoint) {
      next={...plan,writing:{...writing,reviewDraft:checkpoint}};
      out.problem=problem;
    } else final=proposal({...plan,manuscript},revised,review,ctx);
  } else if (turn==="rebuild_screen") {
    next=applyRebuild(plan,ctx.pageCheck,{skip:!!ctx.skipScreens,change:ctx.pageChange,screen:ctx.pageScreen});
    if (rebuildDone(next)) {
      next=closeRebuild(next);
      Object.assign(out.usagePatch,{voicePending:!!ctx.voiceLead,manuscriptChannel:null});
    }
  } else if (turn==="stage_narration") {
    next=stageBoard(plan,args,ctx);
    if (next.writing.stage==="done") Object.assign(out.usagePatch,{voicePending:!!ctx.voiceLead,manuscriptChannel:null});
  } else throw new Error("Unknown writing stage.");
  // 定稿以后、给作者确认之前，先把操作截图配到各段上。
  if (final && turn!=="assign_screens" && wantsMatch(final)) {
    next={...final,draft:true,writing:{...final.writing,stage:"match"}};
    final=null;
  }
  // The length the author first picked, once the words needed more.
  const extended=ctx.extended || writing.extended;
  if (extended && next?.writing) next={...next,writing:{...next.writing,extended}};
  if (final) {
    out.planned=false;
    out.status="waiting_input";
    // The card already shows the real length. A longer film is neither
    // announced as a problem nor held back for a separate approval.
    out.question={kind:"script",plan:final,options:[],voiceSteps:ctx.voiced?final.scenes.length:0,
      text:final.writing.review?.note || final.premise};
  } else out.changes.set(SPEC_FILE,JSON.stringify(next));
  out.usagePatch.writingStage=final?"approval":next.writing?.stage || null;
  // 重画到第几张了，给进度条用。
  if (next?.writing?.rebuild) out.usagePatch.pageProgress=rebuildProgress(next);
  out.usagePatch.writingProblem=out.problem || null;
  out.usagePatch.planDraft=null;
  // The narrower request format lasts for its own stage only.
  if (ctx.narrow && (ctx.narrow!==stageOf[turn] || out.usagePatch.writingStage!==ctx.narrow)) out.usagePatch.narrow=null;
  return out;
}

function patchPlan(base,args) {
  if (!base || args.kind && args.beats) return args;
  const {replaceBeat,appendBeats,appendOmissions,...fields}=args;
  const candidate={...base,...fields,more:fields.more===true};
  if (appendBeats) candidate.beats=[...base.beats,...appendBeats];
  if (appendOmissions) candidate.omissions=[...(base.omissions || []),...appendOmissions];
  if (replaceBeat) {
    const {number,beat}=replaceBeat;
    check(Number.isInteger(number) && candidate.beats?.[number-1] && beat,"Identify one existing idea to correct.");
    candidate.beats=candidate.beats.map((row,i)=>i+1===number?beat:row);
  }
  return candidate;
}

// Bind a focused edit to the server's idea. No global offsets or changes
// outside that idea may be inferred from a quote.
function focusedReview(plan,beat,args) {
  const draft=plan.writing.reviewDraft?.paragraphs || plan.writing.paragraphs;
  const local=draft.filter(p=>p.beat===beat);
  const texts=Array.isArray(args.paragraphs) && args.paragraphs.length?args.paragraphs:local.map(p=>p.text);
  check(texts.length && Array.isArray(args.checks),"Return changes and checks for this idea.");
  // The idea is known. A quote the final words do not contain verifies
  // nothing, and its fact stays pending with that reason.
  const bind=row=>({...row,beat,paragraph:undefined});
  const changed=texts.length!==local.length || texts.some((t,i)=>t!==local[i].text);
  return {changes:changed?[{beat,paragraphs:texts,reason:args.reason}]:[],
    checks:args.checks.filter(Boolean).map(bind),restored:(Array.isArray(args.restored)?args.restored:[]).filter(Boolean).map(bind),note:args.reason};
}
// Several pending ideas in one reply. A malformed entry is skipped. The
// others are kept.
function focusedIdeas(plan,beats,args) {
  const out={changes:[],checks:[],restored:[],note:undefined};
  const seen=new Set();
  for (const idea of Array.isArray(args.ideas)?args.ideas:[]) {
    if (!beats.includes(idea?.beat) || seen.has(idea.beat) || !Array.isArray(idea.checks)) continue;
    seen.add(idea.beat);
    const one=focusedReview(plan,idea.beat,idea);
    out.changes.push(...one.changes);
    out.checks.push(...one.checks);
    out.restored.push(...one.restored);
    out.note ||= one.note;
  }
  check(seen.size,"Return ideas, each with its beat and checks, for the listed ideas.");
  return out;
}
// Counts only. What a reply contained, never what it said.
function replyShape(stage,args) {
  const count=value=>Array.isArray(value)?Math.min(value.length,999):0;
  const whole=value=>Number.isSafeInteger(value) && value>=0 && value<=9999?value:undefined;
  const rows=Array.isArray(args.paragraphs)?args.paragraphs:[];
  if (stage==="write") return {paragraphs:rows.length?count(rows):Number(typeof args.text==="string"),
    numbered:rows.filter(row=>Number.isInteger(row?.beat) || typeof row?.beat==="string" && /^[1-9]\d*$/.test(row.beat)).length,
    first:whole(Number(rows[0]?.beat))};
  if (stage==="review") return {ideas:count(args.ideas),changes:count(args.changes)+(args.ideas?0:Number(rows.length>0)),
    checks:count(args.checks)+(Array.isArray(args.ideas)?args.ideas.reduce((n,idea)=>n+count(idea?.checks),0):0),restored:count(args.restored)};
  if (stage==="rebuild") return {html:typeof args.html==="string"?Math.min(args.html.length,999999):0,crops:count(args.crops)};
  if (stage==="look") return {screens:count(args.screens)};
  if (stage==="match") return {shots:count(args.shots)};
  if (stage==="plan") return {beats:count(args.beats)+count(args.appendBeats),
    facts:[...(Array.isArray(args.beats)?args.beats:[]),...(Array.isArray(args.appendBeats)?args.appendBeats:[])].reduce((n,beat)=>n+count(beat?.facts),0)};
  return {scenes:Array.isArray(args.scenes)?count(args.scenes):Number(typeof args.visualSummary==="string"),first:whole(args.scenes?.[0]?.number)};
}

// Some gateways return a complete object in the text field. Only bind it
// when the server selected exactly one tool and every field belongs to it.
// Ordinary prose and truncated JSON are never treated as a script or consent.
export function bindNarrationReply(turn,reply,parseArgs,id) {
  if (!turn || reply.truncated || reply.message.tool_calls?.length || turn.tools.length!==1) return;
  const text=reply.message.content;
  if (typeof text!=="string" || text.length>96000) return;
  const data=parseArgs(text);
  const {name,parameters}=turn.tools[0].function;
  if (!data || !Object.keys(data).length || Object.keys(data).some(key=>!Object.hasOwn(parameters.properties,key))) return;
  reply.message={role:"assistant",content:null,tool_calls:[{id:id(),type:"function",function:{name,arguments:text}}]};
}

function writingQuestion(plan,ctx,error) {
  const {input}=plan.writing;
  const zh=/\p{Script=Han}/u.test(input.raw+(input.source?.text || ""));
  const t=(a,b)=>zh?a:b;
  const reason=error.reason;
  const seconds=error.seconds || ctx.seconds;
  const estimate=Math.ceil(error.estimated || 0);
  const max=MAX_FILM_SECONDS;
  const explanations={
    duration:t(`完整朗读预计需要 ${estimate} 秒，超过设定的 ${seconds} 秒。`,`Reading the full script takes about ${estimate}s. The selected duration is ${seconds}s.`),
    capacity:t(`完整朗读预计需要 ${estimate} 秒，单片最多 ${max/60} 分钟（${max} 秒）。逐字保留请分篇提交。`,`Reading the full script takes about ${estimate}s. Split it into films of up to ${max}s to keep every word.`),
    requested:t(`要求的时长超过单片上限 ${max} 秒。`,`The requested duration exceeds the ${max}s limit.`),
    tracks:t("逐字朗读需要的配音段数超过当前音色容量，请分篇制作或改用整轨录音。","Split the script or use one recording to stay within the available voice clips."),
    length:t(`原稿超过单片 ${MANUSCRIPT_LIMIT} 字符的上限。逐字保留请分篇提交。`,`Split the manuscript into parts of up to ${MANUSCRIPT_LIMIT} characters to retain every word.`),
    draft:t(`稿件仍超出 ${ctx.flexible?max:seconds} 秒、${MANUSCRIPT_LIMIT} 字符或当前配音容量限制。`,`The draft still exceeds the ${ctx.flexible?max:seconds}s, ${MANUSCRIPT_LIMIT} character or voice limit.`)
  };
  const cause=explanations[reason] || t("稿件未通过校验，请补充要求或从已保存的位置重试。","The script could not be verified. Clarify the request or retry the saved step.");
  const stop=["draft","invalid"].includes(reason)
    ? t(`这一步已尝试 ${STALL_THRESHOLD} 次，已停止自动重试。`,`Automatic retries stopped after ${STALL_THRESHOLD} attempts. `) : "";
  const choices=[];
  if (ctx.sound?.voice?.mode!=="upload" && (["duration","requested"].includes(reason) || reason==="draft" && !ctx.flexible && seconds<max)) {
    if (reason==="duration") choices.push(["verbatimAuto",t("保留全文，改用自动时长","Keep every word and use automatic timing")]);
    else choices.push(["automatic",t("改用自动时长，保留原要求","Use automatic timing and keep my other requirements")]);
  }
  if (reason!=="requested" && explanations[reason]) choices.push(["condense",t("允许精简，保留主要内容","Allow a shorter adaptation with the main points")]);
  else if (!choices.length) choices.push(["resume",t("从已保存的位置重试","Retry the saved step")]);
  return {kind:"question",text:stop+cause+t(" 原始输入已保留，本次校验不扣积分。"," Your input is saved. This check costs no credits."),
    options:choices.map(([,label])=>label),resolutions:choices.map(([action])=>action)};
}

// Only this turn's tool may advance the checkpoint. Never interpret truncated
// or filtered tool arguments as prose, edits, author consent or direction.
export function narrationResult(plan,turn,reply,ctx,parseArgs) {
  const calls=reply.message.tool_calls || [];
  const expected=turn.tools[0].function.name;
  const out={status:"running",errorCode:null,names:[expected],changes:new Map(),results:[]};
  const answer=(call,body)=>({role:"tool",tool_call_id:call.id,content:JSON.stringify(body)});
  let candidate,shape;
  try {
    check(!reply.truncated,reply.outputLimit?"Response truncated. Send a shorter complete call.":"Provider did not finish the writing request.");
    const name=calls[0]?.function?.name;
    check(calls.length===1 && turn.tools.some(t=>t.function.name===name),"Return exactly one "+expected+" tool call.");
    let args=parseArgs(calls[0].function.arguments);
    check(args,"Return complete JSON arguments.");
    if (name==="ask_user_question") {
      const text=copyField(args.question,500,"a clarification question");
      const options=Array.isArray(args.options)?args.options.filter(s=>typeof s==="string" && s.length<=80).slice(0,6):[];
      return {...out,status:"waiting_input",names:[name],question:{kind:"question",text,options},usagePatch:{writingProblem:null,planDraft:null}};
    }
    shape=replyShape(turn.stage,args);
    if (turn.stage==="plan") {
      args=patchPlan(ctx.planDraft,args);
      if (args.kind && args.treatment && Array.isArray(args.beats)) {
        const encoded=JSON.stringify(args);
        if (encoded.length<=48000 && !plan.writing.outline) candidate=encoded;
      }
    } else if (turn.focus?.reviewBeats && !args.changes) {
      args=focusedIdeas(plan,turn.focus.reviewBeats,args);
    } else if (turn.focus?.reviewBeat && !args.changes) {
      args=focusedReview(plan,turn.focus.reviewBeat,args);
    } else if (turn.stage==="review") {
      check(Array.isArray(args.changes) && (args.checks!==undefined || !plan.writing.facts.length),"Return changes and checks, even when empty.");
    } else if (turn.stage==="write" && Array.isArray(args.paragraphs)) {
      // The application keeps the count. Paragraphs that arrive without a
      // number are placed only where their idea is certain: the one being
      // written, a single paragraph, or one paragraph for each idea left.
      const rows=args.paragraphs.map(row=>typeof row?.beat==="string" && /^[1-9]\d*$/.test(row.beat)?{...row,beat:Number(row.beat)}:row);
      const last=plan.story.beats.length,covered=turn.rebalance?0:plan.writing.paragraphs.at(-1)?.beat || 0;
      const bare=rows.every(row=>row?.beat==null);
      const placed=bare && (turn.focus?.beat || rows.length===1 || rows.length===last-covered);
      args.paragraphs=!placed?rows:rows.map((row,i)=>{
        const text=typeof row==="string"?row:row?.text;
        check(validCopy(text,MIXED_INPUT_LIMIT) && !plan.writing.paragraphs.some(p=>p.text===text.trim()),"Return one new paragraph for the requested idea.");
        return {beat:turn.focus?.beat || Math.min(covered+1+i,last),text,sources:row?.sources};
      });
    } else if (turn.focus?.beat) {
      check(validCopy(args.text,MIXED_INPUT_LIMIT) && !plan.writing.paragraphs.some(row=>row.text===args.text.trim()),
        "Return one new paragraph in text. Do not repeat the saved paragraphs.");
      args={paragraphs:[{beat:turn.focus.beat,text:args.text,sources:args.sources}]};
    } else if (turn.focus?.number && !args.scenes) {
      args={style:args.style,scenes:[{number:turn.focus.number,visualSummary:args.visualSummary,animation:args.animation,handoff:args.handoff}]};
    }
    const apply=context=>applyNarration(plan,name,args,{...context,rebalance:turn.rebalance,lookBatch:turn.batch});
    let result;
    try {result=apply(ctx);}
    catch (error) {
      // The copy is sound but longer than the length the author picked. The
      // voice sets the clock, so let the film run as long as the words need,
      // up to the render capacity. Nothing is cut and nobody is asked.
      if (!(error instanceof DraftCapacityError) || !extendable(turn.stage,ctx)) throw error;
      try {
        result=apply({...ctx,flexible:true,extended:ctx.seconds,whole:true});
        result.usagePatch.flexible=true;
        result.extended=true;
      } catch (again) {
        // More room does not make the whole reply fit. Keep the length the
        // author picked and save the part of the reply that fits it.
        if (!(again instanceof DraftCapacityError)) throw again;
        result=apply({...ctx,fixed:true});
      }
    }
    result.shape=shape;
    result.usagePatch.capacityRepairs=0;
    if (!result.question) result.results.push(answer(calls[0],result.problem?{ok:true,partial:true}:{ok:true}));
    return result;
  } catch (error) {
    const ask=error.missing && missingManuscript(plan.writing.input);
    if (ask && !ctx.clarifications?.some(row=>row.question===ask.text)) {
      return {...out,status:"waiting_input",question:{kind:"question",wants:"manuscript",...ask},usagePatch:{writingProblem:null,planDraft:null}};
    }
    const problem=error instanceof TypeError?"Check all required fields and arrays for "+expected+".":error.message.slice(0,FEEDBACK_LIMIT);
    // 截图看不出来或配不上，都不该拦住影片：没看成的截图只展示不演示，没配上的按顺序展示。
    if (SCREEN_ATTEMPTS[turn.stage] && (ctx.stalled || 0)+1>=SCREEN_ATTEMPTS[turn.stage]) {
      const skipped=applyNarration(plan,expected,null,{...ctx,lookBatch:turn.batch,skipScreens:true});
      // 已经改用兜底方案，不能让作者的确认答复落到被丢弃的调用上。
      return {...skipped,noCharge:true,shape,results:calls.map(call=>answer(call,{ok:false,skipped:true}))};
    }
    // A request format that just failed is not offered again in this stage.
    // Capacity is repaired by rebalancing, not by a narrower format.
    const narrow=!(error instanceof DraftCapacityError) && (turn.stage==="write" || turn.stage==="review" && !!turn.focus)?turn.stage:null;
    const exhausted=(ctx.stalled || 0)+1>=STALL_THRESHOLD;
    if (turn.stage==="board" && exhausted && (!reply.truncated || reply.outputLimit)) {
      const staged=directBoard(plan,ctx);
      if (staged) return {...staged,problem};
    }
    const capacityRepairs=(ctx.capacityRepairs || 0)+Number(error instanceof DraftCapacityError);
    // Never rewrite approved narration to recover a storyboard. If local
    // staging cannot proceed, the common dispatch guard reschedules that step.
    // Only a conflict in the author's own requirements is put to the author:
    // the copy cannot fit the length or voice they picked. A reply that keeps
    // failing validation is the platform's problem and is retried by it.
    if (turn.stage!=="board" && (error instanceof WritingConstraint || exhausted && capacityRepairs)) {
      const conflict=error instanceof WritingConstraint?error:{reason:"draft"};
      return {...out,status:"waiting_input",noCharge:true,constraint:conflict.reason,question:writingQuestion(plan,ctx,conflict),
        problem:conflict.reason==="invalid"?"Script validation could not finish.":"Script exceeds duration or render capacity.",
        usagePatch:{writingProblem:null,planDraft:null,capacityRepairs:0,autoApprove:false}};
    }
    return {...out,problem,shape,fault:error.fault,usagePatch:{writingProblem:problem,capacityRepairs,...(narrow?{narrow}:{}),...(candidate?{planDraft:candidate}:{})},
      results:calls.map(call=>answer(call,{ok:false,error:problem}))};
  }
}
