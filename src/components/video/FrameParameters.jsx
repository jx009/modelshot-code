"use client";
import {useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AudioLines,Check,ChevronDown,Clock3,Monitor,VolumeX} from 'lucide-react';
import useAnchoredPanel from '@/components/ui/useAnchoredPanel';
import {RatioGrid} from '@/components/ui/ImageSizePicker';
import {ANIMATION_RATIOS} from '@/lib/video/entry-modes';
import {validFilmSeconds,MAX_FILM_SECONDS,MAX_SVG_SECONDS} from '@/lib/video/shot-plan';
import {canvasSize} from '@/lib/domain/studio/animation-templates';
import './frame-parameters.css';

export function FilmParameter({title,icon:Icon,children,disabled,label,width=296,variant,highlighted}) {
  const id=useId();
  const styles=variant==='styles';
  const {expanded,position,host,trigger,panel,toggle,close}=useAnchoredPanel({disabled,width,center:styles,maxHeight:styles?406:600,closeOnScroll:true});
  return <><button type="button" ref={trigger} data-parameter={variant} data-highlighted={highlighted || undefined} aria-label={title} aria-description={label} aria-controls={expanded?id:undefined} aria-haspopup="dialog" aria-expanded={expanded} className="isp-trigger vx-param" disabled={disabled} onClick={toggle}>
    <Icon size={15}/><span>{label}</span><ChevronDown size={12}/></button>
    {expanded && position && host && createPortal(<div ref={panel} style={position} data-parameter={variant} id={id} role="dialog" aria-label={title} className="isp-panel vx-param-panel">
      {!styles && variant!=='duration' && <header>{title}</header>}{children(close)}
    </div>,host)}</>;
}

export function SoundParameter({zh,autoSound,edit,disabled}) {
  const options = [
    {enabled:true, icon:AudioLines, text:zh?'自动配乐与音效':'AI score & effects'},
    {enabled:false, icon:VolumeX, text:zh?'仅画面':'Silent'},
  ];
  const active = options[autoSound ? 0 : 1];
  return <FilmParameter icon={active.icon} title={zh?'声音设计':'Sound design'} label={active.text} variant="sound" width={212} disabled={disabled}>
    {close=><div className="vx-sound-options" onKeyDown={event=>{
      if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      (event.target.nextElementSibling || event.target.previousElementSibling)?.focus();
    }}>
      {options.map(({enabled,icon:Icon,text})=><button type="button" key={text} aria-pressed={enabled===autoSound}
        onClick={()=>{edit({autoSound:enabled});close();}}>
        <Icon size={16}/><span>{text}</span>{enabled===autoSound && <Check size={15}/>}
      </button>)}
    </div>}
  </FilmParameter>;
}

function durationLabel(seconds,svg,zh) {
  if (!svg && seconds>=60 && seconds%60===0) return (seconds/60)+(zh?" 分钟":" min");
  return seconds+"s";
}

function Seconds({seconds,automatic,svg,edit,close,zh}) {
  const [value,setValue]=useState(String(seconds));
  const [typed,setTyped]=useState(false);
  const dragging=useRef(false);
  const max=svg?MAX_SVG_SECONDS:MAX_FILM_SECONDS, n=Number(value);
  const valid=validFilmSeconds(n) && n<=max && (!svg || Number.isInteger(n));
  const shown=valid?n:seconds;
  const auto=automatic && !typed && value===String(seconds);
  function apply(duration) {
    setValue(String(duration));
    if (automatic || duration!==seconds) edit({duration,manualDuration:true});
  }
  function release(event) {
    if (!dragging.current) return;
    dragging.current=false;
    apply(event.currentTarget.valueAsNumber);
  }
  function done() {
    if (!valid) return;
    if (!auto) apply(n);
    close();
  }
  return <div className="vx-duration">
    <div className="vx-duration-head">
      <strong>{zh?'视频时长':'Duration'}</strong>
      <label><input type="number" aria-label={zh?'时长（秒）':'Duration in seconds'} inputMode={svg?"numeric":"decimal"} min={1} max={max} step={svg?1:.001} value={value}
        aria-invalid={!valid} onChange={event=>{setTyped(true);setValue(event.target.value);}} onKeyDown={event=>{
          if(event.key==='Enter' && !event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();done();}
        }}/>{zh?'秒':'s'}</label>
    </div>
    <input data-panel-focus type="range" min={1} max={max} step={1} value={shown} aria-label={zh?'调整时长':'Adjust duration'}
      aria-valuetext={zh?`${shown} 秒`:`${shown} s`} style={{'--fill':`${100*(shown-1)/(max-1)}%`}}
      onPointerDown={event=>{dragging.current=true;event.currentTarget.setPointerCapture?.(event.pointerId);}}
      onChange={event=>{
        // Keep the live readout local. Rebuilding the studio preview on every pointer move is expensive.
        if (dragging.current) setValue(event.target.value);
        else apply(event.target.valueAsNumber);
      }}
      onPointerCancel={()=>{dragging.current=false;setTyped(false);setValue(String(seconds));}} onPointerUp={release} onLostPointerCapture={release}/>
    <div className="vx-duration-scale" data-long={!svg}>
      {(svg?[1,30,60,90,max]:[...new Set([1,30,60,120,180,300,600,900,1200,max].filter(n=>n<=max))]).map(mark=><button type="button" key={mark}
        data-selected={!auto && valid && n===mark} aria-pressed={!auto && valid && n===mark} onClick={()=>apply(mark)}>{durationLabel(mark,svg,zh)}</button>)}
    </div>
    {!valid && <p role="alert">{svg ? (zh?"请输入 1 到 120 之间的整数。":"Enter a whole number from 1 to 120.") : (zh?`当前渲染容量为 1 到 ${max} 秒，最多三位小数。`:`Use 1–${max} seconds with up to three decimals.`)}</p>}
    <footer>
      {svg ? <div className="vx-short-presets">
        {[3,6,8,12,15].map(mark=><button type="button" key={mark} aria-pressed={valid && n===mark} onClick={()=>apply(mark)}>{mark}s</button>)}
      </div> : <button type="button" role="switch" aria-checked={auto} onClick={()=>{
        if (auto) apply(shown);
        else {edit({manualDuration:false});close();}
      }}><i/>{zh?'自动时长':'Auto duration'}</button>}
      <button type="button" className="vx-duration-done" disabled={!valid} onClick={done}>{zh?'完成':'Done'}</button>
    </footer>
  </div>;
}
export default function FrameParameters({ratio,seconds,automatic,svg,zh,edit,disabled}) {
  return <><FilmParameter disabled={disabled} title={zh?'画幅比例':'Aspect ratio'} icon={Monitor} label={ratio}>{close=><>
    <RatioGrid ratios={ANIMATION_RATIOS} value={ratio} onChange={value=>edit({ratio:value})} zh={zh}/>
    <footer><span>{canvasSize(ratio).join(' × ')} px</span><button type="button" onClick={close}>{zh?'完成':'Done'}</button></footer>
  </>}</FilmParameter>
  <FilmParameter disabled={disabled} title={zh?'视频时长':'Duration'} icon={Clock3} variant="duration" width={338} label={automatic?(zh?'自动时长':'Auto'):durationLabel(seconds,svg,zh)}>
    {close=><Seconds {...{seconds,automatic,svg,edit,close,zh}}/>}
  </FilmParameter></>;
}
