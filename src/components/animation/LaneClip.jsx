"use client";

import {useRef,useState} from 'react';
import {actionPoints} from '@/lib/video/motion-edit';
import {effectAnchor,snapAudio} from '@/lib/video/lane-edit';

export default function LaneClip({lane,source,cell,scenes,total,time,title,disabled,change,click,children}) {
  const start=cell.start,end=start+cell.duration;
  const drag=useRef(null),suppressed=useRef(false);
  const [draft,show]=useState(null);
  const movable=change && !cell.empty && !disabled && (lane==='music' || lane==='voice' && !cell.shot || (cell.shot && Number.isInteger(cell.event)));
  function down(event) {
    if (!movable || !event.isPrimary || event.button!==0) return;
    const el=event.currentTarget;
    const width=el.parentElement.getBoundingClientRect().width;
    if (!width) return;
    const box=el.getBoundingClientRect(),border=Math.min(8,box.width/4);
    const edge=event.clientX<box.left+border?'start':event.clientX>box.right-border?'end':'move';
    el.setPointerCapture(event.pointerId);
    const shot=lane==='effects' && scenes[cell.shot-1];
    const anchor=shot && edge==='move'?effectAnchor(shot.fx?.[cell.event]):0;
    const actions=shot?actionPoints(source?JSON.parse(source):null,shot).map(p=>p.at+shot.start):[];
    drag.current={edge,x:event.clientX,id:event.pointerId,scale:total/width,anchor,actions};
  }
  function resize(edge,delta) {
    const from=start+(edge==='end'?0:delta),to=end+(edge==='start'?0:delta);
    return {edge,delta,from,to};
  }
  function proposal(event) {
    const current=drag.current;
    if (!current || current.id!==event.pointerId) return;
    const {x,edge,scale}=current;
    if (Math.abs(event.clientX-x)<4) return null;
    const origin=edge==='end'?end:start;
    const seconds=origin+(event.clientX-x)*scale;
    const {anchor,actions}=current;
    const snap=snapAudio(seconds+anchor,scenes,time,event.altKey?0:Math.min(.15,scale*5),actions)-anchor;
    return {...resize(edge,Number((snap-origin).toFixed(3))),snapped:!event.altKey && Math.abs(snap-seconds)>.0001,point:snap+anchor};
  }
  function move(event) {
    if (event.pointerId===drag.current?.id) show(proposal(event));
  }
  function commit(edit) {
    if (!movable || !edit?.delta) return;
    const {edge,delta,from,to}=edit;
    change({edge,delta,lane,shotId:scenes[cell.shot-1]?.shotId,slot:cell.event},Math.max(0,Math.min(total,from)),`${title} → ${from.toFixed(2)} – ${to.toFixed(2)}s`);
  }
  function cancel() {drag.current=null;show(null);}
  function finish(event) {
    if (event.pointerId!==drag.current?.id) return;
    const final=proposal(event);
    if (final) {suppressed.current=true;setTimeout(()=>{suppressed.current=false;},0);commit(final);}
    cancel();
  }
  function keyboard(event) {
    if (event.key==='Escape') {cancel();return;}
    if (!movable || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    commit(resize(event.shiftKey?'end':event.altKey?'start':'move',event.key==='ArrowLeft'?-.1:.1));
  }
  const position=(from,to)=>({left:`${100*from/total}%`,width:`${100*Math.max(.01,to-from)/total}%`});
  return <>
    <button type="button" title={title} aria-label={title} disabled={disabled} data-empty={!!cell.empty} data-draggable={!!movable}
      style={{...position(start,end),zIndex:lane==='effects' && cell.event!=null?1:0}} data-accent={lane==='effects' && cell.event!=null}
      onClick={e=>{if (!suppressed.current || !e.detail) click();}} onKeyDown={keyboard} onPointerDown={down} onPointerMove={move}
      onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerUp={finish}>{children}</button>
    {draft?.snapped && <i className="vs-snap" aria-hidden style={{left:`${100*draft.point/total}%`}}/>}
    {draft && <output className="an-audio-ghost" data-snapped={draft.snapped} style={position(draft.from,draft.to)}>{draft.from.toFixed(2)} – {draft.to.toFixed(2)}s</output>}
  </>;
}
