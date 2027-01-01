import {divide,MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT,prepareManuscript} from "../../video/manuscript.js";
import {readingTime,requestedSeconds} from "../../video/film-pacing.js";
import {directBrief} from "../../video/animation-director.js";
import {MAX_FILM_SECONDS,TIMELINE_SLOTS,validFilmSeconds} from "../../video/shot-plan.js";
import {storyPlan} from "../../video/film-story.js";
import {outsideScript,readTimedScript} from "../../video/timed-script.js";
import {productionBrief} from "../../video/writing-brief.js";
import {alignCues,beatCues,cueParts,wholeFilm} from "../../video/script-cues.js";
import {compactPhrase} from "./manuscript-plan.js";
import {indexFigures,missingFigures,supportedFigures,unmatchedFigures} from "./narration-figures.js";

export class WritingError extends Error {}
// These conflicts belong to the author. Retrying the same model arguments
// cannot make a locked manuscript shorter or change an explicit duration.
export class WritingConstraint extends WritingError {
  constructor(reason,estimated,seconds) {
    super("Author constraint: "+reason+" (maximum "+MANUSCRIPT_LIMIT+" characters, "+MAX_FILM_SECONDS+" seconds).");
    Object.assign(this,{reason,estimated,seconds});
  }
}
export class DraftCapacityError extends WritingError {}
export const requireWriting=(ok,reason)=>{if (!ok) throw new WritingError(reason);};
export const validCopy=(value,max)=>typeof value==="string" && !!value.trim() && value.length<=max && !/[\0\uD800-\uDFFF]/u.test(value);
export function copyField(value,max,key) {
  requireWriting(validCopy(value,max),"Supply "+key+" in at most "+max+" characters.");
  return value.trim();
}

// A storyboard in the requirements describes pictures for the separate
// manuscript. Otherwise look for one among the directions and copy.
export function storyboardIn(input) {
  // The verbatim editor separates production notes. Even timestamps inside
  // the spoken field are literal, only the notes can contain picture cues.
  const text=input.source?.text ?? input.raw;
  const parsed=input.source?.mode==="exact"?null:readTimedScript(text);
  const script=parsed && !parsed.timed && productionBrief(text)?null:parsed;
  const notes=input.source && !script?.scripted?readTimedScript(input.raw):null;
  return notes?{script:notes,separate:true}:script?{script}:null;
}

// With the pictures in the requirements, times in the manuscript only say when
// each line is spoken. Keep the author's lines and drop the marks.
export function untimedCopy(raw,text) {
  const script=readTimedScript(text);
  if (!script || script.scripted || !readTimedScript(raw)) return text;
  return [text.slice(0,Math.min(script.head,script.cues[0].from)),...script.cues.map(cue=>text.slice(cue.body,cue.to)),text.slice(script.cues.at(-1).to)]
    .map(part=>part.trim()).filter(Boolean).join("\n");
}
export function untimedSource(raw,source) {
  const text=untimedCopy(raw,source.text);
  return text===source.text?source:prepareManuscript({...source,text},{limit:source.limit}).source || source;
}

// Numbered blocks are addresses in the untouched input, never semantic
// boundaries. A direction can start halfway through a block and span several.
// Only a storyboard cue is a block of its own, so it can be left out whole.
export function writingInput(input) {
  const text=input.source?.text ?? input.raw;
  const found=storyboardIn(input),spans=[];
  const split=(from,to)=>{
    const part=text.slice(from,to);
    if (from && !part.trim()) return;
    const rows=divide(part,18,part.split(/\r?\n/u).length<=160,400);
    // Excessive whitespace should never cause a blank planning request.
    for (const {start,end} of rows.length?rows:[{start:0,end:part.length}]) spans.push({start:from+start,end:from+end});
  };
  if (found && !found.separate) {
    let at=0;
    for (const cue of found.script.cues) {
      const start=cue.id===1?found.script.head:cue.from;
      if (start>at) split(at,start);
      spans.push({start,end:cue.to,cue:cue.id});
      at=cue.to;
    }
    if (at<text.length) split(at,text.length);
  } else if (input.source?.parts) spans.push(...input.source.parts);
  else split(0,text.length);
  return spans.map(({start,end,cue},i)=>({id:i+1,start,end,text:text.slice(start,end),...(cue?{cue}:{})}));
}

export function resolveWritingInput(input,{kind,instructions=[],storyboard,treatment}) {
  const raw=input.source?.text ?? input.raw;
  const blocks=writingInput(input);
  const found=storyboardIn(input),script=found?.script;
  if (input.source?.mode==="exact") {
    return {source:input.source,mapping:blocks.map(b=>b.id),typed:input.raw,
      ...(script?{brief:outsideScript(input.raw,script),script}:{brief:input.raw})};
  }
  requireWriting(Array.isArray(instructions) && ["topic","source","mixed"].includes(kind),"Classify the complete input.");
  // The planner judges what the marked lines are. Requirements are never read
  // aloud, whatever it answers.
  const use=!script?"none":["visual","spoken","none"].includes(storyboard) && !(found.separate && storyboard==="spoken")?storyboard:
    found.separate?"visual":script.kind;
  if (use==="none") requireWriting(kind==="mixed"?instructions.length:!instructions.length,"Only mixed input needs instruction excerpts.");
  if (found?.separate || input.source && use==="none") {
    requireWriting(kind==="source" || use==="visual","Honor the author's two separate fields.");
    return {source:input.source,mapping:blocks.map(b=>b.id),typed:input.raw,
      ...(use==="visual"?{brief:outsideScript(input.raw,script),script}:{brief:input.raw})};
  }
  if (kind==="topic" && use==="none") {
    // A mistaken topic classification must not discard a long manuscript.
    // Only an explicitly titled production brief can use the full prompt.
    requireWriting(raw.length<=MIXED_INPUT_LIMIT,"A production brief is at most "+MIXED_INPUT_LIMIT+" characters.");
    requireWriting(raw.length<=4000 || productionBrief(raw),"A topic is at most 4000 characters. Identify the manuscript or ask the author.");
    return {brief:raw,mapping:[]};
  }
  // Labelled narration is the whole spoken text. Everything around it, like a
  // storyboard without a manuscript, is direction.
  const directed=use==="visual" && (script.scripted || kind==="topic");
  const removed=[];
  if (kind!=="mixed" || directed) instructions=[];
  for (const item of instructions) {
    let block=Number.isInteger(item?.block) && blocks[item.block-1];
    const phrase=item?.text;
    requireWriting(typeof phrase==="string" && phrase.trim() && phrase.length<=4000,"Quote the full instruction, including separators, from its starting block.");
    // The exact bytes, not a guessed delimiter, define a cut. Repair a wrong
    // block number only when the whole quote occurs once in the entire input.
    const unique=raw.indexOf(phrase);
    if (unique>=0 && raw.indexOf(phrase,unique+1)===-1) block=blocks.find(b=>b.start<=unique && unique<b.end);
    requireWriting(block,"Identify the starting block of the quoted instructions.");
    const start=raw.indexOf(phrase,block.start);
    requireWriting(start>=block.start && start<block.end && start>=(removed.at(-1)?.end || 0),
      "Instruction excerpts must match input exactly, in order without overlap. Check starting block.");
    const repeat=raw.indexOf(phrase,start+1);
    requireWriting(repeat===-1 || repeat>=block.end,"Ambiguous excerpt. Include distinctive adjacent punctuation or ask the author.");
    removed.push({start,end:start+phrase.length});
  }
  const cues=use==="visual"?blocks.filter(block=>block.cue):[];
  // An excerpt can run across the storyboard, which is kept separately.
  const excerpt=({start,end})=>cues.reduceRight((rows,cue)=>rows.flatMap(row=>cue.end<=row.start || cue.start>=row.end?[row]:
    [{start:row.start,end:cue.start},{start:cue.end,end:row.end}].filter(part=>part.end>part.start)),[{start,end}]);
  const directions=directed?outsideScript(raw,script):removed.flatMap(excerpt).map(s=>raw.slice(s.start,s.end).trim()).filter(Boolean).join("\n");
  requireWriting(directed && script.scripted || directions.length<=4000,"Separate at most 4000 characters of instructions.");
  const brief=[input.source?input.raw:"",directions].filter(s=>s.trim()).join("\n");
  const typed=[brief,...cues.map(block=>block.text.trim())].filter(Boolean).join("\n");
  let text="";
  const mapping=[],parts=[],starts={};
  for (const block of blocks) {
    let at=block.start;
    const start=text.length;
    if (use!=="none" && block.cue) {
      const cue=script.cues[block.cue-1];
      const line=(use==="spoken"?raw.slice(cue.body,cue.to):cue.speech).trim();
      if (!line) continue;
      if (text && !text.endsWith("\n")) text+="\n";
      starts[cue.id]=text.length;
      text+=line+"\n";
    } else if (directed) continue;
    else {
      for (const cut of removed) {
        if (at>=block.end || cut.start>=block.end) break;
        if (cut.end<=at) continue;
        if (cut.start>at) text+=raw.slice(at,cut.start);
        at=Math.min(cut.end,block.end);
      }
      text+=raw.slice(at,block.end);
    }
    if (!text.slice(start).trim()) continue;
    parts.push({start:parts.at(-1)?.end || 0,end:text.length});
    mapping[block.id-1]=parts.length;
  }
  if (use==="visual" && !text.trim()) {
    if (treatment==="verbatim") throw Object.assign(new WritingError("Only the storyboard was supplied. The author lets you write its narration. Use treatment create with one beat per cue."),{missing:true});
    return {brief,typed,mapping:[],script};
  }
  requireWriting(text.trim(),"Keep the original text, excluding only the author's instructions.");
  if (text.length>MANUSCRIPT_LIMIT && !input.condense) throw new WritingConstraint("length");
  parts.at(-1).end=text.length;
  const {level="auto",name=""}=input.source || {};
  // Lines the author wrote for the voice are already the final wording.
  return {brief,mapping,source:{mode:"guided",level,name,locks:[],text,parts,limit:input.limit},
    ...(use==="none"?{}:{typed,worded:use==="spoken" || script.scripted}),...(use==="visual"?{script,starts}:{})};
}

// Where each picture begins in an unchanged manuscript, as the planner read
// it. An incomplete or shuffled answer is dropped, then lengths are compared.
function plannedStarts(rows,cues,source,mapping) {
  const starts={};
  let last=-1;
  for (const {id} of cues) {
    const block=Array.isArray(rows) && rows.find(row=>row?.cue===id)?.block;
    const part=block && source.parts[mapping[block-1]-1];
    if (!id || !part || part.start<last) return {};
    // One passage can play under several pictures.
    if (part.start>last) starts[id]=last=part.start;
  }
  return starts;
}

// The author was asked for these words so that they could be read out. That
// is settled until they say something else.
export const readAsWritten=(input,followups=[])=>input?.source?.mode==="exact" ||
  (!!input?.final && !!input.source && !followups.length);

const copyName="(?:原稿|原文|文稿|稿子|稿件|口播稿|讲稿|台词|文案|稿)";
const aloud="(?:配音|朗读|念|读|播报|口播|旁白)";
const exactWords=new RegExp([
  "(?:严格|完全|直接)?(?:按照|依照|遵照|对照|照着?|依|按)(?:我?(?:给|写|提供)?的?|下面的?|以下的?|上面的?|这[份篇段])?"+copyName+"(?:原话|原句|文字)?(?:逐字|逐句|原样|直接|一字不[改差漏动]地?|来|进行)*"+aloud,
  "(?:逐字逐句|逐字|逐句|一字不[改差漏动]|原封不动|原样|原文|照着?)地?"+aloud,
  "(?:不要|别|不得|不许|不能|不可|请勿|勿)(?:擅自|随意|再)?(?:改动|改写|修改|删改|增删|更改|润色|改)(?:任何|我的)*(?:"+copyName+"|文字|原话|一个字)(?=\\s*(?:$|[，,。；;！!？?\\n]))",
  "\\bword[- ]for[- ]word\\b","\\bverbatim\\b",
  "\\bread (?:my|the|this) (?:script|manuscript|text) (?:exactly|as (?:it )?is|as written)\\b",
  "\\b(?:do not|don['’]t|never) (?:change|rewrite|edit|alter|paraphrase) (?:a word|(?:my|the|this) (?:script|manuscript|words|wording|text))\\b"
].join("|"),"giu");
const refused=/(?:不|别|勿|无需|无须|没必要|避免|\bnot?\b|\bnever\b|\bwithout\b|n['’]t\b)[^，,。；;！!？?\n]{0,16}$/iu;
// Points the planner at the author's own words. It still reads the whole
// direction, since another sentence can take the request back.
export function exactRequest(text) {
  for (const {0:found,index} of text.matchAll(exactWords)) {
    const before=text.slice(0,index).match(/[^，,。；;！!？?\n]*$/u)[0];
    if (refused.test(before)) continue;
    return (before+found+text.slice(index+found.length).match(/^[^，,。；;！!？?\n]*/u)[0]).trim().slice(0,180);
  }
}

export function planWriting(input,args,direction,followups=[]) {
  const {source,brief,typed=brief,mapping,script,starts,worded}=resolveWritingInput(input,args);
  const settled=readAsWritten(input,followups);
  // Without a manuscript, the narration for a storyboard has to be written.
  // What the author chose is a fact, not something to work out again. Keeping
  // every word means the manuscript is read as written. Allowing a shorter
  // version means it is adapted. Neither choice depends on what the planner
  // returns, so neither can send its reply back.
  const chosen=!source?null:settled || input.keepWords?"verbatim":
    input.condense && !["digest","adapt"].includes(args.treatment)?"adapt":null;
  const method=script && !source?"create":chosen || args.treatment;
  const allowed=source?.level==="summary"?["adapt","digest"]:source?["adapt","expand","digest","polish","verbatim"]:["create"];
  requireWriting(allowed.includes(method),"Choose one of "+allowed.join(", ")+" for this input.");
  const general=[brief,...followups],requests=[typed,...general];
  if (method==="digest" && !input.condense || method==="verbatim" && !worded && !chosen) {
    const basis=copyField(args.basis,180,"a positive request for this treatment");
    requireWriting(requests.some(text=>text.includes(basis)),"Quote the author's actual request, never the source, in basis.");
  }
  const settings={};
  // Only author directions can change controls. Model output can disable
  // defaults, never enable paid services or change a chosen provider.
  for (const key of ["duration","shots","mute","noMusic","noVoice","noEffects","noCaptions"]) {
    const quote=args.controls?.[key];
    if (!quote) continue;
    requireWriting(typeof quote==="string" && quote.trim() && requests.some(s=>s.includes(quote)),"Quote the exact "+key+" directive from the instructions.");
    // "12–23秒" or an empty narration cell belongs to one cue, not to the film.
    if (script && (script.scripted || key==="duration" || key==="shots") && !general.some(s=>s.includes(quote))) continue;
    settings[key]=quote;
  }
  if (input.autoTiming) delete settings.duration;
  const voiced=direction.voiced && (!settings.mute && !settings.noVoice || !!input.manual?.includes("voice"));
  const storyboard=script && {cues:(worded?script.cues:wholeFilm(script)).map(({id,at,start,end,picture})=>({id,at,start,end,picture})),natural:voiced};
  if (storyboard?.natural) {
    // Written-in seconds are a rough plan. Speech is never stretched or cut to
    // meet them, so the recorded voice decides how long each picture stays.
    const target=!input.flexible?input.seconds:settings.duration?requestedSeconds(settings.duration) ?? args.seconds:script.stated;
    if (validFilmSeconds(target)) storyboard.target=target;
  } else if (settings.duration && input.flexible) {
    const stated=requestedSeconds(settings.duration);
    if (stated>MAX_FILM_SECONDS) throw new WritingConstraint("requested",stated);
    requireWriting(validFilmSeconds(args.seconds) && (stated===null || stated===args.seconds),"Use a supported film duration or ask about the length constraint.");
    settings.seconds=args.seconds;
  } else if (script?.timed && !source && input.flexible) settings.seconds=script.stated || script.cues.at(-1).end;
  // Once the author and the source have been identified, a missing title or
  // a bad shot count cannot make an overlong verbatim reading fit.
  const capacity=direction.voiced?direction.voiceInputs:undefined;
  const reading=method==="verbatim" && prepareManuscript({...source,mode:"exact",level:"rewrite"},{limit:input.limit,
    capacity,duration:storyboard?.natural?undefined:input.flexible?settings.seconds:input.seconds});
  if (reading.error) throw new WritingConstraint(reading.error,reading.estimated,settings.seconds || input.seconds);
  if (settings.shots) {
    const stated=directBrief(settings.shots).requestedShots;
    // "每段对应一个镜头" is a rule, not a number.
    if (stated || args.count!=null) {
      requireWriting(Number.isInteger(args.count) && args.count>0 && args.count<=TIMELINE_SLOTS && (!stated || stated===args.count),"Give the actual requested shot count.");
      settings.count=args.count;
    } else delete settings.shots;
  }
  const meta={brief,method,settings,title:copyField(args.title,60,"title"),intent:copyField(args.intent,200,"intent"),
    audience:copyField(args.audience,100,"audience"),voice:copyField(args.voice,150,"voice and viewpoint"),
    genre:copyField(args.genre,48,"genre"),language:copyField(args.language,20,"language"),style:input.style || "",
    ...(storyboard?{storyboard}:{})};
  if (reading) {
    if (storyboard) {
      const {cues}=storyboard,{text,parts}=reading.source;
      const known=script.scripted?starts:plannedStarts(args.cues,cues,source,mapping);
      const bound=cueParts(text,cues,{starts:known,limit:Math.min(400,input.limit || 400),capacity});
      if (bound) reading.source.parts=bound.parts;
      storyboard.links=bound?.links || alignCues(cues,parts.map(part=>readingTime(text.slice(part.start,part.end))));
    }
    return {meta,typed,source:{...reading.source,editorial:{origin:source.level,intent:meta.intent,treatment:method}}};
  }
  if (storyboard) storyboard.beats=beatCues(args.beats,storyboard.cues);
  const story=storyPlan(args);
  if (settings.count) requireWriting(story.beats.length<=settings.count,"Fit the ideas to the requested shot count.");
  for (const beat of story.beats) delete beat.line;
  const used=new Set(),facts=[],citations=story.beats.map(()=>[]);
  const refs=ids=>{
    requireWriting(Array.isArray(ids) && ids.length>0 && ids.every(n=>Number.isInteger(n) && mapping[n-1]),"Use original block numbers containing source text.");
    return [...new Set(ids.map(n=>mapping[n-1]))];
  };
  const omissions=[];
  let pendingBlocks=[];
  if (source) {
    const index=indexFigures(source),unsupported=[];
    for (const [i,beat] of args.beats.entries()) {
      requireWriting(Array.isArray(beat.facts) && beat.facts.length,"Give specific claims, examples or limitations with source blocks for each idea.");
      for (const item of beat.facts) {
        const parts=refs(item.blocks);
        const meaning=copyField(item.meaning,220,"fact and its attribution");
        const missing=unmatchedFigures(index,parts,meaning);
        if (missing.length) unsupported.push("beat "+(i+1)+", fact "+(facts.length+1)+": "+missing.join(", "));
        facts.push({id:facts.length+1,beat:i+1,parts,meaning,kind:copyField(item.kind,36,"evidence type")});
        for (const n of parts) used.add(n);
        citations[i]=[...new Set([...citations[i],...parts])];
      }
    }
    // Name every figure at once. One per attempt costs a request for each.
    requireWriting(!unsupported.length,"Fix unsupported numbers in "+unsupported.slice(0,12).join("; ")+
      ". For each, cite the original block that states this figure, or correct the claim to what the cited blocks say.");
    for (const row of args.omissions || []) {
      const parts=refs(row.blocks);
      requireWriting(parts.every(n=>!used.has(n)),"Omit only wholly unused source blocks once.");
      parts.forEach(n=>used.add(n));
      omissions.push({parts,reason:copyField(row.reason,150,"omission reason")});
    }
    pendingBlocks=mapping.flatMap((n,i)=>n && !used.has(n)?[i+1]:[]);
    requireWriting(!pendingBlocks.length || args.more===true,"Account for missing blocks "+pendingBlocks.join(", ")+" through facts or justified omissions.");
    if (method==="polish") {
      requireWriting(!omissions.length && citations.flat().every((n,i,a)=>!i || n>=a[i-1]),"Keep every part in order in light editing.");
    }
  }
  if (direction.voiced) requireWriting(story.beats.length<=direction.voiceInputs,"Combine ideas to fit the available voice clips.");
  return {meta,typed,story,facts,pendingBlocks,source:source && {...source,citations,editorial:{origin:source.level,treatment:method,intent:meta.intent,omissions,facts}}};
}

// Audit evidence is located in the finished speech, never prewritten wording
// imposed on the writer. One reviewer can cite a sentence for several facts.
export function checkedParagraph(paragraphs,row) {
  const key=compactPhrase(copyField(row.excerpt,120,"a short quote from the revised narration"));
  const paragraph=Number.isInteger(row.paragraph) && paragraphs[row.paragraph-1];
  const matches=p=>key && typeof p?.text==="string" && compactPhrase(p.text).includes(key);
  if (matches(paragraph)) return paragraph;
  // Edits often shift the following paragraph numbers. Rebind a distinctive
  // spoken quote only if there is a single possible destination.
  const candidates=key.length>=4?paragraphs.filter(matches):[];
  requireWriting(candidates.length===1,"Quote the actual revised narration at the stated paragraph.");
  return candidates[0];
}

// The application finds each quote. An excerpt counts where the fact's own
// idea speaks it, whatever paragraph number came with it. Every fact that
// stays pending gets a reason, so one reply can repair all of them.
export function auditEvidence(facts,paragraphs,checks,blocked=new Set()) {
  const checked=new Map(),reasons=new Map();
  const spokenText=new Map(paragraphs.map(p=>[p,typeof p.text==="string"?compactPhrase(p.text):""]));
  for (const row of checks || []) {
    if (!Array.isArray(row?.facts) || !row.facts.length) continue;
    const key=validCopy(row.excerpt,120)?compactPhrase(row.excerpt):"";
    const stated=Number.isInteger(row.paragraph) && paragraphs[row.paragraph-1];
    const holds=p=>!!key && spokenText.get(p).includes(key);
    for (const n of row.facts) {
      const fact=Number.isInteger(n) && facts[n-1];
      if (!fact || checked.has(n)) continue;
      // A stated paragraph may hold a short quote. Elsewhere it must be distinctive.
      const paragraph=stated && stated.beat===fact.beat && holds(stated)?stated:
        (row.beat===fact.beat || key.length>=4) && paragraphs.find(p=>p.beat===fact.beat && holds(p));
      if (!paragraph) {
        reasons.set(n,!key?"the excerpt must be at most 120 characters copied from the narration":
          key.length>=4 && paragraphs.some(holds)?"the excerpt is spoken in another idea, but this fact belongs to idea "+fact.beat:
          "the excerpt is not in the narration of idea "+fact.beat);
        continue;
      }
      if (blocked.has(fact.beat)) {
        reasons.set(n,"idea "+fact.beat+" still has an unsupported number");
        continue;
      }
      checked.set(n,{facts:[n],paragraph:paragraphs.indexOf(paragraph)+1,excerpt:row.excerpt});
      reasons.delete(n);
      paragraph.sourceParts=[...new Set([...(paragraph.sourceParts || []),...fact.parts])];
    }
  }
  // Figures explicitly retained in a fact must survive the rewrite. The
  // reviewer may cite several phrases or paragraphs for a single claim.
  const spoken=new Map();
  for (const p of paragraphs) {
    if (!spoken.has(p.beat)) spoken.set(p.beat,new Set());
    for (const n of supportedFigures(p.text)) spoken.get(p.beat).add(n);
  }
  const lost=[];
  for (const f of facts) {
    const missing=missingFigures(f.meaning,n=>!!spoken.get(f.beat)?.has(n));
    if (!missing.length) continue;
    checked.delete(f.id);
    reasons.delete(f.id);
    lost.push("fact "+f.id+" in beat "+f.beat+": "+missing.join(", "));
  }
  const pendingFacts=facts.filter(f=>!checked.has(f.id)).map(f=>f.id);
  return {checks:[...checked.values()],pendingFacts,reasons,
    problem:lost.length?"Restore the figures and qualifications of "+lost.slice(0,12).join("; ")+".":undefined};
}
