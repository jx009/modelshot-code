const letters = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");

// One plain-text request per take. A punctuation mark already gives the
// speaker a phrasing cue. Adding a timed break can make it pause twice.
export function cosyDelivery(text) {
  const chinese=(text.match(/\p{Script=Han}/gu) || []).length;
  const latin=(text.match(/[A-Za-z]/g) || []).length;
  const mixed=latin>0 && chinese>=4 && chinese>=latin &&
    !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text);
  return {text,enable_ssml:false,...(mixed?{language_hints:["zh"]}:{})};
}

// Review only. Never rewrite the script, cut audio or resubmit a paid take.
// Match punctuation on the normalized transcript, even if a provider groups
// several letters into one word or returns individual Chinese characters.
export function displacedPause(text,words,seconds,pauses) {
  if (!words?.length || !Number.isFinite(seconds) || !Array.isArray(pauses) ||
      !pauses.length || !pauses.every(Number.isFinite)) return false;
  const breaks=new Set();
  let script="";
  for (const c of text) {
    if (/[\p{P}\p{S}\r\n]/u.test(c)) breaks.add(script.length);
    script+=letters(c);
  }
  const gaps=[];
  let spoken="",last=0;
  for (const {word,beginTime,endTime} of words) {
    const token=letters(word);
    if (!token) continue;
    if (!Number.isFinite(beginTime) || !Number.isFinite(endTime) || beginTime<0 || beginTime<last-.04 ||
        endTime<beginTime || endTime>seconds+.1) return false;
    if (spoken) gaps.push({at:spoken.length,from:last,to:beginTime});
    spoken+=token;
    last=endTime;
  }
  if (spoken!==script) return false;
  // A long gap inside a phrase, or a pause that arrived a short word late
  // after an unvoiced punctuation boundary. Require decoded silence as well.
  let missed;
  for (const {at,from,to} of gaps) {
    if (breaks.has(at)) {
      missed=to-from<.08 && !pauses.some(p=>Math.abs(p-from)<.14) ? at : undefined;
      continue;
    }
    const late=missed!=null && at-missed<=8 && to-from>=.2;
    if ((to-from>=.45 || late) && pauses.some(p=>p>=from-.05 && p<=to+.05)) return true;
  }
  return false;
}
