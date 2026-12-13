"use client";

import {Choice} from '@/components/animation/DirectorControls';
import {variableDefaults,changeVariables,metricIds} from '@/lib/video/film-variables';

export default function FilmVariables({item,zh,draft,update}) {
  const t=(cn,en)=>zh?cn:en;
  const v=draft.variant || variableDefaults(item.id,zh);
  if (!v) return null;
  const set=fields=>update(changeVariables(draft,{...v,...fields},zh));
  const text=(key,label,n)=><label>{label}<input value={v[key]} maxLength={n} onChange={e=>set({[key]:e.target.value})}/></label>;
  const color=(key,label)=><label>{label}<input type="color" value={v[key]} onChange={e=>set({[key]:e.target.value})}/></label>;
  const triple=(key,label,n)=>v[key].map((line,i)=><label key={i}>{label} {i+1}<input maxLength={n} value={line} onChange={e=>set({[key]:v[key].map((old,j)=>i===j?e.target.value:old)})}/></label>);
  const range=(key,label,min,max)=><label>{label} · {v[key]}<input type="range" value={v[key]} min={min} max={max} step={1} onChange={e=>{
    const value=Number(e.target.value);
    set({[key]:value,...(key==='parts'?{take:Math.min(value-1,v.take)}:{})});
  }}/></label>;
  return <fieldset className="film-chart-fields film-variables">
    <legend>{t('画面内容','Artwork')}</legend>
    {item.adaptation && item.kind==='svg' && <>
      {color('color',t('主题色','Accent color'))}
      {range('cycles',t('循环次数','Cycles'),1,4)}
      {item.id==='reveal' && <small>{t('项目名称会同步显示在字标上。','Your project title is the wordmark.')}</small>}
    </>}
    {metricIds.includes(v.type) && <>
      {v.values.map((value,i)=><label key={i}>{v.type==='gauge'?`${t('阶段','Stage')} ${i+1}`:v.type==='rings'?`${t('圆环','Ring')} ${i+1}`:'ABC'[i]} · {value}%
        <input type="range" min={0} max={100} step={1} value={value} onChange={e=>set({values:v.values.map((n,j)=>i===j?Number(e.target.value):n)})}/>
      </label>)}
      {text('source',t('数据来源或示例说明','Data source or example label'),24)}
    </>}
    {v.type==='song' && <>
      {text('year',t('年代或时间标记','Time marker'),8)}{text('event',t('共同事件','Shared event'),22)}
      {triple('names',t('并列时间带','Timeline'),16)}
      <small>{t('图中三条线表示同时存在，不代表实际年限。请核实年代和史实。','The three bands show coexistence, not elapsed years. Check dates and facts.')}</small>
    </>}
    {v.type==='fraction' && <>
      {range('parts',t('等分份数','Equal parts'),2,12)}{range('take',t('涂色份数','Shaded parts'),1,v.parts-1)}
      <small>{t('扇形、标注和最简分数会一起重算。','Sectors, labels and reduced fraction update together.')}</small>
    </>}
    {v.type==='waves' && <>
      {text('product',t('耳机名称','Headphone name'),22)}{text('benefit',t('产品卖点','Product benefit'),24)}{color('color',t('声波与部件颜色','Signal and part color'))}
    </>}
    {v.type==='rain' && <>
      <div className="film-pair">{color('hero',t('主角服装','Lead outfit'))}{color('friend',t('同伴服装','Friend outfit'))}</div>
      <Choice zh={zh} aria-label={t('天气','Weather')} value={v.weather} onChange={e=>{
        const weather=e.target.value;
        const line=weather==='snow'?t('下雪了！','It’s snowing!'):t('还在下？','Still raining?');
        set({weather,lines:v.lines.map((old,i)=>i===1 && ['下雪了！','还在下？','It’s snowing!','Still raining?'].includes(old)?line:old)});
      }}><option value="rain">{t('下雨','Rain')}</option><option value="snow">{t('下雪','Snow')}</option></Choice>
      {triple('lines',t('对白气泡','Speech balloon'),18)}
    </>}
    {v.type==='orbit' && <>
      <Choice zh={zh} aria-label={t('飞行主体','Orbiting shape')} value={v.satellite} onChange={e=>set({satellite:e.target.value})}>
        <option value="wings">{t('卫星','Satellite')}</option><option value="probe">{t('探测器','Probe')}</option><option value="star">{t('星芒','Star')}</option>
      </Choice>
      {range('tilt',t('轨道倾角','Tilt'),-60,60)}{range('radius',t('轨道短半径','Minor radius'),60,174)}{range('turns',t('每轮公转圈数','Orbits per loop'),1,4)}
      {color('color',t('星球颜色','Planet color'))}
    </>}
    {draft.shots && <small>{t('同步更新默认分镜和文稿，手动改过的文字不覆盖。','Updates default shots and narration without overwriting manual edits.')}</small>}
  </fieldset>;
}
