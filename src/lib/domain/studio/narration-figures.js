import {sourceText} from "../../video/manuscript.js";

// Restrict spoken numeral parsing to explicit measurements and percentages.
// Unqualified words, ordinals and idioms are left for the editor to interpret.
function spokenNumber(word) {
  if (/^\d+(?:\.\d+)?$/.test(word)) return word;
  const digits=word.replaceAll("两","二").replaceAll("〇","零")
    .replace(/[零一二三四五六七八九]/gu,d=>String("零一二三四五六七八九".indexOf(d)));
  const [whole,fraction]=digits.split("点");
  if (fraction!==undefined && !/^\d+$/.test(fraction)) return null;
  let value=whole;
  if (!/^\d+$/.test(whole)) {
    const match=whole.match(/^(?:([1-9])千)?(?:0?([1-9])百)?(?:0?([1-9]?)十)?0?([1-9])?$/);
    if (!match || /[千百]\d$/.test(whole)) return null; // Ambiguous colloquial shorthand.
    const [,thousands,hundreds,tens,ones]=match;
    value=String((thousands || 0)*1000+(hundreds || 0)*100+(tens===""?1:tens || 0)*10+Number(ones || 0));
  }
  return fraction===undefined?value:value+"."+fraction;
}

const numeral="[零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?";
const measured="个星期|个月|小时|分钟|毫秒|公里|千米|公斤|千克|[秒天年月日岁人名个位件台份次张条元倍吨米%]";
// A source may spell out a count that the script gives in digits, as in
// 四种方法 and "4 种方法". These measure words are read as evidence only. A
// spelled count in the script never becomes a new claim.
const counted=measured+"|[种类项步点款层轮期篇章节句代家只部门座所辆本册页行列组队批场届回遍顿口头棵片块根支颗道面幅套双对群大万亿周成]";
const claimed=new RegExp("(?<![第几零〇一二两三四五六七八九十百千])("+numeral+")(?=\\s*("+measured+"))","gu");
const cited=new RegExp("(?<![几零〇一二两三四五六七八九十百千])("+numeral+")(?=\\s*("+counted+"))","gu");

// The same amount in another unit is the same fact: 一分钟 and 60 秒, 3 万 and
// 30000, 三成 and 30%. Each figure also carries the amount it stands for, so
// these agree. A bare number never matches a different kind of amount.
const figure=/((?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?)(%?)\s*(个?小时|分钟|秒|天|周|个?星期|年|个月|万|亿|成|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|years?|months?|thousand|million|billion)?/giu;
const amount=(kind,value)=>kind+":"+Math.round(value*1e6)/1e6;
function amounts(value,percent,unit="") {
  const u=unit.toLowerCase();
  if (percent) return [amount("P",value)];
  if (u==="成") return [amount("P",value*10)];
  if (u==="万") return [amount("N",value*1e4)];
  if (u==="亿") return [amount("N",value*1e8)];
  if (u==="thousand") return [amount("N",value*1e3)];
  if (u==="million") return [amount("N",value*1e6)];
  if (u==="billion") return [amount("N",value*1e9)];
  if (u==="秒" || /^sec/.test(u)) return [amount("T",value)];
  if (u==="分钟" || /^min/.test(u)) return [amount("T",value*60)];
  if (u.endsWith("小时") || /^h/.test(u)) return [amount("T",value*3600)];
  if (u==="天" || /^day/.test(u)) return [amount("T",value*86400),amount("D",value)];
  if (u==="周" || u.endsWith("星期") || /^week/.test(u)) return [amount("D",value*7)];
  if (u==="年" || /^year/.test(u)) return [amount("M",value*12),amount("D",value*365)];
  if (u==="个月" || /^month/.test(u)) return [amount("M",value)];
  return [amount("N",value)];
}
const halves=[[/半个?小时/u,"T",1800],[/半分钟/u,"T",30],[/半年/u,"M",6],[/一半|半数|对半/u,"P",50]];

// Every figure the text states, with the amounts it stands for.
function figureForms(text,{asEvidence=false}={}) {
  const normalized=text.replaceAll("，"," ").normalize("NFKC")
    .replace(/百分之\s*(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)/gu,
      (full,n)=>{const value=n==="百"?"100":spokenNumber(n);return value===null?full:" "+value+"% ";})
    // 一个 or 有一天 may be narrative phrasing. They can support a cited 1
    // but are not a new numeric claim. 一两天 does not mean twelve days.
    .replace(asEvidence?cited:claimed,(full,n,unit)=>{
      if (!asEvidence && n==="一" && /^[天年月日人名个位件台份次张条]$/u.test(unit)) return full;
      if (/^[一二两三四五六七八九]{2}$/u.test(n)) return full;
      const value=spokenNumber(n);
      return value===null?full:" "+value;
    })
    .replace(/(\d)\s+%/gu,"$1%");
  const forms=new Map();
  const add=(key,values)=>{
    if (!forms.has(key)) forms.set(key,new Set());
    for (const value of values) forms.get(key).add(value);
  };
  for (const [,digits,percent,unit] of normalized.matchAll(figure)) {
    add(digits.replaceAll(",","")+percent,amounts(Number(digits.replaceAll(",","")),percent,unit));
  }
  // Evidence only: a half supports the amount, without being a figure itself.
  if (asEvidence) for (const [pattern,kind,value] of halves) if (pattern.test(normalized)) add("",[amount(kind,value)]);
  return forms;
}

export function spokenFigures(text,options) {
  return [...figureForms(text,options).keys()].filter(Boolean);
}

// What one passage can support: its figures as written and as amounts.
export function supportedFigures(text) {
  const have=new Set();
  for (const [key,values] of figureForms(text,{asEvidence:true})) {
    if (key) have.add(key);
    for (const value of values) have.add(value);
  }
  return have;
}

// The figures of a claim that the given support does not contain.
export function missingFigures(copy,supports) {
  return [...figureForms(copy)].filter(([key,values])=>key && !supports(key) && ![...values].some(supports)).map(([key])=>key);
}

// Index the source once per pass. Matching a number elsewhere is only a
// suggestion for review. It does not grant permission to reuse the figure.
export function indexFigures(source) {
  const index=new Map();
  source.parts.forEach((part,i)=>{
    for (const value of supportedFigures(sourceText(source,part))) {
      if (!index.has(value)) index.set(value,new Set());
      index.get(value).add(i+1);
    }
  });
  return index;
}

export function unmatchedFigures(index,refs,copy) {
  return missingFigures(copy,value=>refs.some(part=>index.get(value)?.has(part)));
}

export function figureChecks(source,paragraphs,additional=new Map()) {
  if (!source) return [];
  const index=indexFigures(source);
  return paragraphs.flatMap(({text,beat},i)=>{
    const refs=[...source.citations[beat-1],...(additional.get(i+1) || [])];
    const figures=unmatchedFigures(index,refs,text);
    if (!figures.length) return [];
    const candidates=new Set();
    for (const n of figures) for (const part of index.get(n) || []) candidates.add(part);
    return [{paragraph:i+1,beat,figures,candidateParts:[...candidates].slice(0,12)}];
  });
}
