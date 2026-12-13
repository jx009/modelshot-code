"use client";
import {useId,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,Clock3,Monitor} from 'lucide-react';
import useAnchoredPanel from '@/components/ui/useAnchoredPanel';
import {RatioGrid} from '@/components/ui/ImageSizePicker';
import {ANIMATION_RATIOS} from '@/lib/video/entry-modes';
import {canvasSize} from '@/lib/domain/studio/animation-templates';

export function FilmParameter({title,icon:Icon,children,disabled,label,width=296}) {
  const id=useId();
  const {expanded,position,host,trigger,panel,toggle,close}=useAnchoredPanel({disabled,width,closeOnScroll:true});
  return <><button type="button" ref={trigger} aria-label={title} aria-controls={expanded?id:undefined} aria-haspopup="dialog" aria-expanded={expanded} className="isp-trigger vx-param" disabled={disabled} onClick={toggle}>
    <Icon size={15}/><span>{label}</span><ChevronDown size={12}/></button>
    {expanded && position && host && createPortal(<div ref={panel} style={position} id={id} role="dialog" aria-label={title} className="isp-panel vx-param-panel">
      <header>{title}</header>{children(close)}
    </div>,host)}</>;
}
function Seconds({seconds,automatic,svg,edit,close,zh}) {
  const [value,set]=useState(String(seconds));
  const max=svg?60:120;
  const valid=Number.isInteger(Number(value)) && Number(value)>0 && Number(value)<=max;
  function pick(duration) {
    edit({duration:duration || seconds,manualDuration:!!duration});close();
  }
  return <><div className="isp-ratios">
    {!svg && <button type="button" aria-pressed={automatic} onClick={()=>pick(null)}>{zh?'自动':'Auto'}</button>}
    {(svg?[3,6,8,12,15,30,60]:[8,12,15,30,60,90,120]).map(n=><button type="button" key={n} aria-pressed={!automatic && seconds===n} onClick={()=>pick(n)}>{n}s</button>)}
  </div><footer><label>{zh?'自定义':'Custom'}　<input type="number" value={value} min={1} max={max} step={1} onChange={e=>set(e.target.value)} onKeyDown={e=>{
    if(e.key==='Enter' && !e.nativeEvent.isComposing){e.preventDefault();e.stopPropagation();if(valid) pick(Number(value));}
  }}/> s</label><button type="button" disabled={!valid} onClick={()=>pick(Number(value))}>{zh?'完成':'Done'}</button></footer>
  <p>{zh?`支持 1–${max} 秒。`:`Choose 1–${max} seconds.`}{!svg && (zh?'自动模式根据文稿长度安排分镜。':'Auto adjusts timing to your script.')}</p></>;
}
export default function FrameParameters({ratio,seconds,automatic,svg,zh,edit,disabled}) {
  return <><FilmParameter disabled={disabled} title={zh?'画幅比例':'Aspect ratio'} icon={Monitor} label={ratio}>{close=><>
    <RatioGrid ratios={ANIMATION_RATIOS} value={ratio} onChange={value=>edit({ratio:value})} zh={zh}/>
    <footer><span>{canvasSize(ratio).join(' × ')} px</span><button type="button" onClick={close}>{zh?'完成':'Done'}</button></footer>
  </>}</FilmParameter>
  <FilmParameter disabled={disabled} title={zh?'视频时长':'Duration'} icon={Clock3} label={automatic?(zh?'自动时长':'Auto'):`${seconds}s`}>
    {close=><Seconds {...{seconds,automatic,svg,edit,close,zh}}/>}
  </FilmParameter></>;
}
