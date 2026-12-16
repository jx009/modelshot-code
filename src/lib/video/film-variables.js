import {openFilmById} from './open-films.js';
import {metricIds,metricDefaults,metricNarration} from "./film-metrics.js";
export {metricIds};
// Parameter sets are specific to the authored motif. They never carry URLs,
// paths, raw markup, a renderer script or any payment authority.
export function variableDefaults(id,zh) {
  const item=openFilmById.get(id);
  if(item?.kind==='svg') return {type:id,color:item.color,cycles:1};
  if(metricIds.includes(id)) return {type:id,values:[...metricDefaults[id]],source:zh?'示例数据':'Illustrative data'};
  switch (id) {
    case 'song':return {type:id,year:'1050',names:zh?['辽','北宋','西夏']:['Liao','Song','Western Xia'],event:zh?'同一时期':'ONE PERIOD'};
    case 'fraction':return {type:id,parts:4,take:2};
    case 'rain':return {type:id,hero:'#ff815c',friend:'#70ece0',weather:'rain',lines:zh?['叮！','还在下？','走吧！']:['RING!','Still raining?','Let’s go!']};
    case 'waves':return {type:id,color:'#70ece0',product:zh?'降噪耳机':'ANC headphones',benefit:zh?'剩余振幅减小':'REDUCED AMPLITUDE'};
    case 'orbit':return {type:id,tilt:-25,radius:112,turns:1,color:'#ffb367',satellite:'wings'};
    default:return null;
  }
}
const text=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n && !/[\r\n\t]/.test(s);
const triple=(a,n)=>Array.isArray(a) && a.length===3 && a.every(v=>text(v,n));
const color=v=>typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v);
const integer=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
export function validVariables(id,v) {
  if (!v || v.type!==id) return false;
  if(openFilmById.get(id)?.kind==='svg') return color(v.color) && integer(v.cycles,1,4);
  if(metricIds.includes(id)) return text(v.source,24) && Array.isArray(v.values) && v.values.length===3 && v.values.every(n=>integer(n,0,100));
  switch (id) {
    case 'song':return text(v.year,8) && text(v.event,22) && triple(v.names,16);
    case 'fraction':return integer(v.parts,2,12) && integer(v.take,1,v.parts-1);
    case 'rain':return color(v.hero) && color(v.friend) && triple(v.lines,18) && ['rain','snow'].includes(v.weather);
    case 'waves':return color(v.color) && text(v.product,22) && text(v.benefit,24);
    case 'orbit':return color(v.color) && integer(v.tilt,-60,60) && integer(v.radius,60,174) && integer(v.turns,1,4) && ['wings','probe','star'].includes(v.satellite);
    default:return false;
  }
}
export function simplify(parts,take) {
  let a=parts,b=take;
  while (b) [a,b]=[b,a%b];
  return {parts:parts/a,take:take/a};
}
export function variableDescription(v,zh) {
  if(openFilmById.get(v?.type)?.kind==='svg') return `${v.color} · ${v.cycles}×`;
  if(metricIds.includes(v?.type)) return `${v.values.join('% / ')}% · ${v.source}`;
  switch (v?.type) {
    case 'song':return `${v.year} · ${v.event} · ${v.names.join(' / ')}`;
    case 'fraction':return `${v.take}/${v.parts} · ${zh?'分割、涂色、比较':'Divide, shade, compare'}`;
    case 'waves':return `${v.product} · ${v.benefit} · ${v.color}`;
    case 'rain':return `${v.weather==='snow'?(zh?'雪天':'Snow'):(zh?'雨天':'Rain')} · ${v.lines.join(' / ')} · ${v.hero} / ${v.friend}`;
    case 'orbit':return `${v.tilt}° · ${v.radius} · ${v.turns}× · ${v.color} · ${v.satellite}`;
    default:return '';
  }
}
export function changeVariables(draft,v,zh) {
  const next={...draft,variant:v};
  if (!validVariables(v.type,v) || !draft.shots) return next;
  const before=draft.variant || variableDefaults(v.type,zh);
  if (v.type==='waves' && before.product===v.product && before.benefit===v.benefit ||
      v.type==='rain' && before.weather===v.weather && v.lines.every((text,i)=>text===before.lines[i])) return next;
  const custom=key=>draft.manual?.includes(key);
  let title,copy;
  if (v.type==='song') {
    title=`${v.year} · ${v.event}`;
    const names=v.names.join(zh?'、':', ');
    copy=zh?[[v.year,`把时间停在${v.year}，有哪些事情同时发生？`],[v.event,`${names}，让我们把三条线并排看。`],['同一时间，不同线索','游标穿过三条线，标出同一时刻。']]:
      [[v.year,`What happened at the same time in ${v.year}?`],[v.event,`Compare ${names}.`],['Three parallel threads','One marker aligns all three timelines.']];
  } else if (v.type==='fraction') {
    const reduced=simplify(v.parts,v.take),whole=`${v.take} / ${v.parts}`,result=`${reduced.take} / ${reduced.parts}`;
    const same=reduced.parts===v.parts;
    title=zh?`看懂分数 · ${whole}`:`Fractions · ${whole}`;
    copy=zh?[[`平均分成 ${v.parts} 份`,`把同一个圆平均分成${v.parts}份。`],[`涂上 ${v.take} 份`,`给其中${v.take}份涂色，就是${v.parts}分之${v.take}。`],
      [same?'已经是最简分数':`${whole} = ${result}`,same?'分子和分母已经不能再约分。':`涂色面积没变，也可以写成${reduced.parts}分之${reduced.take}。`]]:
      [[`${v.parts} equal slices`,`Divide a circle into ${v.parts} equal slices.`],[`Shade ${v.take}`,`Shade ${v.take} of the ${v.parts} slices.`],[same?'Already simplified':`${whole} = ${result}`,same?'There is no common factor greater than one.':`The same area is ${reduced.take} over ${reduced.parts}.`]];
  } else if (v.type==='rain') {
    title=v.weather==='snow'?(zh?'放学后的雪':'Snow after school'):(zh?'放学后的雨':'After the bell');
    copy=v.lines.map(line=>[line,line]);
  } else if (v.type==='waves') {
    title=v.product;
    copy=[[v.product,zh?`${v.product}，如何减少噪声？`:`How does ${v.product} reduce noise?`],
      [zh?'反相信号':'Opposite phase',zh?'先拾取噪声，再发出反相声波。':'Measure the noise and generate an opposite wave.'],[v.benefit,v.benefit]];
  }
  if (metricIds.includes(v.type)) {
    title=draft.title;
    copy=metricNarration(v,zh).map((line,i)=>[draft.shots[i].title,line]);
  }
  if (!copy) return next;
  next.title=custom('project')?draft.title:title;
  next.shots=draft.shots.map((s,i)=>({title:custom(`title-${i}`)?s.title:copy[i][0],narration:custom(`narration-${i}`)?s.narration:copy[i][1]}));
  return next;
}
