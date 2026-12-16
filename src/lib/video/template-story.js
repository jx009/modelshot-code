import {lessonOutline} from "./lesson-films.js";
import {remixDefaults,changeChart,chartSummary} from "./film-remix.js";
import {changeVariables,metricIds,simplify,variableDefaults} from "./film-variables.js";
import {storyPlan} from "./film-story.js";
import {templateCues} from "./template-cues.js";
import {templateStructure} from "./template-structure.js";

const matches=(rows,shots)=>rows.length===shots.length && rows.every((row,i)=>
  row.title===shots[i].title.trim() && row.narration===shots[i].narration.trim());

// Rebuild structured copy from trusted recipes and the same data as the
// drawing. A free rewrite must never inherit an answer from the old subject.
export function templateOutline(item,rows,zh,{chart,variant}) {
  if (item.lesson) return lessonOutline(item.id,rows,zh);
  const design=templateCues[item.id];
  if (!design || rows.length!==design.length-1) return null;
  const defaults=remixDefaults(item,zh);
  const lang=zh?0:1;
  const {roles}=templateStructure(item,zh);
  let question=design[0][lang],thread=zh?item.motif:item.motifEn;
  let phrases=design.slice(1).map(row=>row[lang]);
  const beats=rows.map((row,i)=>({role:roles[i],point:row.narration,proof:design[i+1][lang+2]}));
  let takeaway=design[0][lang+2] || rows.at(-1).narration;
  const v=variant || variableDefaults(item.id,zh);
  if (chart) {
    const example=defaults.chart;
    const original=chart.unit===example.unit && chart.source===example.source &&
      chart.values.every((n,i)=>n===example.values[i]) && matches(rows,defaults.shots);
    const {high,low,spread,peak,ties}=chartSummary(chart.values);
    if (!original) {
      if (!matches(rows,changeChart(defaults,chart,zh).shots)) return null;
      question=zh?"这十二组数据的最高值与最低值相差多少？":"How wide is the range of these twelve readings?";
      phrases=zh?["十二组数据",high+" "+chart.unit,spread+" "+chart.unit]:
        ["twelve observations",high+" "+chart.unit,spread+" "+chart.unit];
    }
    thread=chart.source+" · "+chart.values.join(" / ")+" "+chart.unit;
    const label=ties>1?(zh?ties+" 组并列最高":ties+" groups share the peak"):(zh?"第 "+(peak+1)+" 组最高":"Group "+(peak+1)+" peaks");
    beats[1].proof=zh?`在折线上标出全部最高点，${label}，读数为 ${high} ${chart.unit}。`:
      `Mark every maximum on the line. ${label} at ${high} ${chart.unit}.`;
    beats[2].proof=spread===0?(zh?`高低值在 ${high} 处重合，极差为 0 ${chart.unit}。`:
      `The high and low coincide at ${high}, with a spread of 0 ${chart.unit}.`):
      (zh?`用括号对照 ${high} 和 ${low}，标出极差 ${spread} ${chart.unit}。`:
        `Bracket ${high} and ${low} and label the spread of ${spread} ${chart.unit}.`);
  } else if (metricIds.includes(item.id)) {
    if (!matches(rows,changeVariables(defaults,v,zh).shots)) return null;
    const values=v.values.map(n=>n+"%");
    const readings=values.map((n,i)=>item.id==="ranked"?"ABC"[i]+" "+n:n).join(" / ");
    thread=v.source+" · "+readings;
    if (item.id==="gauge") {
      phrases=values;
      if (v.values[1]===0) beats[1].proof=zh?"仪表保留空刻度，中央显示零进度。":"Show the empty dial and a zero reading.";
    }
    if (item.id==="ranked") phrases[2]=Math.max(...v.values)+"%";
    beats.forEach((beat,i)=>{
      const reading=item.id==="gauge" && i<2?values[i]:readings;
      beat.proof+=" "+reading;
    });
  } else if (variant) {
    const generated=changeVariables(defaults,v,zh);
    if (!matches(rows,generated.shots)) return null;
    const rewritten=!matches(rows,defaults.shots);
    if (rewritten) takeaway=rows.at(-1).narration;
    if (v.type==="song") {
      question=rows[0].narration;
      thread=v.year+" · "+v.event+" · "+v.names.join(" / ");
      phrases=[v.year,v.names[0],zh?"同一时刻":"three timelines"];
      beats[1].proof+=" "+v.names.join(" / ");
      beats[2].proof+=" "+v.year;
    } else if (v.type==="fraction") {
      const reduced=simplify(v.parts,v.take);
      const same=reduced.parts===v.parts;
      question=zh?"涂出的分数还能约分吗？":"Can the shaded fraction be simplified?";
      thread=v.take+"/"+v.parts+" = "+reduced.take+"/"+reduced.parts;
      phrases=zh?[v.parts+"份",v.take+"份",same?"不能再约分":"涂色面积没变"]:
        [v.parts+" equal slices","Shade "+v.take,same?"no common factor":"same area"];
      beats[2].proof+=" "+thread;
    } else if (v.type==="rain") {
      const snow=v.weather==="snow";
      thread=zh?(snow?"雪天放学，屋檐下相遇，共撑一把伞。":"雨天放学，屋檐下相遇，共撑一把伞。"):
        (snow?"A snowy walk home under one umbrella.":"A rainy walk home under one umbrella.");
      if (rewritten) {
        phrases=rows.map(s=>s.narration);
        // Dialogue may deliberately repeat. Its visual context distinguishes the beats.
        beats.forEach((beat,i)=>{beat.point=(zh?["铃响","等候","同行"]:["Bell","Waiting","Together"])[i]+" · "+beat.point;});
        takeaway=thread;
      }
    } else if (v.type==="waves") {
      thread=v.product+" · "+v.benefit;
      if (rewritten) {
        question=rows[0].narration;
        phrases=[v.product,zh?"反相声波":"opposite wave",v.benefit];
      }
    }
  } else if (!matches(rows,defaults.shots)) return null;
  if (phrases.some((phrase,i)=>!phrase.trim() || !rows[i].narration.includes(phrase.trim()))) return null;
  // Valid display strings (for example, a punctuation-only speech balloon)
  // need not be valid editorial claims. Keep those drawings usable.
  try {
    return {story:storyPlan({question,thread,takeaway,beats}),phrases:phrases.map(s=>s.trim())};
  } catch (error) {
    if (!variant && !chart) throw error;
    return null;
  }
}

export function templateLayout(item,i,tall,zh,base) {
  if (item.lesson) return base;
  const pick=(cn,en)=>zh?cn:en;
  if (item.id==="match-cut") return pick("固定中央圆心与半径，标题放在上方","Lock the centre and radius below the headline");
  if (["soda","lens","rings","gauge","ranked","compare","inbox"].includes(item.id)) {
    if (tall) return pick("标题和标记置顶，图形放在下方","Stack the heading and label above the drawing");
    return i===2?pick("左图右文，保留标记","Artwork left and labelled heading right"):
      pick("左文右图，保留标记","Labelled heading left and artwork right");
  }
  if (["glitch","liquid","tempo"].includes(item.id)) return pick("大字居中，动效从文字周围展开","Centre the type within the moving graphic");
  if (["reel","voyage"].includes(item.id)) return pick("标题置于画面上方，保留下方景深","Keep the heading above the layered scene");
  const standard=item.topic?item.id!=="stick-summit":!item.adaptation && !["product","brand"].includes(item.genre) && item.id!=="rain";
  if (standard) {
    if (tall) return item.topic && i===1?pick("上方放大主体，标题移到下方","Enlarge the subject above the title"):
      pick("标题在上，图形居中，底部留给字幕","Centre the artwork below the heading and above captions");
    if (i===1) return pick("标题移到顶部，中央放大关键细节","Move the heading up and enlarge the central detail");
    return i===0?pick("左侧标题，右侧展示主体","Heading on the left, subject on the right"):
      pick("左侧展示结果，右侧标题","Result on the left, heading on the right");
  }
  if (!item.adaptation) return i===2 && item.id!=="rain"?pick("主体居中，标题移至下方","Centre the subject above the closing title"):
    pick("标题置顶，主体居中","Place the subject below a centred headline");
  return base;
}
