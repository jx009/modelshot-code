import {validVariables} from "./film-variables.js";
import {spokenBeat} from './film-copy.js';
import {validFilmSeconds,MAX_SVG_SECONDS,MAX_FILM_SECONDS,millis} from './shot-plan.js';
import {readingTime} from "./film-pacing.js";

// All editable values are plain data. Neither this object nor public catalog
// rows are allowed to choose an asset path, markup, provider price or consent.
export const chartExample=Object.freeze([90,84,65,77,148,178,164,191,210,302,238,135]);
export function remixDefaults(item,zh) {
  const titles=zh?item.beats:item.beatsEn;
  const svg=item.kind==='svg';
  const script=zh?item.narration:item.narrationEn;
  return {title:zh?item.title:item.titleEn,ratio:item.ratio,duration:item.duration,score:true,
    ...(svg?{}:{autoDuration:true,captions:'outline',shots:titles.map((title,i)=>({title,narration:script?.[i] || spokenBeat(item.id,i,zh) || title}))}),
    ...(item.id==='pulse'?{chart:{values:[...chartExample],unit:zh?'千瓦时':'kWh',source:zh?'示例数据':'Illustrative data'}}:{})};
}
export function remixSeconds(item,zh,shots) {
  const weight=rows=>rows.reduce((sum,s)=>sum+Math.max(.8,readingTime(s.narration || s.title)),0);
  const original=weight(remixDefaults(item,zh).shots);
  return Math.min(MAX_FILM_SECONDS,Math.max(6,millis(item.duration+weight(shots)-original)));
}
export function chartSummary(values) {
  const high=Math.max(...values),low=Math.min(...values);
  return {high,low,spread:Number((high-low).toFixed(3)),peak:values.indexOf(high),ties:values.filter(v=>v===high).length};
}
export function validChart(chart) {
  return Array.isArray(chart?.values) && chart.values.length===12 && chart.values.every(v=>Number.isFinite(v) && v>=0 && v<=1000000 && Math.abs(v*1000-Math.round(v*1000))<.00001) &&
    typeof chart.unit==='string' && !!chart.unit.trim() && chart.unit.length<=12 && typeof chart.source==='string' && !!chart.source.trim() && chart.source.length<=42;
}
export function remixProblem(item,options) {
  if (!options || !options.title?.trim() || options.title.length>60) return 'title';
  if (!['16:9','9:16','4:3','1:1'].includes(options.ratio)) return 'ratio';
  if (!validFilmSeconds(options.duration) || item.kind==="svg" && (!Number.isInteger(options.duration) || options.duration>MAX_SVG_SECONDS) || options.duration<(item.kind==='svg'?2:6) || options.duration>MAX_FILM_SECONDS) return 'duration';
  if (options.variant!==undefined && !validVariables(item.id,options.variant)) return 'variant';
  if (typeof options.score!=='boolean') return 'score';
  if (item.kind==='svg') {
    if (options.shots || options.captions || options.voice) return 'shots';
  } else if (!['off','outline','panel','top'].includes(options.captions) || options.shots?.length!==item.beats.length ||
    options.shots.some(s=>!s.title?.trim() || s.title.length>40 || typeof s.narration!=='string' || s.narration.length>400)) return 'shots';
  if ((item.id==='pulse')!==!!options.chart) return 'chart';
  if (options.chart && !validChart(options.chart)) return 'chart';
  return null;
}

// A new data series must not retain the old claim about the evening peak.
// Preserve a user's own headlines and script when switching values again.
export function changeChart(draft,chart,zh) {
  const {high,spread,peak,ties}=chartSummary(chart.values);
  const generated=zh?[
    ['十二组数据','按相同的比例，比较这十二组数据。'],
    [ties>1?'并列最高':`第 ${peak+1} 组最高`,`${ties>1?`${ties} 组并列最高`:`第 ${peak+1} 组最高`}，为 ${high} ${chart.unit}。`],
    [`相差 ${spread} ${chart.unit}`,`最高值与最低值，相差 ${spread} ${chart.unit}。`],
  ]:[
    ['Twelve observations','Compare twelve observations on the same scale.'],
    [ties>1?'A shared peak':`Group ${peak+1} peaks`,`${ties>1?`${ties} groups share the peak`:`Group ${peak+1} peaks`} at ${high} ${chart.unit}.`],
    [`Gap: ${spread} ${chart.unit}`,`The spread is ${spread} ${chart.unit}.`],
  ];
  const title=draft.manual?.includes('project')?draft.title:(zh?`十二组数据对比 · ${chart.unit}`:`Twelve observations · ${chart.unit}`);
  return {...draft,title,chart,shots:draft.shots.map((s,i)=>({title:draft.manual?.includes(`title-${i}`)?s.title:generated[i][0],
    narration:draft.manual?.includes(`narration-${i}`)?s.narration:generated[i][1]}))};
}
export function voiceSuggestion(offers,suggestion) {
  if (!suggestion) return null;
  const offer=offers?.find(p=>p.provider===suggestion.provider);
  const voice=offer?.voices.find(v=>!v.personal && v.id===suggestion.id && v.sample===suggestion.sample);
  return voice?{provider:offer.provider,id:voice.id,sample:voice.sample,label:voice.label}:null;
}
