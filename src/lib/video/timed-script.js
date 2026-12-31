import {briefNumbers,requestedSeconds} from "./film-pacing.js";
import {MAX_FILM_SECONDS} from "./shot-plan.js";

// A storyboard typed by hand: "0–4秒 …", "【镜头1】00:00-00:05 …", a shot list
// or a table. It says what the viewer sees and when, so it must never be read
// aloud. Its times are a rough plan. They give order and relative weight only.
// Safari before 16.4 rejects lookbehind. The page has to open there too, so it
// only goes without the note under the input. The server reads every script.
const lookbehind=(source,flags)=>{try {return new RegExp(source,flags);} catch {return null;}};
const digit="[\\d０-９]";
const clock=`${digit}{1,2}(?:[:：]${digit}{2}){1,2}(?:[.．]${digit}{1,3})?`;
const count=`(?:${digit}+(?:[.．]${digit}+)?|[零〇一二两三四五六七八九十]{1,3})`;
const second="(?:秒钟?|sec(?:onds?|s)?(?![a-z])|s(?![a-z])|″)";
const minute="(?:分钟?|min(?:ute)?s?(?![a-z])|′)";
const point=`(?:${clock}|${count}\\s*${minute}(?:\\s*${count}\\s*${second}?)?|${count}(?:\\s*${second})?)`;
const until="\\s*(?:-{1,2}(?![->])|[–—―－~～〜∼]{1,2}|至|到|to(?![a-z]))\\s*";
const spans=lookbehind(`(?<![\\d０-９.．]|[\\d０-９][:：])(?:第\\s*)?(${point})${until}(?:第\\s*)?(${point})`,"giu");
const edges=new RegExp(`(?:(?:前|开头|开场)\\s*(${count})\\s*${second}|(?:最后|结尾|末尾)\\s*(${count})\\s*${second})`,"giu");
const starts=new RegExp(`^[ \\t#*>•·【\\[（(-]*(?:第\\s*)?(${clock}|${count}\\s*(?:${second}|${minute}))(?![,.\\d]*\\s*(?:-->|[-–—―－~～至到]))`,"gimu");
const numeral="[\\d０-９一二三四五六七八九十]{1,3}";
const shotLabel=`(?:(?:镜头|分镜头?|场景|镜号|shot|scene)\\s*[#＃]?\\s*(${numeral})|第\\s*(${numeral})\\s*(?:个?镜头?|幕))`;
const shots=lookbehind(`(?<=^|[。；;])[ \\t#*>•·【\\[（(-]*${shotLabel}(?![\\d０-９和与及、])`,"gimu");
const lasting=new RegExp(`^[\\s*】\\]）):：]*[（(【\\[]?\\s*(?:时长|约|共)?\\s*[:：]?\\s*(${count})\\s*${second}\\s*[）)】\\]]?`,"iu");
// A shot label or list number directly before the time belongs to that cue.
const section=`(?:${shotLabel}|第\\s*${numeral}\\s*(?:部分|段|节))`;
const heading=new RegExp(`^[\\s#*>•·\\-–—【\\[（(]*(?:${section}[^\\n。！？!?]{0,24}|${numeral}\\s*(?:[、.．)）]\\s*)?)?[\\s*]*$`,"iu");
const numbered=new RegExp(`^(?:${section}|${numeral}(?=[\\s、.．)）]|$))[\\s、.．)）:：]*`,"iu");
const opening=/^[\s#*_>•·|｜【[（(《：:-]+|[\s*_【[（(《：:]+$/gu;
const closers=/[\s*_]*[)）\]】」>》]*[\s*_]*(?:[:：|｜,，、.。]|[-–—]+(?=\s))?[\s*_]*/uy;

const labels=[
  ["speech","旁白|口播(?:文案|稿件?|词|内容)?|配音(?:文案|稿件?|词|内容)?|解说(?:文案|词)?|画外音|(?:人物|角色)?(?:台词|对白)|念白|[男女童人]声|voice[- ]?over|narration|narrator|v\\.?o\\.?|dialogue|spoken lines?"],
  ["caption","字幕|屏幕文字|画面文字|花字|贴字|标题|captions?|subtitles?|on[- ]?screen text|text"],
  ["copy","文案"],
  ["detail","景别|机位|运镜|转场|构图|声音|音频|音效|音乐|配乐|bgm|备注|说明|道具|audio|sfx|music|sound|camera|transition|notes?"],
  ["time","时间轴?|时间段|时长|秒数|time|timing|duration"],
  ["number","序号|镜号|编号|no\\.?|#|shot"],
  ["picture","画面(?:内容|描述|说明)?|镜头(?:内容|描述|画面|说明)?|视觉|场景|动作|动画|内容|visuals?|picture|video|scene|action|on[- ]?screen"]
];
const kindOf=name=>{
  const word=name.replace(/[\s*_【】[\]]+/gu," ").trim();
  return labels.find(([,words])=>new RegExp(`^(?:${words})(?:\\s*[/（(].*)?$`,"iu").test(word))?.[0];
};
const field=lookbehind(`(?<=^|[\\s，,。；;！？!?、|｜（(【\\[*”’」』"])[【\\[]?(${labels.filter(([kind])=>kind!=="number").map(([,words])=>words).join("|")})(?:\\s*[（(][^）)\\n]{0,16}[）)])?[】\\]]?\\**\\s*(?:[:：]\\**|(?=[“「『]))\\s*`,"giu");
const silent=/^(?:无|没有|暂无|不需要|留白|静音|n\/?a|none|silence|[-—–/\\\s]+)[。.]?$/iu;
const quoted=/“[^”]*”|「[^」]*」|『[^』]*』|"[^"\n]*"/gu;

function moment(value) {
  const text=value.replace(/\s+/gu,"").replaceAll("″","秒").replaceAll("′","分").normalize("NFKC").toLowerCase();
  if (text.includes(":")) return {unit:"clock",at:text.split(":").reduce((sum,part)=>sum*60+Number(part),0)};
  const number=part=>Number.parseFloat(briefNumbers(part+"秒"));
  const [,minutes,rest]=text.match(/^(.+?)(?:分钟?|min(?:ute)?s?)(.*)$/u) || [];
  if (minutes) return {unit:rest?"mixed":"minute",at:number(minutes)*60+(rest?number(rest):0)};
  return {unit:/秒|s/u.test(text)?"second":"",at:number(text)};
}

const lineStart=(text,at)=>text.lastIndexOf("\n",at-1)+1;
const lineEnd=(text,at)=>{const end=text.indexOf("\n",at);return end<0?text.length:end;};
// "镜头1 雨夜街道" names a picture. "镜头1" and "时间" on their own do not.
const named=text=>{
  const name=text.replace(opening,"").replace(numbered,"").replace(/[\s*_【】[\]（）():：]+/gu," ").trim();
  return kindOf(name)?"":name;
};
// A time can open a line, a sentence or a clause. A number deep inside a
// sentence ("每个镜头大约停留 2-3 秒") describes something else.
function clause(text,at) {
  let from=at;
  while (from && !/[\n。！？；;!?，,、\t|｜]/u.test(text[from-1])) {
    if (at-from>120) return null;
    from--;
  }
  const lead=text.slice(from,at);
  return lead.replace(opening,"").length>(/[【\[（(]\s*$/u.test(lead)?40:16) ? null : {from,name:named(lead)};
}
function timedMarks(text) {
  const marks=[];
  for (const match of text.matchAll(spans)) {
    const a=moment(match[1]),b=moment(match[2]),end=match.index+match[0].length;
    if (!a.unit && b.unit==="minute") a.at*=60;
    if (!(b.at>a.at) || (a.unit==="clock")!==(b.unit==="clock")) continue;
    const place=clause(text,match.index),bare=!a.unit && !b.unit;
    // "0-3 岁" or "10-20 元" has the same shape. A bare range has to open a
    // line or a cell and be set off from the words after it.
    if (!place || bare && (!/^(?:[\s#*>•·【[（(|｜-]|\d+\s*[|｜\t])*$/u.test(text.slice(lineStart(text,match.index),match.index)) ||
      !/^\s*(?:[】\])）:：|｜,，、。]|$)|^\s+(?![岁元年月周章节页级%％]|[日天个人米次条万千百](?!\p{Script=Han}))/u.test(text.slice(end,end+8)))) continue;
    marks.push({...place,end,label:match[0],start:a.at,stop:b.at,bare,clock:a.unit==="clock"});
    if (marks.length>400) break;
  }
  // "前 3 秒" and "最后 5 秒" only count beside explicit spans.
  if (marks.length) for (const match of text.matchAll(edges)) {
    const place=clause(text,match.index),seconds=moment((match[1] || match[2])+"秒").at;
    if (place && !place.name && seconds>0) marks.push({...place,end:match.index+match[0].length,label:match[0],bare:false,loose:true,
      ...(match[1]?{start:0,stop:seconds}:{tail:seconds})});
  }
  return marks.sort((a,b)=>a.from-b.from);
}
// Keep the longest run of consecutive spans. Other ranges in the text, such as
// a total length or a pause inside one shot, stay ordinary words.
function longestRun(marks) {
  let best=[],most=0;
  for (let i=0;i<marks.length;i++) {
    if (marks[i].tail) continue;
    const run=[marks[i]];
    for (const mark of marks.slice(i+1)) {
      const prior=run.at(-1);
      if (mark.bare!==run[0].bare || mark.from<prior.end || prior.tail) continue;
      if (mark.tail) run.push({...mark,start:prior.stop,stop:prior.stop+mark.tail});
      else if (mark.start>prior.start && mark.stop>prior.stop && mark.start<=prior.stop+5 &&
        mark.start>=prior.stop-Math.min(2,(prior.stop-prior.start)/2)) run.push(mark);
    }
    const score=run.length+run.filter(mark=>!mark.loose).length*1000;
    if (score>most) {best=run;most=score;}
  }
  const [first]=best;
  if (best.length<2 || best.length<3 && (first.start>3 || best.some(mark=>mark.loose)) ||
    first.clock && first.start>5 || best.at(-1).stop>MAX_FILM_SECONDS) return [];
  // "0-4" without a unit is only a time in an unbroken list from zero.
  if (first.bare && (best.length<3 || first.start || best.some((mark,i)=>i && mark.start!==best[i-1].stop))) return [];
  return best;
}
function startMarks(text) {
  const marks=[...text.matchAll(starts)].map(match=>({from:match.index,end:match.index+match[0].length,label:match[1],start:moment(match[1]).at,name:""}));
  if (marks.length<3 || marks[0].start>1 || marks.at(-1).start>MAX_FILM_SECONDS ||
      marks.some((mark,i)=>i && mark.start<=marks[i-1].start)) return [];
  return marks.map((mark,i)=>({...mark,stop:marks[i+1]?.start ?? null}));
}
function shotMarks(text) {
  const marks=[];
  let at=0;
  for (const match of text.matchAll(shots)) {
    if (moment(match[1] || match[2]).at!==marks.length+1) continue;
    const begin=match.index+match[0].length,long=text.slice(begin,lineEnd(text,begin)).match(lasting);
    const label=match[0].replace(opening,"")+(long?long[0]:"");
    marks.push({from:match.index,end:begin+(long?long[0].length:0),seconds:long?moment(long[1]+"秒").at:0,label,name:""});
  }
  if (marks.length<2) return [];
  const timed=marks.every(mark=>mark.seconds>0);
  if (timed && marks.reduce((sum,mark)=>sum+mark.seconds,0)>MAX_FILM_SECONDS) return [];
  return marks.map(mark=>{
    const start=at;
    at+=mark.seconds;
    return {...mark,start:timed?start:null,stop:timed?at:null};
  });
}

function sentenceEnds(text) {
  const ends=[];
  let open=0;
  for (let i=0;i<text.length;i++) {
    if (/[“「『《（(]/u.test(text[i])) open++;
    else if (/[”」』》）)]/u.test(text[i])) open=Math.max(0,open-1);
    else if (!open && /[。！？!?；;]/u.test(text[i])) ends.push(i+1);
  }
  return ends;
}
// The last cue has no successor. Give it no more lines or sentences than the
// earlier ones, so closing remarks for the whole film stay with the brief.
function lastEnd(text,marks,bodies) {
  const begin=bodies.at(-1);
  const prior=marks.slice(0,-1).map((mark,i)=>text.slice(bodies[i],marks[i+1].from).trim());
  if (marks.slice(1).some(mark=>text.slice(lineStart(text,mark.from),mark.from).trim())) {
    const end=lineEnd(text,begin),allowed=Math.max(1,...prior.map(body=>sentenceEnds(body).length));
    return begin+(sentenceEnds(text.slice(begin,end))[allowed-1] ?? end-begin);
  }
  const rows=prior.map(body=>body.split("\n").filter(row=>row.trim()));
  const most=Math.max(1,...rows.map(row=>row.length));
  const spaced=prior.some(body=>/\n[ \t\r]*\n/u.test(body));
  const labelled=most>1 && rows.flatMap(row=>row.slice(1)).every(row=>startsField(row));
  let end=begin,used=0;
  while (end<text.length) {
    const next=lineEnd(text,end),row=text.slice(end,next);
    if (!row.trim() && used && !spaced) break;
    if (row.trim()) {
      if (used && !startsField(row) && (used>=most || labelled)) break;
      used++;
    }
    end=Math.min(text.length,next+1);
  }
  return Math.max(marks.at(-1).end,end);
}
const startsField=row=>row.replace(opening,"").search(field)===0;

const tidy=text=>text.replace(/\*\*|__/gu,"").replace(/[ \t\r]*\n+(?:[ \t\r]*[-*•·](?=\s))?[ \t\r]*/gu,"\n").replace(/^[\s:：,，、;；|｜*-]+|[\s,，、;；|｜*-]+$/gu,"");
// Labelled parts of a cue. Only narration labels can yield spoken words.
function readFields(body) {
  const found=[...body.matchAll(field)].filter(match=>/[:：]/u.test(match[0]) || kindOf(match[1])==="speech");
  const parts=[{kind:"picture",label:"",text:body.slice(0,found[0]?.index)}];
  found.forEach((match,i)=>{
    const text=body.slice(match.index+match[0].length,found[i+1]?.index),kind=kindOf(match[1]);
    parts.push(...(kind==="speech"?spokenLine(text):[{text}]).map(part=>({kind,label:match[1],...part})));
  });
  return parts;
}
// “…” ends a quoted line, and what follows is a stage direction. A sentence
// that merely opens with a quoted word is still narration.
function spokenLine(text) {
  const value=tidy(text),lines=[];
  let at=0;
  for (const match of value.matchAll(quoted)) {
    if (value.slice(at,match.index).trim()) break;
    lines.push(match[0].slice(1,-1).trim());
    at=match.index+match[0].length;
  }
  const rest=value.slice(at);
  if (!lines.length || /[\p{L}\p{N}]/u.test(rest) && !/[。！？!?….~～]$/u.test(lines.at(-1)) && !/^\s*[\n（(【\[]/u.test(rest)) return [{text:value}];
  return [{text:lines.join("")},...(/[\p{L}\p{N}]/u.test(rest)?[{kind:"picture",label:"",text:rest}]:[])];
}

// Word, Excel and Markdown tables keep one field per column. An imported Word
// table arrives as one cell per line below its column titles.
const cellsOf=row=>row.split(/[|｜\t]/u);
function tableRows(text,marks) {
  const first=lineStart(text,marks[0].from),above=text.slice(0,first).split("\n").slice(0,-1).reverse();
  const row=mark=>text.slice(lineStart(text,mark.from),lineEnd(text,mark.end));
  let head=first;
  if (marks.every(mark=>cellsOf(row(mark)).filter(cell=>cell.trim()).length>1)) {
    for (const line of above.slice(0,3)) {
      head-=line.length+1;
      const names=cellsOf(line).map(cell=>({kind:kindOf(cell),label:cell.replace(/[\s*]+/gu," ").trim()}));
      if (!names.some(name=>name.kind==="time") || names.filter(name=>name.kind).length<2) continue;
      return {head,rows:marks.map(mark=>({from:lineStart(text,mark.from),to:lineEnd(text,mark.end),
        parts:cellsOf(row(mark)).flatMap((cell,i)=>names[i]?.kind==="speech"?spokenLine(cell).map(part=>({...names[i],...part})):[{label:"",...names[i],text:cell}])}))};
    }
    return null;
  }
  const names=[];
  for (const line of above) {
    const kind=kindOf(line);
    if (!kind && (names.length || line.trim().length>4)) break;
    if (kind) names.unshift({kind,label:line.trim()});
    head-=line.length+1;
  }
  const after=names.slice(names.findIndex(name=>name.kind==="time")+1);
  if (after.length===names.length || !after.length || marks.some(mark=>text.slice(mark.end,lineEnd(text,mark.end)).trim())) return null;
  return {head,rows:marks.map((mark,i)=>{
    const begin=lineEnd(text,mark.end)+1,next=marks[i+1] && lineStart(text,marks[i+1].from);
    const cells=text.slice(begin,next).split("\n").slice(0,after.length);
    return {from:lineStart(text,mark.from),to:next ?? Math.min(text.length,begin+cells.join("\n").length),
      parts:cells.flatMap((cell,k)=>after[k].kind==="speech"?spokenLine(cell).map(part=>({...after[k],...part})):[{...after[k],text:cell}])};
  })};
}

export function readTimedScript(text) {
  if (!spans || typeof text!=="string" || text.length<8) return null;
  let marks=longestRun(timedMarks(text)),shape="spans";
  if (!marks.length) {marks=startMarks(text);shape="starts";}
  if (!marks.length) {marks=shotMarks(text);shape="shots";}
  if (!marks.length) return null;
  const table=shape==="spans" && tableRows(text,marks);
  // "镜头1" may share the line with its time or sit on the line above.
  if (!table) marks.forEach((mark,i)=>{
    let line=lineStart(text,mark.from);
    if (heading.test(text.slice(line,mark.from))) mark.from=line;
    if (mark.from!==line || !line) return;
    line=lineStart(text,line-1);
    const above=text.slice(line,mark.from).trim();
    if (!above || !heading.test(above) || line<(marks[i-1]?.end ?? 0)) return;
    mark.name=named(above) || mark.name;
    mark.from=line;
  });
  const bodies=marks.map(mark=>{
    closers.lastIndex=mark.end;
    closers.exec(text);
    return Math.max(mark.end,closers.lastIndex);
  });
  const end=table?0:lastEnd(text,marks,bodies);
  const rows=table?table.rows:marks.map((mark,i)=>{
    const to=marks[i+1]?.from ?? end;
    return {from:mark.from,to,parts:readFields(text.slice(Math.min(bodies[i],to),to))};
  });
  // "文案" is the voice when nothing else is, otherwise it is on-screen copy.
  const voiced=rows.some(row=>row.parts.some(part=>part.kind==="speech"));
  const labelled=rows.some(row=>row.parts.some(part=>part.label));
  const cues=rows.map(({from,to,parts},i)=>{
    const {label,name,start,stop}=marks[i],picture=table || !name?[]:[name],speech=[];
    for (const part of parts) {
      const value=tidy(part.text);
      if (!value || ["time","number"].includes(part.kind) || silent.test(value)) continue;
      if (part.kind==="speech" || part.kind==="copy" && !voiced) speech.push(value);
      else picture.push(["picture","copy"].includes(part.kind) || !part.label?value:part.label+"："+value);
    }
    return {id:i+1,at:label.replace(/\s+/gu," ").trim(),start,end:stop,from,to,body:table?to:Math.min(bodies[i],to),
      picture:picture.join("\n"),speech:speech.join("\n")};
  });
  if (cues.filter(cue=>cue.picture || cue.speech).length<Math.max(2,cues.length*.6)) return null;
  const script={cues,head:table?table.head:cues[0].from,timed:cues[0].start!==null,scripted:cues.some(cue=>cue.speech)};
  // An unlabelled list of start times is usually a transcript, and numbered
  // scenes can be chapters of an article. The planner has the final word.
  script.kind=labelled || shape==="spans" || shape==="shots" && script.timed?"visual":shape==="starts"?"spoken":"none";
  script.stated=requestedSeconds(outsideScript(text,script));
  const last=cues.at(-1);
  if (script.timed && last.end===null) last.end=script.stated>last.start?script.stated:last.start*cues.length/(cues.length-1);
  return script;
}

// What remains is the brief for the whole film: format, tone, rules.
export function outsideScript(text,{head,cues}) {
  let at=0,result="";
  for (const {from,to} of [{from:head,to:cues[0].from},...cues]) {
    if (from>at) result+=text.slice(at,from);
    at=Math.max(at,to);
  }
  return (result+text.slice(at)).replace(/[ \t\r]+$/gmu,"").replace(/\n{3,}/gu,"\n\n").trim();
}
