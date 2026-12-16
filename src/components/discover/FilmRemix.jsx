"use client";

import FilmVariables from "./FilmVariables";
import {useEffect,useState} from 'react';
import {Choice} from '@/components/animation/DirectorControls';
import {api} from '@/lib/client-api';
import {changeChart,chartSummary,validChart,remixDefaults,remixProblem,remixSeconds,voiceSuggestion} from '@/lib/video/film-remix';
import {chapterTimes} from "@/lib/video/film-pacing";
import {narrationFits} from '@/lib/video/animation-director';
import {rateLabel} from '@/lib/video/speech-selection';
import {MAX_FILM_SECONDS,MAX_SVG_SECONDS} from '@/lib/video/shot-plan';

function VoiceSample({zh,account,voice,select,login,player,canLogin}) {
  const t=(cn,en)=>zh?cn:en;
  const [library,set]=useState(null),[attempt,retry]=useState(0);
  useEffect(()=>{
    if (!account) return;
    const controller=new AbortController();
    api('/api/animation/agent?catalog=1',{signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted && data.account===account) set(data.voices || []);
    }).catch(()=>{if (!controller.signal.aborted) set(false);});
    return ()=>controller.abort();
  },[account,attempt]);
  if (!account) return <button type="button" className="text-primary" disabled={!canLogin} onClick={login}>{t('登录后可试听已验证音色','Sign in to preview verified voices')}</button>;
  if (!library?.length) return <div>{library===null?t('正在读取样音…','Loading samples…'):t('暂无可用样音，也可先复制无旁白版。','No samples available. You can still copy without a voice.')} <button type="button" className="text-primary" onClick={()=>retry(n=>n+1)}>{t('刷新','Refresh')}</button>{voice && <button type="button" className="ml-2 text-primary" onClick={()=>select(undefined)}>{t('取消旧音色建议','Clear old voice preference')}</button>}</div>;
  const options=library.flatMap(p=>p.voices.map(v=>({...v,p})));
  const match=voiceSuggestion(library,voice);
  const index=match?options.findIndex(v=>v.p.provider===match.provider && v.id===match.id):-1;
  const chosen=options[index];
  return <div className="film-voice-sample">
    <Choice zh={zh} value={index} aria-label={t('建议音色','Suggested voice')} onChange={e=>{
      const v=options[Number(e.target.value)];
      select(v?{id:v.id,provider:v.p.provider,sample:v.sample}:undefined);
    }}>
      <option value={-1}>{t('暂不选音色','No preference')}</option>
      {options.map((v,i)=><option key={`${v.p.provider}:${v.id}`} value={i}>{v.label} · {v.p.language} · {v.p.label}</option>)}
    </Choice>
    {voice && !chosen && <div role="alert">{t('样音已更改，请重新选择。','This sample changed. Choose another voice.')} <button type="button" onClick={()=>select(undefined)}>{t('取消音色','Clear voice')}</button></div>}
    {chosen && <><audio key={chosen.sample} controls preload="none" onPlay={()=>player.current?.pause()} src={chosen.sample}/>
      <small>{t('试听免费。仅保留音色建议，进工作台后另行确认录制。','Free sample. Only the preference is copied. Confirm recording separately in the studio.')} {rateLabel(chosen.p,zh)}</small></>}
  </div>;
}

function ChartFields({draft,patch,zh}) {
  const t=(cn,en)=>zh?cn:en;
  const {chart}=draft;
  const [numbers,set]=useState(()=>chart.values.join(', '));
  const valid=validChart(chart);
  function change(fields) {
    const next={...chart,...fields};
    const ok=validChart(next);
    patch(ok?changeChart(draft,next,zh):{chart:next});
  }
  const summary=valid && chartSummary(chart.values);
  return <fieldset className="film-chart-fields">
    <legend>{t('替换柱形图数据','Replace chart data')}</legend>
    <label>{t('12 个非负数，用逗号或空格分隔','12 non-negative values separated by commas or spaces')}
      <textarea rows={2} maxLength={170} value={numbers} onChange={e=>{
        const raw=e.target.value;set(raw);
        change({values:raw.trim().split(/[，,\s]+/).map(value=>/^\d+(?:\.\d{1,3})?$/.test(value)?Number(value):-1)});
      }}/></label>
    <div className="film-pair">
      <label>{t('单位','Unit')}<input maxLength={12} value={chart.unit} onChange={e=>change({unit:e.target.value})}/></label>
      <label>{t('来源或示例声明','Source or example label')}<input maxLength={42} value={chart.source} onChange={e=>change({source:e.target.value})}/></label>
    </div>
    {summary && <small>{t('峰值','Peak')} {summary.high} · {t('极差','Range')} {summary.spread} {chart.unit}</small>}
    <p>{t('数据改变时更新默认标注和解说，已手改的文案不覆盖。请核对数据与出处。','Changing data updates the default script, not manual edits. Check your numbers and attribution.')}</p>
  </fieldset>;
}

export function filmOptions(draft) {
  const {title,ratio,duration,score,captions,shots,chart,voice}=draft;
  return {title:title.trim(),ratio,duration,autoDuration:draft.autoDuration,score,captions,variant:draft.variant,shots:shots?.map(s=>({title:s.title.trim(),narration:s.narration.trim()})),
    chart:chart && {...chart,source:chart.source.trim(),unit:chart.unit.trim()},voice};
}

export default function FilmRemix({item,zh,draft,update,busy,account,player,login,apply,modified}) {
  const t=(cn,en)=>zh?cn:en;
  const patch=fields=>{
    const next={...draft,...fields};
    if (next.autoDuration && next.shots && (fields.shots || fields.autoDuration)) next.duration=remixSeconds(item,zh,next.shots);
    update(next);
  };
  const problem=remixProblem(item,draft);
  const timing=draft.shots?chapterTimes(draft.shots,draft.duration || item.duration):[];
  const [reset,bump]=useState(0);
  const messages={variant:t('请补齐画面参数后再预览。','Complete the artwork settings before previewing.'),title:t('请填写项目名称。','Add a project name.'),duration:item.kind==="svg"?t("请选择范围内的整数秒。","Enter whole seconds within range."):t(`请输入 6 到 ${MAX_FILM_SECONDS} 秒，最多三位小数。`,`Enter 6–${MAX_FILM_SECONDS} seconds with up to three decimals.`),
    chart:t('请填写 12 个 0–1000000 的数值（最多三位小数）、来源与单位。','Enter 12 values (0–1,000,000; up to three decimals), a source and a unit.'),shots:t('请补齐镜头标题。','Complete the shot titles.')};
  function editShot(i,field,value) {
    patch({shots:draft.shots.map((s,index)=>index===i?{...s,[field]:value}:s),manual:[...new Set([...(draft.manual || []),`${field}-${i}`])]});
  }
  return <fieldset className="film-remix" disabled={busy}>
    <label>{t('项目名称','Project name')}<input maxLength={60} value={draft.title} onChange={e=>patch({title:e.target.value,manual:[...new Set([...(draft.manual || []),'project'])]})}/></label>
    <div className="film-pair">
      <label>{t('画幅','Frame')}<Choice zh={zh} value={draft.ratio} aria-label={t('画幅','Frame')} onChange={e=>patch({ratio:e.target.value})}>{['16:9','9:16','1:1','4:3'].map(r=><option key={r}>{r}</option>)}</Choice></label>
      <label>{item.kind==='svg'?t('循环 · 2','Loop · 2'):t('总长 · 6','Duration · 6')}–{item.kind==="svg"?MAX_SVG_SECONDS:MAX_FILM_SECONDS}{t(' 秒',' s')}<input type="number" min={item.kind==='svg'?2:6} max={item.kind==="svg"?MAX_SVG_SECONDS:MAX_FILM_SECONDS} step={item.kind==="svg"?1:.001} value={draft.duration || ''} onChange={e=>patch({duration:Number(e.target.value),autoDuration:draft.shots?false:undefined})}/></label>
    </div>
    {draft.shots && <label className="film-score"><input type="checkbox" checked={!!draft.autoDuration} onChange={e=>patch({autoDuration:e.target.checked})}/>{t("按文稿估时，首次整片配音后按录音调整","Estimate from the script and match the first full recording")}</label>}
    {item.lesson && <small>{t("画面中的年代和报文取自原例。更换讲解主题时可选「只用风格」，重新生成画面。","Dates and messages are part of the illustration. For a new topic, choose Style only to generate fresh artwork.")}</small>}
    <FilmVariables {...{item,zh,draft}} update={patch}/>
    {draft.chart && <ChartFields key={reset} {...{draft,patch,zh}}/>}
    {draft.shots?.map((shot,i)=><details key={i} className="film-beat">
      <summary>{String(i+1).padStart(2,'0')} · {shot.title || t('未命名','Untitled')} · {(timing[i].duration).toFixed(1)}s</summary>
      <label>{t('画面标题','Headline')}<input maxLength={40} value={shot.title} onChange={e=>editShot(i,'title',e.target.value)}/></label>
      <label>{t('旁白与字幕文稿','Narration and captions')}<textarea rows={3} maxLength={400} value={shot.narration} onChange={e=>editShot(i,'narration',e.target.value)}/></label>
      {!narrationFits(shot.narration,timing[i].duration) && <small>{t('文稿偏长，建议精简或延长。','Consider shortening the script or extending the film.')}</small>}
    </details>)}
    {draft.shots && <label>{t('字幕','Captions')}<Choice zh={zh} value={draft.captions} aria-label={t('字幕','Captions')} onChange={e=>patch({captions:e.target.value})}>
      {[["off","关闭","Off"],["outline","描边","Outline"],["panel","底色","Panel"],["top","顶部","Top"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
    </Choice></label>}
    <label className="film-score"><input type="checkbox" checked={draft.score} onChange={e=>patch({score:e.target.checked})}/> {t('保留原创配乐与音效','Keep the original soundtrack')}</label>
    {draft.shots && <VoiceSample canLogin={!problem} {...{account,login,player,zh}} voice={draft.voice} select={voice=>patch({voice})}/>}
    {problem && <p role="alert">{messages[problem] || t('请检查设置。','Check settings.')}</p>}
    <div className="film-recipe-actions">
      <button type="button" onClick={()=>{bump(n=>n+1);update(remixDefaults(item,zh));}}>{t('重置','Reset')}</button>
      <button type="button" disabled={!!problem || !modified} onClick={apply}>{modified?t('预览我的版本','Preview my edit'):t('已同步预览','Preview up to date')}</button>
    </div>
  </fieldset>;
}
