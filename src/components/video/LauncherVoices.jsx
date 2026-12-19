"use client";
import {useEffect,useRef,useState} from 'react';
import PersonalVoices from "../animation/PersonalVoices";
import {Check,Play,Pause} from 'lucide-react';
import {offerTerms,rateLabel} from '@/lib/video/speech-selection';
import '../ui/image-size-picker.css';
import './video-modes.css';

export function SpeakerList({library,voice,select,zh}) {
  const audio=useRef(null);
  const [playing,set]=useState(''),[failed,fail]=useState(false);
  const [lang,filter]=useState('');
  const langs=[...new Set(library.map(o=>o.language))];
  useEffect(()=>{
    const player=audio.current;
    return ()=>player.pause();
  },[]);
  function preview(url) {
    const player=audio.current;
    player.pause();fail(false);
    if(playing===url){set('');return;}
    player.src=url;set(url);
    player.play().catch(error=>{if(error.name!=='AbortError'){fail(true);set('');}});
  }
  return <div className="vx-speakers">
    <audio ref={audio} preload="none" onEnded={()=>set('')} onPause={()=>set('')} onPlaying={e=>set(e.currentTarget.getAttribute('src'))}/>
    {langs.length>1 && <div className="isp-resolutions">{['',...langs].map(l=><button type="button" aria-pressed={lang===l} key={l} onClick={()=>{audio.current.pause();filter(l);}}>{l || (zh?'全部':'All')}</button>)}</div>}
    {library.filter(o=>!lang || o.language===lang).flatMap(o=>o.voices.map(v=>{
      const chosen=voice.provider===o.provider && voice.id===v.id && voice.quote===o.quote;
      return <div key={`${o.provider}:${v.id}`} className="vx-speaker" data-selected={chosen}>
        <button type="button" aria-label={`${zh?'免费试听':'Free sample'} ${v.label}`} aria-pressed={playing===v.sample} onClick={()=>preview(v.sample)}>{playing===v.sample?<Pause size={14}/>:<Play size={14}/>}</button>
        <button type="button" aria-pressed={chosen} onClick={()=>select({mode:'library',provider:o.provider,id:v.id,...offerTerms(o)})}>
          <strong>{v.label}{o.defaultVoice===v.id && <small>{zh?' 默认':' Default'}</small>}</strong>
          <small>{v.personal?(zh?"我的音色":"My voice"):v.traits || o.language} · {rateLabel(o,zh)}</small></button>{chosen && <Check size={15}/>}
      </div>;
    }))}
    {failed && <p role="alert">{zh?'样音加载失败，请刷新音色库。':'Sample unavailable. Refresh the library.'}</p>}
  </div>;
}
export default function LauncherVoices({zh,voice,select,open,account,library,refresh}) {
  const panel=useRef(null);
  return <div ref={panel} onPlayCapture={e=>{for(const a of panel.current.querySelectorAll("audio")) if (a!==e.target) a.pause();}}><div className="isp-resolutions">
    <button type="button" aria-pressed={voice.mode==='auto'} onClick={()=>select({mode:'auto'})}>{zh?'按语言推荐':'Auto'}</button>
    <button type="button" aria-pressed={voice.mode==='off'} onClick={()=>select({mode:'off'})}>{zh?'无人声':'No voice'}</button>
  </div>{account && <PersonalVoices onListen={()=>panel.current.querySelectorAll(".vx-speakers audio").forEach(a=>a.pause())} {...{zh,library,refresh}} onPick={v=>select({mode:'library',provider:v.p.provider,id:v.id,...offerTerms(v.p)})}/>}
  {!account?<p>{zh?'登录后可免费试听已发布音色。':'Sign in for free voice previews.'}</p>:library===null?<p>{zh?'加载音色…':'Loading…'}</p>:library.length?<SpeakerList {...{zh,voice,select,library}}/>:<p>{library===false?(zh?'加载失败':'Could not load voices'):(zh?'暂无已发布音色，可在工作台上传旁白。':'No published voices. Upload narration in the studio.')}</p>}
  <footer><span>{zh?'样音免费':'Free samples'}</span><button type="button" onClick={open}>{zh?'工作台配置 →':'More settings →'}</button></footer></div>;
}
