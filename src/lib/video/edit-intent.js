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
