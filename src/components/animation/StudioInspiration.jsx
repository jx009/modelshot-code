"use client";
import {useEffect,useState} from 'react';
import {api} from '@/lib/client-api';
import {filmGenres,filmRecipe} from '@/lib/video/film-templates';
import '../discover/film-gallery.css';
import FilmTile from '../discover/FilmTile';

export default function StudioInspiration({zh,kind,open,disabled}) {
  const [items,set]=useState(null),[retry,refresh]=useState(0),[active,hover]=useState(''),[genre,filter]=useState('');
  useEffect(()=>{
    const ctrl=new AbortController();
    api('/api/animation/templates',{signal:ctrl.signal}).then(({items})=>{
      if(!ctrl.signal.aborted) set(items.flatMap(row=>{
        const recipe=filmRecipe(row.id,row.version);
        return recipe?[{...recipe,...row}]:[];
      }));
    }).catch(()=>{if(!ctrl.signal.aborted)set(false);});
    return ()=>ctrl.abort();
  },[retry]);
  const available=(items || []).filter(f=>f.kind===kind);
  const rows=available.filter(f=>!genre || genre===f.genre);
  return <section className="vs-explore">
    <header><h2>{zh?'从一部作品开始':'Start with a film'}</h2><button type="button" disabled={disabled} onClick={()=>open(true)}>{zh?'全部模板 ↗':'All templates ↗'}</button></header>
    {available.length>0 && <div className="vs-genres">{[['','全部','All'],...filmGenres.filter(([id])=>available.some(f=>f.genre===id))].map(([id,cn,en])=><button type="button" key={id} aria-pressed={genre===id} onClick={()=>filter(id)}>{zh?cn:en}</button>)}</div>}
    {items===null?<p>{zh?'正在载入模板…':'Loading…'}</p>:!rows.length?<p>{items===false?(zh?'无法载入模板。':'Could not load templates.'):(zh?'暂无上架作品。':'No films available.')} <button onClick={()=>{filter('');refresh(n=>n+1);}}>{zh?'刷新':'Refresh'}</button></p>:
      <div className="vs-grid">{rows.map(item=><button type="button" key={item.id} disabled={disabled} onClick={()=>open(item.id)} onMouseEnter={()=>hover(item.id)} onMouseLeave={()=>hover('')} onFocus={()=>hover(item.id)} onBlur={()=>hover('')}>
        <span><FilmTile item={item} zh={zh} playing={active===item.id}/><small>{item.duration}s</small></span>
        <strong>{zh?item.title:item.titleEn}</strong></button>)}</div>}
  </section>;
}
