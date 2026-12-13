// Character offsets count Unicode code points (same convention as the local
// synthesizer). Never interpret upstream marks as executable content or text.
export function sentenceTiming(copy,seconds,raw,pauses=[]) {
  const chars=Array.from(copy.trim());
  if (!chars.length || !Number.isFinite(seconds) || seconds<=0) return null;
  if (Array.isArray(raw) && raw.length && raw.length<=24 && raw.every((pair,i)=>
    Array.isArray(pair) && pair.length===2 && pair.every(Number.isSafeInteger) && pair[0]>(i?raw[i-1][0]:0) &&
    pair[1]>(i?raw[i-1][1]:0)) && raw.at(-1)[0]===chars.length && Math.abs(raw.at(-1)[1]/1000-seconds)<.18) {
    return {kind:"sentence",marks:raw.map(([at,ms])=>[at,ms/raw.at(-1)[1]])};
  }
  if (!Array.isArray(pauses) || !pauses.length) return null;
  const marks=[];
  let last=0;
  for (let i=0;i<chars.length-1 && marks.length<23;i++) {
    if (!/[。！？;；!?]/u.test(chars[i]) && !(chars[i]==="." && /\s/.test(chars[i+1]))) continue;
    if (!chars.slice(i+1).some(c=>/[\p{L}\p{N}]/u.test(c))) break;
    const target=seconds*(i+1)/chars.length;
    const candidates=pauses.slice(0,96).filter(p=>Number.isFinite(p) && p>last+.18 && p<seconds-.18 && Math.abs(p-target)<=Math.min(.8,seconds*.15));
    if (!candidates.length) continue;
    last=candidates.sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0];
    marks.push([i+1,last/seconds]);
  }
  return marks.length ? {kind:"pause",marks:[...marks,[chars.length,1]]}:null;
}

export function sentenceChunks(scene,width,chunk) {
  const text=Array.from(scene.narration?.trim() || "");
  const marks=scene.voiceTiming?.marks;
  if (!scene.voiceId || !marks?.length || marks.at(-1)[0]!==text.length) return null;
  let before=0,start=0;
  const chunks=[];
  for (const [at,end] of marks) {
    for (const cue of chunk(text.slice(before,at).join(""),width)) chunks.push({text:cue.text,until:start+cue.until*(end-start)});
    before=at;start=end;
  }
  return chunks.length && chunks.length<=48?chunks:null;
}

// Audition the spoken script, never a manually corrected subtitle. Untimed
// scripts are divided at punctuation and clearly marked as approximate.
export function auditionLines(scene) {
  if (!scene?.narration?.trim()) return [];
  const chars=Array.from(scene.narration.trim());
  const offset=scene.voiceOffset || 0,length=scene.voiceDuration || scene.duration;
  let marks=scene.voiceTiming?.marks;
  if (marks?.at(-1)?.[0]!==chars.length) {
    marks=[];
    for (let i=0;i<chars.length-1;i++) {
      if ((/[。！？!?；;]/u.test(chars[i]) || chars[i]==='.' && /\s/.test(chars[i+1])) &&
          !/[。！？!?；;”’]/u.test(chars[i+1])) marks.push([i+1,(i+1)/chars.length]);
    }
    marks.push([chars.length,1]);
  }
  let begin=0,start=offset;
  const lines=[];
  for (const [at,until] of marks) {
    const text=chars.slice(begin,at).join('').trim(),end=offset+until*length;
    if (text) lines.push({text,start,end});
    start=end;begin=at;
  }
  return lines;
}

// Only use word boundaries for a complete normalized transcript match. Snap
// to recognizer boundaries, never display its transcription in place of copy.
export function wordAligned(chunks,review) {
  if (review?.status!=="matched" || !review.boundaries?.length || chunks.length<2) return chunks;
  let count=0,previous=0;
  const adjusted=[];
  for (const [i,cue] of chunks.entries()) {
    count+=cue.text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').length;
    const boundary=review.boundaries.find(([n])=>n===count);
    const until=i===chunks.length-1?1:boundary?.[1] ?? cue.until;
    if (!(until>previous && until<=1)) return chunks;
    adjusted.push({...cue,until});previous=until;
  }
  return adjusted;
}
