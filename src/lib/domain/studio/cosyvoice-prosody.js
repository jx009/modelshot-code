// The editor, billing and transcript checks all use the original plain text.
// Only the outgoing CosyVoice request may contain our own SSML.
const han = /\p{Script=Han}/u;
const initialism = /^([A-Z]{2,8})[ \t]*(?=\p{Script=Han})/u;
const letters = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const escapeXml = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&apos;");

function boundaries(text) {
  const result=[];
  if (!han.test(text) || /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)) return result;
  // Don't break on decimals, abbreviations, version numbers or list separators.
  for (const match of text.matchAll(/(?:[。！？!?；;]+|[，,]|\.(?=\s))[”’」』）"]*\s*/gu)) {
    const at=match.index+match[0].length;
    const next=text.slice(at);
    const acronym=initialism.exec(next)?.[1];
    const comma=/^[，,]/.test(match[0]);
    if (!next || !/^[\p{L}\p{N}“「『]/u.test(next) || (comma && !acronym)) continue;
    const clause=text.slice(result.at(-1)?.at || 0,match.index);
    if (match[0][0]==="." && /\b(?:[A-Za-z]\.)+[A-Za-z]$/.test(clause)) continue;
    if (!han.test(clause) || letters(clause).length<2) continue;
    result.push({at,acronym,ms:comma ? 180 : acronym ? 350 : /^[；;]/.test(match[0]) ? 160 : 240});
  }
  return result;
}

export function cosyDelivery(text) {
  // Use the language of the script, not the language of the enrolment clip.
  // Keep auto-detection for foreign-language copy and ambiguous mixed prose.
  const chinese=(text.match(/\p{Script=Han}/gu) || []).length;
  const mixed=chinese>=4 && chinese>=(text.match(/[A-Za-z]/g) || []).length &&
    !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text) && /\b[A-Z]{2,8}\b/.test(text);
  const plain=mixed ? {text,language_hints:["zh"]} : {text};
  const cuts=boundaries(text);
  if (!cuts.length || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text)) return plain;
  // Keep markup bounded even in punctuation-heavy scripts. Give the
  // higher-risk language switches priority. Never truncate the copy.
  for (const selected of [cuts,cuts.filter(cut=>cut.acronym)]) {
    if (!selected.length) break;
    let start=0,marked="<speak>";
    for (const {at,ms} of selected) {
      marked+=escapeXml(text.slice(start,at))+'<break time="'+ms+'ms"/>';
      start=at;
    }
    marked+=escapeXml(text.slice(start))+"</speak>";
    if (marked.length<=2000) return {...plain,text:marked,enable_ssml:true};
  }
  return plain;
}

// Flag a displaced pause only when a complete, monotone word transcript AND
// the decoded MP3 agree. A pause in “TCP，为什么” is intentional. A missing
// timestamp, normalized number or noisy recording alone is never an error.
export function displacedPause(text,words,seconds,pauses) {
  const cuts=boundaries(text).filter(b=>b.acronym);
  if (!cuts.length || !words?.length || !Array.isArray(pauses) || !pauses.length ||
      !pauses.every(Number.isFinite)) return false;
  const ends=new Map(),starts=new Map();
  let spoken="",last=0;
  for (const {word,beginTime,endTime} of words) {
    const token=letters(word);
    if (!token) continue;
    if (!Number.isFinite(beginTime) || !Number.isFinite(endTime) || beginTime<last-.04 ||
        endTime<beginTime || endTime>seconds+.1) return false;
    starts.set(spoken.length,beginTime);
    spoken+=token;
    last=endTime;
    ends.set(spoken.length,last);
  }
  if (spoken!==letters(text)) return false;
  return cuts.some(({at,acronym})=>{
    const before=letters(text.slice(0,at)).length,after=before+acronym.length;
    const prior=ends.get(before),first=starts.get(before),end=ends.get(after),next=starts.get(after);
    return first-prior<.08 && next-end>=.2 &&
      !pauses.some(p=>Math.abs(p-prior)<.14) && pauses.some(p=>p>=end-.05 && p<=next+.05);
  });
}
