import {at,box,circle,clamp,glow,line,orderedActions,path,ring,stroke,text} from "./stage.js";

// A message has an explicit direction. The two positions and all row
// baselines are fixed so a later shot can continue the same exchange.
export function exchangeScene(s) {
  const {w,h,tall,k,p,a,items,endpoints,focus,caption,draw,enter,finish,move}=s;
  if (!endpoints.every(Boolean) || endpoints.length!==2 || endpoints[0]===endpoints[1] ||
      !items.every(row=>row.direction)) return null;
  const x=[w*.222,w*.778],y=h*.255;
  const stations=Math.min(w*.32,212),depth=tall?96:73;
  const y0=y+depth*.64+25,y1=h*.819;
  const step=(y1-y0)/items.length;
  const previous=s.prior?.exchange;
  const signature=JSON.stringify([endpoints,items.map(row=>[row.label,row.direction])]);
  const last=previous?.signature===signature?Math.min(previous.focus,focus):-1;
  const schedule=orderedActions(s,items.map((_,i)=>i).filter(i=>i>last && i<=focus));
  let body=box(0,0,w,h,"url(#wash)")+box(0,0,w,h,"url(#grid)",0,'opacity=".42"')+
    caption(44,tall?125:82,w-88,k,tall?43:42)+
    x.map(xx=>line(`M${xx} ${y}V${y1+18}`,k,1.8,.38,'stroke-dasharray="5 8"')).join("");
  endpoints.forEach((label,i)=>{
    const color=i?k:a;
    const icon=i?"M-13 -12H13V12H-13ZM-8 -5H8M-8 5H8":"M-15 -10H15V9H-15ZM0 9V15M-8 15H8";
    body+=at(x[i],y,box(-stations/2,-depth/2,stations,depth,p,14,stroke(color,2))+circle(-stations/2+30,0,20,color,'opacity=".17"')+
      at(-stations/2+30,0,line(icon,color,2.5))+text(-stations/2+59,8,label,25,k,stations-73,"start",760));
  });
  items.slice(0,focus+1).forEach(({label,note,direction},i)=>{
    const from=direction==="forward"?0:1,to=1-from,dy=y0+(i+.5)*step,dx=from?-1:1;
    const startX=x[from]+dx*7,endX=x[to]-dx*6;
    const hot=i===focus,color=hot && from===0?a:k;
    const d=`M${startX} ${dy}H${endX}`;
    const arrow=path(`M${endX} ${dy}l${-dx*16} -9v18Z`,color);
    const copy=text(w/2,dy-11,label,Math.min(27,step*.39),color,w*.44,"middle",800)+
      text(w/2,dy+Math.min(26,step*.35),note,Math.min(20,step*.30),k,w*.445,"middle",450);
    if (hot) body+=box(x[0]+18,dy-step*.45,x[1]-x[0]-36,step*.9,a,8,'opacity=".1"');
    if (schedule.has(i)) {
      const [start,end]=schedule.get(i);
      body+=draw("message"+i,d,color,hot?4:2.5,start,end)+
        move("arrow"+i,arrow,Math.max(start,end-.034),end,{opacity:0},{opacity:1})+
        enter("messageCopy"+i,copy,start,6,Math.min(.11,end-start))+
        move("packet"+i,glow(0,0,20)+circle(0,0,5,color),start,end,
          {x:startX,y:dy},{x:endX,y:dy},0,0,"linear");
      s.tween("packet"+i,start,start+(end-start)*.17,{opacity:0},{opacity:1});
      s.tween("packet"+i,end,end+.06,{opacity:1},{opacity:0});
    } else body+=line(d,color,hot?4:2.5,hot?1:.66)+arrow+copy;
    body+=circle(startX,dy,hot?5:3,color);
    if (hot) {
      const t=clamp(schedule.get(i)?.[1] ?? s.cue(i),.28,.94);
      body+=move("received",ring(endX,dy,16,color,2.5),t,Math.min(.99,t+.125),
        {scale:.55,opacity:1},{scale:1.55,opacity:0},endX,dy);
    }
  });
  return finish(body,{exchange:{signature,focus,directions:items.map(row=>row.direction),endpoints}});
}
