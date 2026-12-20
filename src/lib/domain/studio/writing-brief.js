import {divide,MANUSCRIPT_LIMIT,prepareManuscript,sourceText} from "../../video/manuscript.js";
import {requestedSeconds} from "../../video/film-pacing.js";
import {directBrief} from "../../video/animation-director.js";
import {TIMELINE_SLOTS,validFilmSeconds} from "../../video/shot-plan.js";
import {storyPlan} from "../../video/film-story.js";
import {compactPhrase,quantities} from "./manuscript-plan.js";

export const requireWriting=(ok,reason)=>{if (!ok) throw new Error(reason);};
export function copyField(value,max,key) {
  requireWriting(typeof value==="string" && value.trim() && value.length<=max && !/[\0\uD800-\uDFFF]/u.test(value),
    "Supply "+key+" in at most "+max+" characters.");
  return value.trim();
}

// Numbered blocks are addresses in the untouched input, never semantic
// boundaries. A direction can start halfway through a block and span several.
export function writingInput(input) {
  const text=input.source?.text ?? input.raw;
  const spans=input.source?.parts ?? divide(text,18,text.split(/\r?\n/u).length<=160,400);
  // Excessive whitespace should never cause a blank planning request.
  if (!spans.length) return [{id:1,start:0,end:text.length,text}];
  return spans.map(({start,end},i)=>({id:i+1,start,end,text:text.slice(start,end)}));
}

export function resolveWritingInput(input,{kind,instructions}) {
  const raw=input.source?.text ?? input.raw;
  const blocks=writingInput(input);
  requireWriting(Array.isArray(instructions) && ["topic","source","mixed"].includes(kind),"Classify the complete input.");
  requireWriting(kind==="mixed"?instructions.length:!instructions.length,"Only mixed input needs instruction excerpts.");
  if (input.source) {
    requireWriting(kind==="source","Honor the author's two separate fields.");
    return {source:input.source,brief:input.raw,mapping:blocks.map(b=>b.id)};
  }
  if (kind==="topic") {
    requireWriting(raw.length<=4000,"A topic is at most 4000 characters. Identify the manuscript or ask the author.");
    return {brief:raw,mapping:[]};
  }
  const removed=[];
  for (const item of instructions) {
    const block=Number.isInteger(item?.block) && blocks[item.block-1];
    const phrase=item?.text;
    requireWriting(block && typeof phrase==="string" && phrase.trim() && phrase.length<=4000,"Quote the full instruction, including separators, from its starting block.");
    const start=raw.indexOf(phrase,block.start);
    requireWriting(start>=block.start && start<block.end && start>=(removed.at(-1)?.end || 0),
      "Instruction excerpts must match input exactly, in order without overlap. Check starting block.");
    const repeat=raw.indexOf(phrase,start+1);
    requireWriting(repeat===-1 || repeat>=block.end,"Ambiguous excerpt. Include distinctive adjacent punctuation or ask the author.");
    removed.push({start,end:start+phrase.length});
  }
  const brief=removed.map(s=>raw.slice(s.start,s.end).trim()).join("\n");
  requireWriting(brief.length<=4000,"Separate at most 4000 characters of instructions.");
  let text="";
  const mapping=[],parts=[];
  for (const block of blocks) {
    let at=block.start;
    const start=text.length;
    for (const cut of removed) {
      if (at>=block.end || cut.start>=block.end) break;
      if (cut.end<=at) continue;
      if (cut.start>at) text+=raw.slice(at,cut.start);
      at=Math.min(cut.end,block.end);
    }
    text+=raw.slice(at,block.end);
    if (!text.slice(start).trim()) continue;
    parts.push({start:parts.at(-1)?.end || 0,end:text.length});
    mapping[block.id-1]=parts.length;
  }
  requireWriting(text.trim() && text.length<=MANUSCRIPT_LIMIT,"Keep 1–12000 source characters. Never truncate. Ask to split longer sources.");
  parts.at(-1).end=text.length;
  return {brief,mapping,source:{mode:"guided",level:"auto",name:"",locks:[],text,parts,limit:input.limit}};
}

export function verifyNumbers(source,refs,copy) {
  if (!source) return;
  const supported=new Set(refs.flatMap(n=>quantities(sourceText(source,source.parts[n-1]))));
  requireWriting(quantities(copy).every(n=>supported.has(n)),"Check figures against cited blocks. Do not introduce unsupported numbers or percentages.");
}

export function planWriting(input,args,direction,followups=[]) {
  const {source,brief,mapping}=resolveWritingInput(input,args);
  const method=args.treatment;
  const allowed=source?.level==="summary"?["adapt","digest"]:source?["adapt","expand","digest","polish","verbatim"]:["create"];
  requireWriting(allowed.includes(method),"Choose one of "+allowed.join(", ")+" for this input.");
  const requests=[brief,...followups];
  if (method==="digest" || method==="verbatim") {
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
    settings[key]=quote;
  }
  if (settings.duration && input.flexible) {
    const stated=requestedSeconds(settings.duration);
    requireWriting(validFilmSeconds(args.seconds) && (stated===null || stated===args.seconds),"Use a supported film duration or ask about the length constraint.");
    settings.seconds=args.seconds;
  }
  if (settings.shots) {
    const stated=directBrief(settings.shots).requestedShots;
    requireWriting(Number.isInteger(args.count) && args.count>0 && args.count<=TIMELINE_SLOTS && (!stated || stated===args.count),"Give the actual requested shot count.");
    settings.count=args.count;
  }
  const meta={brief,method,settings,title:copyField(args.title,60,"title"),intent:copyField(args.intent,200,"intent"),
    audience:copyField(args.audience,100,"audience"),voice:copyField(args.voice,150,"voice and viewpoint"),
    genre:copyField(args.genre,48,"genre"),language:copyField(args.language,20,"language"),style:input.style || ""};
  if (method==="verbatim") {
    const result=prepareManuscript({...source,mode:"exact",level:"rewrite"},{limit:input.limit,
      capacity:direction.voiced?direction.voiceInputs:undefined,duration:input.flexible?settings.seconds:input.seconds});
    requireWriting(!result.error,"Ask the author to adjust the voice or duration. Never shorten a verbatim manuscript.");
    return {meta,source:{...result.source,editorial:{origin:source.level,intent:meta.intent,treatment:method}}};
  }
  const story=storyPlan(args);
  if (settings.count) requireWriting(story.beats.length<=settings.count,"Fit the ideas to the requested shot count.");
  for (const beat of story.beats) delete beat.line;
  const used=new Set(),facts=[],citations=story.beats.map(()=>[]);
  const refs=ids=>{
    requireWriting(Array.isArray(ids) && ids.length>0 && ids.every(n=>Number.isInteger(n) && mapping[n-1]),"Use original block numbers containing source text.");
    return [...new Set(ids.map(n=>mapping[n-1]))];
  };
  const omissions=[];
  if (source) {
    for (const [i,beat] of args.beats.entries()) {
      requireWriting(Array.isArray(beat.facts) && beat.facts.length,"Give specific claims, examples or limitations with source blocks for each idea.");
      for (const item of beat.facts) {
        const parts=refs(item.blocks);
        const meaning=copyField(item.meaning,220,"fact and its attribution");
        verifyNumbers(source,parts,meaning);
        facts.push({id:facts.length+1,beat:i+1,parts,meaning,kind:copyField(item.kind,36,"evidence type")});
        for (const n of parts) used.add(n);
        citations[i]=[...new Set([...citations[i],...parts])];
      }
    }
    for (const row of args.omissions || []) {
      const parts=refs(row.blocks);
      requireWriting(parts.every(n=>!used.has(n)),"Omit only wholly unused source blocks once.");
      parts.forEach(n=>used.add(n));
      omissions.push({parts,reason:copyField(row.reason,150,"omission reason")});
    }
    const missing=mapping.flatMap((n,i)=>n && !used.has(n)?[i+1]:[]);
    requireWriting(!missing.length,"Account for missing blocks "+missing.join(", ")+" through facts or justified omissions.");
    if (method==="polish") {
      requireWriting(!omissions.length && citations.flat().every((n,i,a)=>!i || n>=a[i-1]),"Keep every part in order in light editing.");
    }
  }
  if (direction.voiced) requireWriting(story.beats.length<=direction.voiceInputs,"Combine ideas to fit the available voice clips.");
  return {meta,story,facts,source:source && {...source,citations,editorial:{origin:source.level,treatment:method,intent:meta.intent,omissions,facts}}};
}

// Audit evidence is located in the finished speech, never prewritten wording
// imposed on the writer. One reviewer can cite a sentence for several facts.
export function checkedParagraph(paragraphs,row) {
  const key=compactPhrase(copyField(row.excerpt,120,"a short quote from the revised narration"));
  const paragraph=Number.isInteger(row.paragraph) && paragraphs[row.paragraph-1];
  requireWriting(key && typeof paragraph?.text==="string" && compactPhrase(paragraph.text).includes(key),"Quote the actual revised narration at the stated paragraph.");
  return paragraph;
}

export function auditEvidence(facts,paragraphs,checks) {
  const checked=new Set();
  for (const row of checks || []) {
    const paragraph=checkedParagraph(paragraphs,row);
    requireWriting(Array.isArray(row.facts) && row.facts.length,"Identify the fact IDs verified by this excerpt.");
    for (const n of row.facts) {
      requireWriting(Number.isInteger(n) && facts[n-1]?.beat===paragraph.beat,"Check the fact and paragraph numbers in the revised script.");
      checked.add(n);
      paragraph.sourceParts=[...new Set([...(paragraph.sourceParts || []),...facts[n-1].parts])];
    }
  }
  // Figures explicitly retained in a fact must survive the rewrite. The
  // reviewer may cite several phrases or paragraphs for a single claim.
  const spoken=new Map();
  for (const p of paragraphs) {
    if (!spoken.has(p.beat)) spoken.set(p.beat,new Set());
    for (const n of quantities(p.text)) spoken.get(p.beat).add(n);
  }
  for (const f of facts) {
    requireWriting(quantities(f.meaning).every(n=>spoken.get(f.beat)?.has(n)),"Restore the figures and qualifications of fact "+f.id+" using the original digits.");
  }
  const missing=facts.filter(f=>!checked.has(f.id));
  requireWriting(!missing.length,"Restore and verify missing facts "+missing.map(f=>f.id).join(", "));
}
