import {sourceText} from "../../video/manuscript.js";
import {quantities} from "./manuscript-plan.js";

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

export function spokenFigures(text,{asEvidence=false}={}) {
  const normalized=text.replaceAll("，"," ").normalize("NFKC")
    .replace(/百分之\s*(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)/gu,
      (full,n)=>{const value=n==="百"?"100":spokenNumber(n);return value===null?full:" "+value+"% ";})
    // 一个 or 有一天 may be narrative phrasing. They can support a cited 1
    // but are not a new numeric claim. 一两天 does not mean twelve days.
    .replace(/(?<![第几零〇一二两三四五六七八九十百千])([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=\s*(个星期|个月|小时|分钟|毫秒|公里|千米|公斤|千克|[秒天年月日岁人名个位件台份次张条元倍吨米%]))/gu,
      (full,n,unit)=>{
        if (!asEvidence && n==="一" && /^[天年月日人名个位件台份次张条]$/u.test(unit)) return full;
        if (/^[一二两三四五六七八九]{2}$/u.test(n)) return full;
        const value=spokenNumber(n);
        return value===null?full:" "+value;
      })
    .replace(/(\d)\s+%/gu,"$1%");
  return [...new Set(quantities(normalized))];
}

// Index the source once per pass. Matching a number elsewhere is only a
// suggestion for review. It does not grant permission to reuse the figure.
export function indexFigures(source) {
  const index=new Map();
  source.parts.forEach((part,i)=>{
    for (const figure of spokenFigures(sourceText(source,part),{asEvidence:true})) {
      if (!index.has(figure)) index.set(figure,new Set());
      index.get(figure).add(i+1);
    }
  });
  return index;
}

export function unmatchedFigures(index,refs,copy) {
  return spokenFigures(copy).filter(n=>!refs.some(part=>index.get(n)?.has(part)));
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
