"use client";
import StudioAudio from "./StudioAudio";
import {useEffect,useRef,useState} from 'react';
import {validLoop} from '@/lib/video/music-region';

// The proposed window remains local until the author explicitly applies it.
// A catalog edit cannot change previously saved film timings.
export default function LoopPicker({src,duration,initial,zh,apply,disabled,admin=false}) {
  const t=(cn,en)=>zh?cn:en;
  const [region,change]=useState(()=>initial || {from:0,to:Math.min(8,Math.floor(duration*1000)/1000)});
  const [repeat,preview]=useState(false),[failed,fail]=useState(false);
  const audio=useRef(null);
  const valid=validLoop(region,duration);
  useEffect(()=>{
    const node=audio.current;
    function hide() {if (document.hidden) node.pause();}
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);node.pause();};
  },[src]);
  useEffect(()=>{
    if (!valid || !repeat) return;
    const node=audio.current;
    let frame;
    function tick() {
      // timeupdate alone can arrive an entire short loop late. Carry the
      // overshoot into the next pass rather than accumulating that delay.
      if (!node.paused && !node.seeking && (node.currentTime>=region.to || node.currentTime<region.from-.02)) {
        node.currentTime=region.from+Math.max(0,node.currentTime-region.to)%(region.to-region.from);
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[region,valid,repeat]);
  const clamp=n=>Math.max(0,Math.min(duration,Math.round(n*1000)/1000));
  const update=fields=>{preview(false);audio.current?.pause();change({...region,...fields});};
  async function play() {
    const node=audio.current;
    if (repeat) {node.pause();preview(false);return;}
    fail(false);preview(true);
    try {node.currentTime=region.from;await node.play();} catch {if (node.isConnected) {fail(true);preview(false);}}
  }
  return <details className="an-loop-picker" onToggle={event=>{if (!event.currentTarget.open) {preview(false);audio.current?.pause();}}}>
    <summary>{admin?t('设置推荐循环点','Suggested loop'):t('循环片段','Loop excerpt')} · {region.from}–{region.to}s</summary>
    <StudioAudio zh={zh} label={t("循环片段","Loop excerpt")} audioRef={audio} src={src} duration={duration} onError={()=>{preview(false);fail(true);}}
      onPause={e=>{if (!e.currentTarget.ended) preview(false);}}
      onEnded={event=>{if (repeat && valid) {const a=event.currentTarget;a.currentTime=region.from;a.play().catch(()=>preview(false));}}}
      />
    <div className="grid gap-2 grid-cols-2">{['from','to'].map(key=><div key={key}>
      <label>{key==='from'?t('原曲起点','Source in'):t('原曲终点','Source out')}
        <input type="number" step={.01} min={0} max={duration} value={region[key]} onChange={e=>update({[key]:clamp(Number(e.target.value))})}/></label>
      <button type="button" className="text-primary" onClick={()=>update({[key]:clamp(audio.current.currentTime)})}>{t('取当前时间','Use playhead')}</button>
    </div>)}</div>
    {!valid && <p role="alert">{t('请选择原曲内 0.5–30 秒的片段。','Choose 0.5–30 seconds within the source.')}</p>}
    {failed && <p role="alert">{t('无法试听，请重试。','Preview unavailable. Retry.')}</p>}
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={!valid || disabled} onClick={play}>{repeat?t('停止试听','Stop preview'):t('循环试听','Preview loop')}</button>
      <button type="button" className="text-primary" disabled={!valid || disabled} onClick={()=>{audio.current?.pause();preview(false);apply(region);}}>{admin?t('采用循环点','Set points'):t('使用这个片段','Use excerpt')}</button>
      {initial && <button type="button" disabled={disabled} onClick={()=>{audio.current?.pause();preview(false);apply(null);}}>{admin?t('清空循环点','Clear points'):t('恢复整曲','Use whole track')}</button>}
    </div>
  </details>;
}
