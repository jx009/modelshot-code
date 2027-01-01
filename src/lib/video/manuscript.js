import {chapterTimes, narrationWeight, readingTime} from "./film-pacing.js";
import {MAX_FILM_SECONDS, millis, planSeconds} from "./shot-plan.js";

export const MANUSCRIPT_LIMIT = 7000;
export const MIXED_INPUT_LIMIT = MANUSCRIPT_LIMIT + 4000;
export const narrationLength = rows => rows.reduce((total,row)=>total+(row.narration?.length || 0),0);
export const usesEditorialPlan = source => source?.level==="auto" || source?.level==="summary";
// Exact scripts with demonstrations only use the workflow to inspect and match screens.
// They retain the same strict source/approval rules as a script without screens.
export const usesNarrationWorkflow = (source,hasScreens) => usesEditorialPlan(source) ||
  (!!hasScreens && source?.mode==="exact" && source.level==="rewrite");
export const sourceText = (source, part) => source.text.slice(part.start, part.end);
export const lockedPart = (source, number) => source.mode === "exact" || source.locks.includes(number);

export function lockedRanges(source, locks=source.locks) {
  return locks.map(number=>{
    const {start,end}=source.parts[number-1];
    return [start,end];
  });
}
export function sameRanges(source,ranges) {
  return ranges.length===source.locks.length && lockedRanges(source).every(([start,end],i)=>
    start===ranges[i][0] && end===ranges[i][1]);
}

export function spokenSeconds(text) {
  return Math.max(1, millis(readingTime(text) + .25), Math.ceil(narrationWeight(text) / 4.2 * 1000) / 1000);
}

// Offsets are UTF-16 indices, as used by the textarea and slice(). Keep every
// separator in the source, including blank lines, closing quotes and CRLF.
export function divide(text, target, respectLines, limit) {
  const ranges = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + limit);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end-1])) end--;
    const sample = text.slice(start, end);
    const marks = sample.matchAll(/(?:[。！？；!?;]+[”’」』"')）]*|\.(?=\s|$)|\r?\n)\s*/gu);
    let cut = 0;
    for (const match of marks) {
      const after = match.index + match[0].length;
      const line = sample.slice(0, after);
      if (!line.trim()) continue;
      const seconds = readingTime(line);
      if (seconds > target * 1.5 && cut) break;
      if (seconds > target * 1.8) break;
      cut = after;
      if (seconds >= target * .72 || (respectLines && match[0].includes("\n"))) break;
    }
    if (!cut && (end < text.length || readingTime(sample) > target * 1.8)) {
      // Prefer a clause or word boundary, even for an unpunctuated transcript.
      let soft = 0, seconds = 0, cursor = 0;
      for (const match of sample.matchAll(/[，、：,:]\s*|\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)) {
        const after = match.index + match[0].length;
        seconds += readingTime(sample.slice(cursor, after));
        cursor = after;
        if (seconds >= target * .6 && /[，、：,:]/.test(match[0])) soft = after;
        if (seconds >= target) { cut = soft || after; break; }
        if (/\s/.test(match[0])) soft = after;
      }
      cut ||= soft;
    }
    if (cut) end = start + cut;
    const value = text.slice(start,end);
    if (!value.trim()) return [];
    ranges.push({start, end, duration:spokenSeconds(value)});
    start = end;
  }
  return ranges;
}

// Shared by the estimate and server. Never accept offsets or timings from the
// client. Increase the target only when the independent voice inputs run out.
export function prepareManuscript(input, {duration, capacity, limit = 400} = {}) {
  const {text, name, mode, level = "rewrite", locks = []} = input;
  if (!text || text.length > MANUSCRIPT_LIMIT || !text.trim() || text.includes("\0") || /[\uD800-\uDFFF]/u.test(text)) return {error:"text"};
  const reading=readingTime(text);
  if (usesEditorialPlan(input)) {
    // A source passage is evidence. Its unabridged reading time and number of
    // paragraphs must never consume the limits reserved for recorded shots.
    if (mode!=="guided" || locks.length) return {error:"locks"};
    const parts=divide(text,18,text.split(/\r?\n/u).length<=160,400);
    if (!parts.length) return {error:"text"};
    // Quote against the source reading time. The director receives neither a
    // default compression ratio nor a target duration for an untimed request.
    const estimated=millis(Math.min(MAX_FILM_SECONDS,Math.max(1,reading)));
    return {source:{mode,text,name,level,locks:[],parts,limit:Math.min(400,Math.max(2,limit))},estimated,seconds:duration ?? estimated};
  }
  if (reading > MAX_FILM_SECONDS) return {error:"capacity",estimated:reading};
  const max = Math.min(400, Math.max(2,limit));
  let parts = divide(text, 10, true, max);
  const targetSeconds=mode==="exact" && duration>=reading ? Math.min(duration,MAX_FILM_SECONDS) : MAX_FILM_SECONDS;
  const fits=rows=>(!capacity || rows.length<=capacity) && planSeconds(rows)<=targetSeconds;
  if ((capacity && parts.length>capacity) || (!locks.length && !fits(parts))) {
    // Line breaks in imported articles need not each consume a mixer input.
    // Recut the original string so that repeated compaction never loses text.
    const budget=reading/Math.max(1,capacity || parts.length);
    for (const seconds of [13,17,22,Math.max(30,budget*1.5),Math.max(45,budget*2),MAX_FILM_SECONDS]) {
      const compact = divide(text, seconds, false, max);
      if (compact.length && compact.length < parts.length) parts = compact;
      if (fits(parts)) break;
    }
  }
  if (!parts.length) return {error:"text"};
  if (capacity && parts.length > capacity) return {error:"tracks",estimated:planSeconds(parts)};
  if (new Set(locks).size!==locks.length || locks.some(n => !Number.isInteger(n) || n < 1 || n > parts.length)) return {error:"locks"};
  const source = {mode, text, name, level, locks, parts};
  const estimated = planSeconds(parts);
  const fixed = mode === "exact" || locks.length === parts.length;
  const seconds = duration ?? (level === "expand" && !fixed ? Math.max(estimated, Math.min(60, parts.length * 15)) : estimated);
  if (estimated > MAX_FILM_SECONDS || seconds > MAX_FILM_SECONDS) return {error:"capacity",estimated};
  if (seconds < parts.length * .5 || (fixed && seconds < estimated)) return {error:"duration",estimated};
  if (duration && fixed) {
    const times = chapterTimes(parts.map(part => ({narration:sourceText(source,part)})),seconds);
    parts.forEach((part,i) => {part.duration = times[i].duration;});
  }
  return {source, estimated, seconds};
}

// Explicit, user-authored corrections create a new source revision together
// with the production version. Preserve surrounding paragraph separators.
export function reviseManuscript(source, shot, narration) {
  const part=source?.parts[shot.sourcePart-1];
  if (!part || !shot.verbatim || sourceText(source,part)!==shot.narration || !narration?.trim() || narration.includes("\0")) return null;
  const before=shot.narration;
  const copy=before.slice(0,before.length-before.trimStart().length)+narration.trim()+before.slice(before.trimEnd().length);
  const delta=copy.length-before.length;
  if (copy.length>400 || source.text.length+delta>MANUSCRIPT_LIMIT) return null;
  const text=source.text.slice(0,part.start)+copy+source.text.slice(part.end);
  const parts=source.parts.map(row=>row===part ? {...row,end:row.end+delta,duration:spokenSeconds(copy)}
    : row.start>=part.end ? {...row,start:row.start+delta,end:row.end+delta} : row);
  return {...source,text,parts,revision:(source.revision || 1)+1,original:source.original ?? source.text};
}

export function intactManuscript(source, scenes) {
  return !!source && scenes.length === source.parts.length &&
    scenes.every((row,i) => row.sourcePart === i+1 && row.narration === sourceText(source,source.parts[i]));
}

// No raw source text is projected into the portable spec. It is retained on
// the owner's project so that later revisions can be compared with the input.
export function manuscriptGroups(source, scenes) {
  const groups = source.parts.map((part,i) => ({number:i+1, original:sourceText(source,part), rows:[]}));
  for (const row of scenes) groups[row.sourcePart-1]?.rows.push(row);
  return groups;
}

export function restorePart(rows, proposals, group, original) {
  const ids = new Set(group.rows.map(row => row.shotId));
  const first = rows.findIndex(row => ids.has(row.shotId));
  if (first < 0) return rows;
  const current = rows.filter(row => ids.has(row.shotId));
  const restored = original ? [{...rows[first], narration:group.original, sources:[],
    duration:Math.max(planSeconds(current),spokenSeconds(group.original))}] :
    proposals.filter(row => ids.has(row.shotId));
  const result = rows.filter(row => !ids.has(row.shotId));
  result.splice(first,0,...restored);
  return result;
}

// A reviewer can edit a guided line or revert an entire expansion. Never
// trust the client to supply an association between a shot and a source part.
export function approvedManuscript(plan, rows) {
  const {manuscript:source, scenes} = plan;
  const originals = new Map(scenes.map(row => [row.shotId,row]));
  if (usesEditorialPlan(source)) {
    if (source.mode!=="guided" || source.locks.length || !rows.length ||
        new Set(rows.map(row=>row.shotId)).size!==rows.length || rows.some(row=>!row.narration?.trim() || row.narration.length>400)) return null;
    // Summaries can be reordered, cut, joined and rewritten by the author.
    // Never attribute a new claim to a paragraph just because its slot survived.
    return rows.map(row=>{
      const original=originals.get(row.shotId);
      const copy={...row};
      delete copy.sourceParts;
      if (original?.sourceParts && row.narration.trim()===original.narration.trim()) copy.sourceParts=original.sourceParts;
      return copy;
    });
  }
  const result = [];
  const order = new Map(scenes.map((row,i)=>[row.shotId,i]));
  let previous = 0, index = -1;
  for (const row of rows) {
    const original = originals.get(row.shotId);
    const number = original?.sourcePart;
    const part = source.parts[number-1];
    if (!part || !row.narration?.trim() || (number !== previous && number !== previous+1)) return null;
    const next = order.get(row.shotId);
    if (next <= index) return null;
    index = next;
    const copy = sourceText(source,part);
    const verbatim = row.narration.trim() === copy.trim();
    if (lockedPart(source,number) && (!verbatim || previous === number)) return null;
    result.push({...row,sourcePart:number,narration:verbatim ? copy : row.narration.trim(),
      ...(lockedPart(source,number)?{verbatim:true,phraseTiming:"verbatim"}:{})});
    previous = number;
  }
  if (previous !== source.parts.length) return null;
  if (scenes.length !== result.length) {
    const initial=manuscriptGroups(source,scenes);
    for (const {number,original,rows:group} of manuscriptGroups(source,result)) {
      if (group.length !== initial[number-1].rows.length && !(group.length===1 && group[0].narration===original)) return null;
    }
  }
  return result;
}
