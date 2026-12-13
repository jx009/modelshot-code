"use client";
import {useRef,useState} from 'react';

// No eager fetch for a shelf of up to 48 assets. The drawing comes from the
// bounded upload inspection, not decoding every MP3 in the browser.
export default function ShelfAudio({item,zh,onDuration}) {
  const ref=useRef(null);
  const [time,seek]=useState(0),[problem,fail]=useState(false);
  const {duration,peaks,title}=item;
  function jump(next) {
    const node=ref.current;
    if (node.readyState===0) node.preload='metadata';
    node.currentTime=next;seek(next);
  }
  return <div className="an-shelf-audio">
    {duration>0 && <small>{time.toFixed(2)} / {duration.toFixed(2)}s</small>}
    {duration>0 && peaks?.length===96 && <div className="relative">
      <svg viewBox="0 0 192 40" className="h-10 w-full text-primary" preserveAspectRatio="none" aria-hidden="true">
        <path stroke="currentColor" opacity=".7" d={peaks.map((h,i)=>`M${2*i+1} ${20-h/5}v${Math.max(1,2*h/5)}`).join(' ')}/>
        <path stroke="currentColor" strokeWidth="1.5" d={`M${Math.min(192,192*time/duration)} 0v40`}/>
      </svg>
      <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0" type="range" step="0.01" min={0} max={duration} value={Math.min(duration,time)} aria-label={`${zh?'定位音频':'Seek audio'} · ${title}`} onChange={e=>jump(Number(e.target.value))}/>
    </div>}
    <audio ref={ref} controls preload="none" aria-label={title} src={`/api/assets/${encodeURIComponent(item.id)}`}
      onLoadedMetadata={e=>{const n=e.currentTarget.duration;if (!duration && Number.isFinite(n) && n>0 && n<=1800) onDuration(n);}}
      onTimeUpdate={e=>seek(e.currentTarget.currentTime)} onError={()=>fail(true)} onPlaying={()=>fail(false)}/>
    {problem && <small role="alert">{zh?'音频不可用，请检查素材。':'Audio unavailable. Check this asset.'}</small>}
  </div>;
}
