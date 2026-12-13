import {readBytes} from '../../http.js';

const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/〇/g,'零').replace(/[^\p{L}\p{N}]/gu,'');
// Compare in process. Do not store the recognized text in events, analytics,
// error messages or the project. A mismatch requires human review, not a retry.
export function compareSpeech(text,seconds,words) {
  if (!Array.isArray(words) || words.length>600 || !Number.isFinite(seconds) || seconds<=0) return {status:'unavailable'};
  let prev=0,heard='';
  const boundaries=[];
  for (const word of words) {
    if (!Array.isArray(word) || word.length!==3 || typeof word[0]!=='string' || word[0].length>80 ||
        !Number.isFinite(word[1]) || !Number.isFinite(word[2]) || word[1]<prev-.05 || word[1]<0 || word[1]>word[2] || word[2]>seconds+.2) return {status:'unavailable'};
    prev=word[2];
    const token=normalize(word[0]);
    if (token) {
      heard+=token;
      if (heard.length>1600) return {status:'unavailable'};
      boundaries.push([heard.length,Math.min(seconds,prev)/seconds]);
    }
  }
  const wanted=normalize(text);
  if (!wanted) return {status:'unavailable'};
  if (wanted===heard) return {status:'matched',similarity:1,boundaries};
  const a=Array.from(wanted),b=Array.from(heard);
  const row=Uint16Array.from({length:b.length+1},(_,j)=>j);
  for (let i=1;i<=a.length;i++) {
    let prior=row[0];row[0]=i;
    for (let j=1;j<=b.length;j++) {
      const above=row[j];
      row[j]=Math.min(above+1,row[j-1]+1,prior+Number(a[i-1]!==b[j-1]));prior=above;
    }
  }
  const similarity=Math.round((1-row[b.length]/Math.max(a.length,b.length))*1000)/1000;
  const tail=!heard.endsWith(a.slice(-Math.min(3,a.length)).join(''));
  return {status:tail || similarity<.88?'review':'similar',similarity,tail};
}

export async function reviewSpeech(bytes,text,seconds,deadline,fetcher=fetch) {
  const url=process.env.SPEECH_REVIEW_URL,key=process.env.SPEECH_REVIEW_KEY;
  if (!url || !key || key.length<32) return null;
  const timeout=Math.min(20000,deadline-Date.now()-20000);
  if (timeout<2000) return {status:'unavailable'};
  try {
    const response=await fetcher(new URL('/review',url),{method:'POST',redirect:'error',cache:'no-store',body:bytes,
      signal:AbortSignal.timeout(Math.floor(timeout)),headers:{Authorization:`Bearer ${key}`,'Content-Type':'audio/mpeg',
        'X-Language':/\p{Script=Han}/u.test(text)?'zh':/^[\x00-\x7F]+$/.test(text)?'en':'auto'}});
    if (!response.ok) {await response.body?.cancel();return {status:'unavailable'};}
    const {words}=JSON.parse((await readBytes(response,65536)).toString('utf8'));
    return compareSpeech(text,seconds,words);
  } catch {return {status:'unavailable'};}
}
