// Resolve common timeline instructions locally. Ambiguous, contradictory or
// out-of-bounds shot references must not silently widen a paid edit to all shots.
const digit=character=>"零一二三四五六七八九".indexOf(character);
function number(value) {
  if (/^\d+$/.test(value)) return Number(value);
  // Support the whole film rather than silently losing shot addresses after 12.
  const match=value.match(/^(?:([一二三四五六七八九])百零?)?(?:([一二三四五六七八九]?)十)?([一二三四五六七八九])?$/);
  if (!match) return NaN;
  return (match[1]?digit(match[1])*100:0)+(match[2]==null?0:match[2]?digit(match[2])*10:10)+(match[3]?digit(match[3]):0);
}
// Comparing the shot to the rest of the film is not permission to change it.
export function fullFilmRequest(text) {
  if (/(?:不要|不必|不用|别|并非|不改|保留|不动|保持|参考|沿用|跟|与|和|匹配).{0,6}(?:全片|整片|所有镜头|整部|全部镜头|整个视频|全视频)|(?:not|keep|preserve|don't|do not|match|like).{0,12}(?:whole|entire|all shots|all scenes)/i.test(text)) return false;
  if (/(?:全片|整片|所有镜头|整部|全部镜头|整个视频|全视频).{0,6}(?:不变|不动|不用改|保持原样|一致)/.test(text)) return false;
  return /(?:全片|整片|所有镜头|整部|全部镜头|整个视频|全视频|(?:whole|entire) (?:film|video|project)|all (?:shots|scenes))/i.test(text);
}
export const namesShot=text=>/(?:第\s*[零一二三四五六七八九十百\d]+\s*(?:个)?(?:镜头|镜|幕)|\b(?:shot|scene)\s*#?\s*\d+\b)/i.test(text);

// Parse only an explicit copy operation. A vague request opens an editable
// proposal. It must never become a sentence spoken by the voice service.
export function copyIntent(text,scenes,selected=[]) {
  const prompt=text.trim();
  // When the visual instruction comes first, parse the spoken clause on
  // its own. Text inside a quoted phrase is always literal.
  const firstVisual=/^([^“「"。；;，,\n]*(?:画面|图像|动画)[^“「"。；;，,\n]*)[。；;，,\n]\s*(?:(?:同时|然后|并且?|再|也)\s*)?((?:把|将)?(?:旁白|台词|解说词?|口播稿?).+)$/u.exec(prompt);
  if (firstVisual && !/(?:画面不动|画面不变|保留画面|不改画面|只改画面)/u.test(firstVisual[1])) {
    const prefix=firstVisual[1].split(/画面|图像|动画/u,1)[0];
    const speech=spokenIntent(prefix+firstVisual[2],scenes,selected);
    if (speech?.action==="invalid") return speech;
    if (speech?.scope==="voice") return {...speech,scope:"both",visual:firstVisual[1],prompt};
  }
  return spokenIntent(prompt,scenes,selected);
}

function spokenIntent(prompt,scenes,selected) {
  // Resolve a quoted word separately from the replacement. Never submit a
  // fragment as an entire paragraph when its old wording is missing or repeated.
  const part=/(旁白|解说词?|台词|口播稿?|讲稿|逐字稿)\s*(?:(?:里|中|当中)(?:的)?\s*)?(?:“([^”]+)”|「([^」]+)」|"([^"]+)"|(?:里|中|当中)(?:的)?\s*([^，。！？；\n]+?))\s*(?=改成|改为|换成|换为|替换成|替换为)/u.exec(prompt);
  const find=part?.slice(2).find(Boolean)?.trim();
  const input=part?prompt.slice(0,part.index)+part[1]+prompt.slice(part.index+part[0].length):prompt;
  const term=/(?:旁白|解说(?:词)?|台词|口播(?:稿)?|配音文案|讲稿|逐字稿|narration|voice[- ]?over|script)/iu;
  const append=/(?:追加|加上?|增加|补充?|添加|插入|添上?|多说|再说)(?:一(?:小)?(?:句(?:话)?|段(?:话)?)|几句|点)?(?:(?:新的?)?(?:旁白|台词|解说词?|口播稿?|文案|文字))?(?:一(?:句(?:话)?|段(?:话)?))?|(?:add|append|insert)\s+(?:a\s+)?(?:line|sentence|narration|voice[- ]?over)(?:\s+at the (?:end|beginning))?/iu;
  const change=/(?:改成|改为|换成|换为|替换成|替换为|改写为|修改为|改一下|改下|修改|更改|改写|调整|精简|润色|扩写|重写|优化|替换|rewrite|change|replace|edit)/iu;
  const line=/(?:一(?:句(?:话)?|段话)|几句|一句文案|\b(?:line|sentence)\b)/iu;
  const quoted=/(?:“([^”]+)”|「([^」]+)」|"([^"]+)")/u;
  const head=input.split(/[“「"]/u,1)[0];
  const additional=append.exec(head);
  const replace=change.exec(head);
  const verb=additional && (!replace || additional.index<replace.index)?additional:replace;
  if (!verb || (!term.test(head) && !line.test(head) && !/(?:加上?|补充?|添加|增加)\s*[“「"]/u.test(input))) return null;
  if (/(?:不要|不用|别|保留|不动|不改|保持|不换|keep|preserve|leave).{0,5}(?:旁白|台词|解说|配音|narration)|(?:旁白|台词|解说|配音).{0,3}(?:不动|不变|保持原样)|只(?:修改|改|调整)画面/iu.test(head)) return null;
  if (/(?:音色|语速|音量|音调|男声|女声|声线|配乐|背景音乐|speaker|speed|volume|music)/iu.test(head) && !line.test(head) && !/(?:文案|台词|讲稿|内容|稿子)/u.test(head)) return null;
  if (/字幕/u.test(head) && !term.test(head)) return null;
  const adding=verb===additional;
  const after=input.slice(verb.index+verb[0].length).trim();
  const label=adding || /(?:成|为)$/u.test(verb[0])?null:
    /^(?:一(?:句话?|段话?)|的)?(?:旁白|解说词?|台词|口播稿?|文案|文字|内容|(?:the )?(?:narration|script|voice[- ]?over))\s*(改成|改为|换成|为|to\b|with\b)?\s*/iu.exec(after);
  const explicit=adding || /(?:成|为)$/u.test(verb[0]) || !!label?.[1];
  const suffix=after.slice(label?.[0].length || 0);
  const quotedText=quoted.exec(suffix);
  // Keep delimiters inside quotes and strip the command delimiter only.
  const literal=quotedText && /^[\s,，:：。]*$/u.test(suffix.slice(0,quotedText.index)) ? quotedText.slice(1).find(Boolean) : "";
  const separated=/^[,，:：\n]/u.test(suffix);
  const plain=explicit || separated ? suffix.replace(/^[,，:：]\s*/u,"") : "";
  const tail=literal?suffix.slice(quotedText.index+quotedText[0].length):plain;
  const visualNote=/[,，；;。]\s*(?:(?:同时|然后|并且?|再|也)\s*)?(?:把|让)?(?:画面|镜头画面|图像|动画|visuals?)/iu.exec(tail);
  const value=literal || (visualNote?plain.slice(0,visualNote.index):plain).trim();
  const concrete=value && !/^(?:[。！？!?]|得更|一些|一点|一下|多一点|帮我|大概|类似|关于|更改|突出|make it\b|more\s)/iu.test(value) &&
    !/^(?:(?:更|再)?(?:自然|口语化|简短|简洁|通俗|顺畅|专业|生动|流畅|好懂|清楚|有趣|正式)(?:一?点|一些|的(?:话|表达|说法))?|为|成|吧|哈|呢|吗|啊)[。！？!？]?$/u.test(value);
  const address=literal || separated || explicit?input.slice(0,input.length-suffix.length):head;
  const numbers=[...address.matchAll(/(?:第\s*([零一二三四五六七八九十百\d]+)\s*(?:个)?(?:分镜|镜头|镜|幕)|\b(?:shot|scene)\s*#?\s*(\d+)\b)/giu)].map(m=>number(m[1] || m[2]));
  const ids=[...new Set(numbers)];
  const selectedIndex=selected.length?scenes.findIndex(s=>s.shotId===selected[0])+1:null;
  if (selected.length>1 || ids.length>1 || selected.length && !selectedIndex ||
      ids.length && selectedIndex && ids[0]!==selectedIndex ||
      fullFilmRequest(address) && (selected.length || ids.length)) return {action:"invalid"};
  if (fullFilmRequest(address)) return {action:"invalid"};
  const opening=/(开头|片头|开场|最前|beginning|opening|start of)/iu.test(address);
  const closing=/(结尾|片尾|最后|收尾|ending|at the end)/iu.test(address);
  const index=ids[0] ?? selectedIndex ?? (opening?1:closing?scenes.length:scenes.length===1?1:null);
  if (index!=null && (!Number.isInteger(index) || !scenes[index-1]?.ready || scenes[index-1].locked)) return {action:"invalid"};
  const visual=/(?:画面|动画|图像|visuals?)/iu.test(address) || !!visualNote;
  const voice=term.test(address) || term.test(head) && !explicit;
  const direction=visualNote?tail.slice(visualNote.index+1).trim():"";
  const both=visual && voice && !/(?:画面不动|画面不变|保留画面|不改画面|只改旁白)/u.test(address+direction);
  return {action:"copy",index,scope:both?"both":voice?"voice":visual?"visual":null,
    operation:adding?(opening?"prepend":"append"):"replace",value:concrete || literal?value:"",
    ...(find?{find}:{}),visual:direction,prompt};
}

export function proposedCopy(scene,intent) {
  const original=scene.narration?.trim() || "";
  const value=intent.value.trim();
  if (!value) return original;
  if (intent.find) {
    const index=original.indexOf(intent.find);
    if (index<0 || index!==original.lastIndexOf(intent.find)) return original;
    return original.slice(0,index)+value+original.slice(index+intent.find.length);
  }
  if (intent.operation==="replace" || !original) return value;
  const [a,b]=intent.operation==="prepend"?[value,original]:[original,value];
  const han=/\p{Script=Han}/u.test(a+b);
  const stop=/[。！？.!?…，,；;][”」’"]?$/u.test(a)?"":han?"。":".";
  return a+stop+(han?"":" ")+b;
}

export function editIntent(text,scenes,selected=[],pausedIndex=null) {
  const prompt=text.trim().replace(/[。.!！]+$/u,"");
  const invalid={action:"invalid"};
  const mentions=[...prompt.matchAll(/(?:第\s*([零一二三四五六七八九十百\d]+)\s*(?:个)?(?:镜头|镜|幕)|\b(?:shot|scene)\s*#?\s*(\d+)\b)/gi)].map(m=>number(m[1] || m[2]));
  const valid=n=>Number.isInteger(n) && !!scenes[n-1]?.ready;
  if (mentions.some(n=>!valid(n))) return invalid;
  const current=selected.map(id=>scenes.find(s=>s.shotId===id)?.index);
  if (current.some(n=>!valid(n))) return invalid;
  const here=/(?:本镜|这一?镜(?:头)?|this (?:shot|scene))/i.test(prompt);
  if (here && !current.length && !mentions.length) return invalid;
  const move=/(?:移到|挪到|调到|放到|拖到|移动到)\s*第\s*[零一二三四五六七八九十百\d]+\s*(?:个)?(?:镜头|镜|幕)|move .+ to (?:shot|scene)\s*#?\s*\d+/i.test(prompt);
  if (move && mentions.length) {
    const source=mentions.length===2 ? mentions[0] : current.length===1 ? current[0] : here && valid(pausedIndex)?pausedIndex:null;
    const destination=mentions.at(-1);
    if (!source || source===destination || (current.length && !current.includes(source)) || mentions.length>2) return invalid;
    return {action:"move",source,destination};
  }
  const all=fullFilmRequest(prompt);
  if (all && (mentions.length || current.length)) return invalid;
  if (mentions.length && current.length && mentions.some(n=>!current.includes(n))) return invalid;
  const scope=all?[]:mentions.length?[...new Set(mentions)]:current;
  if (/(?:换|改|重录|重新录|补录|试听|调整|更换).{0,12}(?:音色|配音|人声|旁白)|(?:音色|配音|人声|旁白).{0,6}(?:换成|改为|换一下)|(?:change|replace|record|preview).{0,12}(?:voice|narration)/i.test(prompt) && !/(?:别动|不要动|保留|不改|不要改|不换|不动|keep|preserve).{0,6}(?:声音|音色|配音|人声|旁白|voice|audio)/i.test(prompt)) {
    return {action:"voice",scope,mode:/(?:补录|缺失|missing)/i.test(prompt)?"missing":all?"all":null};
  }
  if (/(?:调低|更换|换一|调整|降低|关闭|换个|换掉|换成).{0,6}(?:配乐|背景音乐|音乐)|(?:音乐|配乐).{0,6}(?:音量|小一点|降低|换成)|(?:change|lower|adjust).{0,8}music/i.test(prompt)) return {action:"music",scope};
  if (/(?:修改|只改|编辑|调整|改一下).{0,6}字幕|字幕.{0,5}(?:改为|改成|调整)|edit (?:the )?(?:captions|subtitles)/i.test(prompt)) return {action:"text",scope};
  if (/(?:改成|转成|切换|改为|转为|改竖|改横|换成).{0,5}(?:竖版|竖屏|横屏|横版|方形|9[:：]16|16[:：]9|1[:：]1|4[:：]3)/i.test(prompt)) return {action:"frame",scope};
  if (all && current.length) return invalid;
  return mentions.length?{action:"visual",scope}:null;
}
