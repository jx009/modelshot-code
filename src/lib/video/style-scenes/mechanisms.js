import {at,box,circle,glow,gradient,line,mono,oval,path,ring,round,seq,stars,stroke,text} from "./stage.js";
import {exchangeScene} from "./exchange.js";
const marks=[
  "M-19 -8L0 -18 19 -8 0 2ZM-19 0L0 10 19 0M-19 8L0 18 19 8",
  "M-17 -13H17V12H-17ZM0 13V18M-8 18H8M-8 -4L-3 0 -8 4M2 5H10",
  "M-16 -12Q0 -25 16 -12V12Q0 24 -16 12ZM-16 -12Q0 2 16 -12M-16 0Q0 13 16 0",
  "M-18 -14H4V-5H18V16H-18ZM-9 4H9M-9 10H5",
  "M-19 0Q0 -26 19 0Q0 26 -19 0ZM0 -5A5 5 0 1 1 -.1 -5",
  "M-18 -4V-16H-6M6 -16H18V-4M18 4V16H6M-6 16H-18V4M-7 -1L-1 6 9 -7"
];
function nodes(s) {
  const {w,h,p,k,a,items,focus,finish,enter,draw,move,caption,tall}=s;
  const cx=w/2,cy=h*.525;
  let body=box(0,0,w,h,"url(#wash)")+stars(w,h,k)+box(0,0,w,h,"url(#dots)",0,'opacity=".23"')+caption(39,tall?114:75,w-90,k,39);
  const r=tall?94:100;
  const branches=items.slice(1);
  let wires="",cards="";
  branches.forEach((row,i)=>{
    const right=i%2===1,side=right?1:-1;
    const m=Math.ceil((branches.length-(right?1:0))/2),f=Math.floor(i/2)-(m-1)/2;
    const x=tall?cx+f*Math.min(233,(w-226)/Math.max(m-1,1)):cx+side*w*.335,y=tall?cy+side*h*.239:cy+f*129;
    const tx=tall?x:x-side*106,ty=tall?y-side*41:y;
    const dx=tall?tx:cx+(tx-cx)*.5,dy=tall?cy+(ty-cy)*.5:ty;
    const d=tall?`M${cx} ${cy}C${cx} ${dy} ${tx} ${dy} ${tx} ${ty}`:
      `M${cx} ${cy}C${dx} ${cy} ${dx} ${ty} ${tx} ${ty}`;
    const t=.04+(i*.55)/Math.max(1,branches.length-1);
    const color=i+1===focus?"#ffc867":a;
    wires+=line(d,k,1.5,.32)+draw("wire"+i,d,color,3,t,t+.22);
    const loc=u=>{
      const c=u*u*(3-2*u),b=u*(1.5-1.5*u+u*u);
      return {x:round(cx+(tx-cx)*(tall?c:b)),y:round(cy+(ty-cy)*(tall?b:c))};
    };
    for (let j=0;j<6;j++) s.tween("signal"+i,t+j*.22/6,t+(j+1)*.22/6,loc(j/6),loc((j+1)/6),"linear");
    wires+=s.layer("signal"+i,glow(0,0,22)+circle(0,0,5,color)+circle(0,0,2,"#fff"));
    const card=box(-106,-41,212,82,p,15,stroke(color,1.8))+
      box(-95,-28,56,56,color,11,'opacity=".12"')+at(-67,0,line(marks[(i+1)%6],color,3),.9)+
      text(-25,row.note?-3:9,row.label,25,k,120)+
      text(-25,22,row.note,17,k,120,"start",450,undefined,'opacity=".78"');
    const scaled=at(x,y,card,tall && m>2?.8:1);
    cards+=s.carry(i+1)?scaled:enter("module"+i,scaled,t+.09,12,.17);
  });
  const center=move("halo",ring(cx,cy,r+14,a,2,.6)+ring(cx,cy,r+30,a,1,.6),.07,.98,
    {scale:.84,opacity:1},{scale:1.3,opacity:0},cx,cy);
  return finish(body+wires+cards+center+glow(cx,cy,174)+circle(cx,cy,r,p,stroke(a,3))+
    ring(cx,cy,r-9,a,1,.44)+at(cx,cy-36,line(marks[0],a,3),1.28)+
    text(cx,cy+18,items[0].label,33,k,r*1.63,"middle",800)+
    text(cx,cy+49,items[0].note,19,a,r*1.55,"middle",500));
}

function workstation(s) {
  const {id,w,h,k,p,a,items,focus,tall,finish,move,enter,caption}=s;
  const terminal=id==="console",demo=id==="demo";
  const x=w*.091,y=h*.209,ww=w-2*x,hh=h*.587,n=items.length;
  let body=box(0,0,w,h,"url(#wash)")+caption(42,tall?130:78,w-94,k,42)+
    box(x+14,y+20,ww,hh,"#0c0c14",21,'opacity=".27"')+box(x,y,ww,hh,p,20,stroke(k,2))+
    box(x+2,y+2,ww-4,44,k,18,'opacity=".1"')+
    ["#f96c66","#ffbf4e","#62d991"].map((c,i)=>circle(x+31+i*22,y+21,6.5,c)).join("")+
    line(`M${x} ${y+43}h${ww}`,k,1,.45);
  const step=(hh-72)/n;
  if (terminal) {
    items.forEach(({label,note},i)=>{
      const yy=y+61+(i+.5)*step;
      body+=enter("out"+i,text(x+26,yy,"›",32,a,25,"start",600,mono)+
        text(x+52,yy,label,Math.min(26,step*.6),k,ww*.45,"start",500,mono)+
        text(x+ww-32,yy,note,22,a,ww*.36,"end",500,mono),s.cue(i));
    });
    body+=move("caret",box(x+ww-25,y+57,10,19,a),.035,.785,{y:0},{y:step*(n-.5)-14},0,0,"linear");
  } else {
    const menu=ww*.39;
    body+=box(x+2,y+44,menu,hh-48,k,10,'opacity=".06"');
    items.forEach(({label},i)=>{
      const yy=y+58+step*(i+.5);
      body+=(i===focus?enter("selection",box(x+12,yy-step*.39,menu-21,step*.78,a,8),.47,0):"")+
        at(x+37,yy,line(marks[i%6],i===focus?p:k,3),.68)+
        text(x+65,yy+8,label,Math.min(24,step*.61),i===focus?p:k,menu-87);
    });
    const xx=x+ww*.69,yy=y+hh*.52;
    const answer=box(-50,-72,100,96,a,21)+at(0,-25,line(marks[focus%6],p,3),1.58)+
      text(0,72,items[focus].note || items[focus].label,31,k,ww*.49,"middle",800);
    body+=enter("result",at(xx,yy,answer),.5,30,.29);
    const px=x+menu-34,py=y+61+step*(focus+.5);
    body+=move("click",ring(px,py,24,a,4),.44,.68,{scale:.33,opacity:1},{scale:2,opacity:0},px,py)+
      move("cursor",path("M0 0L14 59L26 40L43 69L54 62L37 33L59 32Z",demo?p:k,stroke(demo?k:p,4)),.07,.44,
        {x:xx,y:yy+64},{x:px,y:py});
    s.tween("cursor",.44,.52,{scale:1},{scale:.78});
    s.tween("cursor",.52,.64,{scale:.78},{scale:1});
    s.tween("cursor",.65,.91,{x:px,y:py},{x:xx+42,y:yy+16});
  }
  return finish(body);
}

function slab(color,edge,h=34,kind="solid") {
  const diamond="M0 -78L145 0L0 78L-145 0Z";
  const wire=kind==="wire";
  return path(`M-145 0L0 78L145 0V${h}L0 ${78+h}L-145 ${h}Z`,color,stroke(edge,2))+
    path(`M0 78L145 0V${h}L0 ${78+h}Z`,edge,'opacity=".4"')+
    path(diamond,color,stroke(edge,2))+path(diamond,"white",'opacity=".24"')+
    (wire?seq(9,i=>line(`M${-145+16*i} ${i*8.6}l145 -78`,edge,1,.45)):
      seq(4,i=>circle(-118+i*18,26+i*9.6,3,edge)));
}

export function exploded(s) {
  const {id,w,h,p,k,a,tall,items,focus,finish,caption,draw,move}=s;
  const x=w*.5,y=tall?h*.51:h*.5;
  const n=items.length,step=Math.min(tall?106:97,(h*.56)/Math.max(1,n-1));
  const scale=Math.min(1.18,w/790,(step+15)/84);
  const dark=id==="teardown" || id==="studio";
  const ink=dark?p:k;
  let body=box(0,0,w,h,id==="block"?"url(#grid)":"url(#wash)")+
    oval(x,y+step*(n-1)*.5+66,210*scale,47*scale,"#101027",.16)+
    line(`M${x} ${y-h*.34}v${h*.67}`,k,1,.46,'stroke-dasharray="4 7"')+
    caption(40,tall?127:77,w-92,k,tall?44:40);
  for (let i=n-1;i>=0;i--) {
    const hot=i===focus,dir=i%2?1:-1;
    const yy=y+(i-(n-1)/2)*step;
    const part=slab(hot?a:dark?k:p,ink,hot?44:21,i===0 || i===n-1?"wire":"solid");
    const offset=(i-(n-1)/2)*(step-37*scale);
    const start=s.mode==="assemble"?0:-offset,end=s.mode==="assemble"?-offset:0;
    body+=at(x,yy,move("layer"+i,at(0,0,part,scale),.08+i*.035,.67+i*.035,{y:start},{y:end}));
    const nodeX=x+dir*163*scale,edgeX=dir<0?43:w-43;
    const ty=yy+end-25,anchor=dir<0?"start":"end";
    const span=Math.abs(nodeX-edgeX)-10;
    body+=draw("lead"+i,`M${x+dir*96*scale} ${yy+end}L${nodeX} ${ty}H${edgeX}`,k,1.5,.45+i*.035,.65+i*.034)+
      s.enter("label"+i,circle(nodeX,ty,5,hot?a:k)+
        text(edgeX,ty-12,items[i].label,28,hot && dark?a:k,span,anchor,800)+
        text(edgeX,ty+27,items[i].note,18,k,span,anchor,400),.48+i*.052,8);
  }
  return finish(body);
}

function orbital(s) {
  const {w,h,k,a,p,tall,items,finish,caption,focus,draw,move}=s;
  const cx=w*.5,cy=h*.51,r=Math.min(w*.174,h*.275);
  const planet=`<defs>${gradient("planet",[[a],["#3169a2"],[p],[p]],false,29)}</defs>`+
    circle(cx,cy,r+8,a,'opacity=".11"')+circle(cx,cy,r,"url(#planet)",stroke(a,1))+
    seq(6,i=>oval(cx,cy,r*(.88-i*.14),r,"none").replace('fill="none"',`fill="none" stroke="${a}" stroke-width="1" stroke-opacity=".2"`));
  const axis=`M${-r*2.35} 0a${r*2.35} ${r*.61} 0 1 1 ${r*4.7} 0a${r*2.35} ${r*.61} 0 1 1 -${r*4.7} 0`;
  const satellite=box(-19,-17,38,34,"#ffdf9d",4)+box(-76,-12,52,25,"#4288eb",1,stroke(k,2))+box(24,-12,52,25,"#4288eb",1,stroke(k,2))+
    line("M-30 0H30M0 -14V-36M-9 -36H9",k,3);
  const rx=Math.min(w*.34,r*1.96);
  for (let i=0;i<12;i++) {
    const pt=j=>({x:round(-rx*Math.cos(Math.PI*j/12)),y:round(r*.61*Math.sin(Math.PI*j/12)),rotate:-17+j*2});
    s.tween("sat",i*.075,.075*(i+1),pt(i),pt(i+1),"linear");
  }
  return finish(stars(w,h,k,160)+circle(cx,cy,r*2,"url(#wash)")+
    at(cx,cy,line(axis,k,2,.54),1,-18)+planet+
    at(cx,cy,draw("orbit",`M${-rx} 0a${rx} ${r*.61} 0 0 0 ${rx*2} 0`,a,3,0,.9)+s.layer("sat",satellite),1,-18)+
    caption(44,tall?130:79,w-113,k,41)+
    move("target",text(w*.84,h*.689,items[focus].label,31,a,w*.25,"middle")+
      text(w*.84,h*.751,items[focus].note,19,k,w*.25,"middle")+
      line(`M${w*.75} ${h*.706}h${w*.19}`,a,2),.46,.86,{opacity:0,y:16},{opacity:1,y:0}));
}
export function techScene(s) {
  if (s.id==="nodes") return s.mode==="exchange"?exchangeScene(s):nodes(s);
  if (s.id==="orbit") return orbital(s);
  if (["cursor","console","demo"].includes(s.id)) return workstation(s);
  return exploded(s);
}
