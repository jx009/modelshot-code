import {at,box,circle,glow,gradient,line,mono,path,ring,round,seq,serif,stroke,text} from "./stage.js";

export function evidence(s) {
  const {id,w,h,tall,k,a,p,items,focus,caption,draw,enter,finish}=s;
  const n=items.length,x=tall?w*.12:w*.48,y0=h*.28,step=h*.53/n;
  const title=id==="chronicle"?serif:undefined;
  let body=box(0,0,w,h,"url(#grid)",0,'opacity=".45"')+
    line(`M40 25H${w-40}M40 ${h*.86}H${w-40}`,k,2,.65);
  if (!tall) {
    const center=w*.238,y=h*.51;
    body+=ring(center,y,140,k,1,.28)+ring(center,y,115,k,1,.56)+
      seq(48,i=>at(center,y,line("M0 -141v"+(i%4?6:14),k,1.6,.61),1,i*7.5))+
      draw("arc",`M${center} ${y-112}a112 112 0 1 1 -1 0`,a,9,.08,.8)+
      text(center,y-6,items[focus].label,50,k,210,"middle",800,serif)+
      text(center,y+40,items[focus].note,23,k,207,"middle",500)+
      line(`M${x-50} 112V${h*.8}`,k,1,.45);
  }
  body+=caption(41,tall?127:96,w-94,k,tall?51:43,title);
  items.forEach((row,i)=>{
    const y=y0+step*(i+.5),hot=i===focus;
    body+=enter("entry"+i,
      circle(x,y-7,hot?10:6,hot?a:k)+
      text(x+24,y,row.label,Math.min(34,step*.5),hot?a:k,w*.18,"start",780,title)+
      text(x+w*.23,y,row.note,Math.min(23,step*.48),k,w*.235,"start",450)+
      line(`M${x} ${y+step*.37}H${w-40}`,k,1,.35),s.cue(i));
    if (hot) body+=draw("evidenceLine",`M${x} ${y+step*.37}H${w-40}`,a,2.2,Math.max(.35,s.cue(i)),.98);
  });
  return finish(body);
}
const valueOf=n=>String(Number(n.toPrecision(6)));
function dial(s) {
  const {w,h,tall,k,p,a,items,focus,unit,range,caption,draw,enter,finish,move}=s;
  const {value,label,note}=items[focus];
  if (!Number.isFinite(value)) return evidence(s);
  const valueText=valueOf(value)+unit;
  const title=caption(43,tall?133:87,w-100,k,tall?50:48);
  if (!range || value<range[0] || value>range[1]) {
    const x=w*.5,y=h*.55,bw=w*.73,bh=Math.min(h*.38,232);
    const panel=box(-bw/2,-bh/2,bw,bh,p,16,stroke(k,1))+box(-bw/2,-bh/2,6,bh,a,3)+
      text(0,-bh*.25,label,26,k,bw*.85,"middle")+text(0,bh*.13,valueText,72,a,bw*.85,"middle",850,mono)+
      text(0,bh*.36,note,20,k,bw*.85,"middle",500)+
      draw("underlineReading",`M${-bw*.16} ${bh*.2}H${bw*.16}`,a,2.3,Math.max(.4,s.cue(focus)+.07),.97);
    return finish(box(0,0,w,h,"url(#grid)",0,'opacity=".57"')+title+
      at(x,y,enter("reading",panel,s.cue(focus),22,.23)));
  }
  const [min,max]=range;
  const x=w*.5,y=h*.613,r=Math.min(w*.37,h*.31),ratio=(value-min)/(max-min);
  const signature=JSON.stringify([range,unit,label]);
  const initial=s.prior?.dial?.signature===signature?s.prior.dial.ratio:0;
  const angle=f=>-114+f*228;
  const point=f=>{
    const rad=angle(f)*Math.PI/180;
    return `${round(r*Math.sin(rad))} ${round(-r*Math.cos(rad))}`;
  };
  const t=s.cue(focus),span=Math.min(.4,.94-t);
  return finish(title+at(x,y,
    draw("bezel",`M${point(0)}A${r} ${r} 0 1 1 ${point(1)}`,k,2,.035,.45)+
    seq(61,i=>at(0,0,line(`M0 -${r}v${i%10?11:23}`,i/60<=ratio?a:k,i%10?2.5:5,.8),1,angle(i/60)))+
    move("needle",path(`M0 -${r*.79}L-9 0H9Z`,a),t,t+span,{rotate:angle(initial)},{rotate:angle(ratio)})+
    circle(0,0,15,k)+circle(0,0,8,p)+
    text(0,62,valueText,51,a,w*.42,"middle",800,mono)+text(0,91,label,21,k,w*.43,"middle")+
    text(-r,r*.47,valueOf(min),20,k,w*.19,"middle",550,mono)+
    text(r,r*.47,valueOf(max),20,k,w*.19,"middle",550,mono)),{dial:{signature,ratio}});
}

export function graphScene(s) {
  const {id,w,h,k,p,a,items,unit,tall,focus,draw,enter,caption,finish}=s;
  if (id==="dial") return dial(s);
  const rows=items.map(v=>v.value),count=rows.length;
  if (!rows.every(Number.isFinite) || count<2 || !rows.some(v=>v!==0)) return evidence(s);
  const min=Math.min(0,...rows),max=Math.max(0,...rows),range=max-min;
  const colors=[a,"#38a9be","#f2a150","#8b81de","#6ec599","#cc576c"];
  const val=i=>valueOf(rows[i])+unit;
  const left=tall?115:165,right=w-(tall?108:142),top=h*.28,bottom=h*.79;
  const X=v=>round(left+(right-left)*(v-min)/range),Y=v=>round(bottom-(bottom-top)*(v-min)/range);
  let body=caption(43,tall?133:87,w-100,k,tall?50:48,id==="editorial"?serif:undefined);
  if (id==="slope" || id==="contour") {
    const px=i=>round(124+(w-207)*i/(count-1));
    body+=`<defs>${gradient("under",[[a,.44],[a,.02]],false,90)}</defs>`;
    for (let i=0;i<=4;i++) {
      const v=min+i*range/4,y=Y(v);
      body+=line(`M73 ${y}H${w-57}`,k,i?1:2,.22)+text(57,y+6,valueOf(v),16,k,49,"end",500,mono);
    }
    if (min<0) body+=line(`M73 ${Y(0)}H${w-57}`,k,2,.55);
    items.forEach((item,i)=>{
      const x=px(i),y=Y(rows[i]),hot=focus===i;
      const t=i*.67/(count-1),duration=.67/(count-1);
      if (i) {
        const d=`M${px(i-1)} ${Y(rows[i-1])}L${x} ${y}`;
        body+=enter("area"+i,path(`${d}V${bottom}H${px(i-1)}Z`,"url(#under)"),t,5,.16)+
          draw("link"+i,d,a,5,t-duration+.06,t+.06);
      }
      body+=enter("pin"+i,(hot?line(`M${x} ${y}V${bottom}`,a,2,.7,'stroke-dasharray="5 7"')+glow(x,y,44):"")+
        circle(x,y,hot?10:7,p,stroke(a,4))+
        text(x,y-23,val(i),hot?30:23,hot?a:k,Math.min(112,(w-210)/count),"middle")+
        text(x,bottom+29,item.label,22,k,(w-150)/count,"middle"),t+.05,6);
    });
  } else if (id==="matrix" && min>=0 && rows.every(Number.isInteger) && rows.reduce((x,y)=>x+y,0)<=150) {
    const total=rows.reduce((x,y)=>x+y,0);
    const col=Math.ceil(Math.sqrt(total*(tall?1.22:1.83)));
    const step=Math.min(w*(tall?.8:.53)/col,h*(tall?.32:.5)/Math.ceil(total/col));
    const ox=tall?w*.5:w*.34,oy=tall?h*.37:h*.52;
    let offset=0;
    items.forEach((row,i)=>{
      const dots=seq(row.value,j=>circle(ox+((j+offset)%col-(col-1)/2)*step,
        oy+(Math.floor((j+offset)/col)-(Math.ceil(total/col)-1)/2)*step,step*.344,colors[i]));
      offset+=row.value;
      const x=tall?95:w*.67,y=(tall?h*.56:top)+i*h*(tall?.26:.55)/count;
      body+=enter("dots"+i,dots+circle(x,y-8,8,colors[i])+text(x+22,y,row.label,25,k,132)+
        text(w-48,y,val(i),30,colors[i],120,"end",800,mono),s.cue(i));
    });
  } else if (id==="stream" && min>=0) {
    const total=rows.reduce((x,y)=>x+y,0);
    const size=h*.36,fromX=w*.14,endX=w*.66,midX=w*.4;
    let off=0;
    items.forEach((row,i)=>{
      const span=round(size*rows[i]/total),gap=(bottom-top-size)/Math.max(1,count-1);
      const y=h*.35+off,ty=top+off+i*gap;
      body+=enter("band"+i,path(`M${fromX} ${y}C${midX} ${y} ${midX} ${ty} ${endX} ${ty}v${span}C${midX} ${ty+span} ${midX} ${y+span} ${fromX} ${y+span}Z`,colors[i],'opacity=".73"')+
        box(endX,ty,9,span,colors[i])+text(endX+20,ty+span/2+6,row.label,23,k,w*.15)+
        text(w-30,ty+span/2+6,val(i),24,colors[i],w*.11,"end"),s.cue(i));
      off+=span;
    });
  } else {
    const step=(bottom-top)/count;
    body+=line(`M42 ${tall?165:111}H${w-40}`,k,2,.66);
    for (let j=0;j<=4;j++) {
      const v=min+j*range/4,x=X(v);
      body+=line(`M${x} ${top}V${bottom+10}`,k,1,.19)+
        text(x,top-10,valueOf(v),17,k,(right-left)*.22,"middle",500,mono);
    }
    body+=line(`M${X(0)} ${top}V${bottom+8}`,k,2,.68);
    items.forEach((row,i)=>{
      const y=top+(i+.5)*step,x=X(rows[i]),z=X(0),hot=i===focus,t=s.cue(i);
      if (hot) body+=box(21,y-step*.46,w-42,step*.92,a,3,'opacity=".085"');
      body+=text(left-18,y+8,row.label,Math.min(25,step*.55),k,left-38,"end",hot?900:500)+
        draw("bar"+i,`M${z} ${y}H${x}`,hot?a:k,Math.min(35,step*.55),t,t+.16,
          `stroke-linecap="butt" stroke-opacity="${hot?1:.34}"`)+
        enter("sum"+i,text(x+10,y+8,val(i),hot?29:21,hot?a:k,Math.min(111,w-x-20)),t+.075,6,.11);
    });
  }
  return finish(body);
}
