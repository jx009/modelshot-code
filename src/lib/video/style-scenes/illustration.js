import {styleArtwork} from "../style-art.js";
import {spatialScene} from "./spatial.js";
import {at,box,brush,circle,fade,glow,gradient,headline,line,mono,paperGrain,path,ring,round,seq,serif,stars,stroke,text} from "./stage.js";

// For an ordinary derivation keep every prior step visible. A diagram is a
// deliberate direction from the author, never inferred from words in a script.
function proof(s) {
  const {id,w,h,k,p,a,items,focus,mode,tall,draw,enter,finish,caption,move}=s;
  const chalk=id==="chalk",blue=id==="ocean",rules=id==="ruler";
  const triangle=mode==="triangle";
  const board=chalk || id==="ink";
  const pen=board?brush:blue?mono:serif;
  const n=items.length;
  const diagram=triangle || ((rules || blue) && mode==="compass");
  let body=box(0,0,w,h,"url(#grid)",0,`opacity="${chalk?.36:.91}"`)+caption(49,tall?123:81,w*.85,k,47,pen);
  if (chalk) {
    body+=box(0,0,w,h,"url(#shade)",0,'opacity=".41"')+fade(stars(w,h,"#fff",249),.22)+
      line(`M0 ${h-23}H${w}`,"#a77846",28)+line(`M0 ${h-37}H${w}`,"#c8ae7a",5)+
      box(w*.68,h-51,57,11,k,4)+box(w*.77,h-52,48,12,a,4);
  }
  if (board) body+=draw("titleLine",`M48 ${tall?146:96}q${w*.16} -10 ${w*.39} 0`,a,4,.02,.24);
  if (diagram) {
    const x=tall?w*.5:w*.264,y=tall?h*.366:h*.512;
    const drawing=triangle?
      path("M-156 112V-122L156 112Z",a,'opacity=".1"')+
      draw("edges","M-156 112V-122L156 112Z",k,5,.035,.48)+
      draw("rightAngle","M-156 87H-130V112",a,4,.36,.51)+
      enter("vertices",text(-183,21,"a",39,a,42,"middle",600,serif)+text(4,151,"b",39,a,42,"middle",600,serif)+
        text(16,-29,"c",39,a,42,"middle",600,serif),.23):
      line("M-205 0H205",k,2)+circle(-85,0,6,k)+circle(85,0,6,k)+
      draw("arc1","M-85 -138A138 138 0 1 1 -86 -138",k,2,.05,.55)+
      draw("arc2","M85 -138A138 138 0 1 0 86 -138",k,2,.17,.66)+
      draw("bisect","M0 -160V160",a,3,.62,.86)+circle(0,-108.7,6,a)+circle(0,108.7,6,a)+
      at(-85,0,move("arm",line("M0 0V-138",a,4)+circle(0,-138,7,a),.05,.55,{rotate:0},{rotate:360},0,0,"linear"));
    body+=at(x,y,drawing,tall?1.02:Math.min(w/940,.92));
  }
  const center=diagram && !tall?w*.749:w*.5;
  const top=h*(diagram && tall?.558:.237),step=(h*.79-top)/n;
  const span=w*(diagram && !tall?.41:.78);
  items.forEach(({label,note},i)=>{
    const y=top+(i+.57)*step,hot=i===focus,accent=hot?a:k;
    const size=Math.min(step*.57,diagram?43:55);
    const row=(note?text(-span*.45,0,label,size,accent,span*.42,"start",650,pen)+
      text(span*.45,0,note,size*.81,k,span*.43,"end",550,pen):text(0,0,label,size,accent,span*.89,"middle",650,pen))+
      line(`M${-span*.46} ${step*.27}h${span*.92}`,k,1,.18);
    body+=at(center,y,s.carry(i)?row:enter("term"+i,row,s.cue(i),12));
    if (hot) body+=at(center,y-size*.3,draw("proof",`M${-span*.496} -6C${-span*.55} ${step*-.45} ${span*.49} ${step*-.59} ${span*.48} -4S${-span*.5} ${step*.59} ${-span*.49} 2L${-span*.45} -9`,a,3.8,.5,.91));
  });
  return finish(body);
}
function cards(s) {
  const {id,w,h,p,k,a,items,focus,caption,enter,move,finish,tall}=s;
  const syllable=id==="syllable",n=items.length,step=w*.87/n;
  let body=box(0,0,w,h,"url(#dots)",0,'opacity=".65"')+caption(43,tall?136:84,w-85,k,48,serif);
  for (let i=0;i<(syllable?n:1);i++) {
    const row=items[syllable?i:focus],bw=syllable?step-8:w*.65,bh=syllable?h*.29:h*.43;
    const x=syllable?w*.065+(i+.5)*step:w/2,y=h*.51;
    const hot=i===focus || !syllable;
    const card=box(-bw/2+5,-bh/2+10,bw,bh,k,16,'opacity=".22"')+
      box(-bw/2,-bh/2,bw,bh,hot?a:"#fffdf6",16,stroke(k,2))+
      text(0,0,row.label,64,hot?p:k,bw*.85,"middle",850,serif)+
      enter("back"+i,text(0,bh*.29,row.note,29,hot?p:k,bw*.87,"middle",500),.47);
    if (!syllable) body+=at(x,y,box(-bw/2,-bh/2,bw,bh,"#fffef3",18,stroke(k,2)),1,-8);
    body+=at(x,y,move("face"+i,card,.045+i*.061,.53+i*.049,{y:95,rotate:-9,opacity:.01},{y:0,rotate:syllable?0:3,opacity:1}));
  }
  return finish(body);
}

function gearScene(s) {
  const {k,a,w,h,items,finish,caption,move,tall}=s;
  const wheel=(radius,n,fill)=>ring(0,0,radius-15,fill,31)+ring(0,0,radius-31,k,2,.72)+
    seq(n,i=>at(0,0,box(-10,-radius-13,20,23,fill,4),1,i*360/n))+
    seq(6,i=>at(0,0,line("M0 0V-"+(radius-26),fill,17),1,i*60))+
    circle(0,0,29,fill)+ring(0,0,16,k,3)+circle(0,0,10,s.p);
  const gear=(id,r,n,color,from,to)=>move(id,wheel(r,n,color),.04,.91,{rotate:from},{rotate:to},0,0,"linear");
  const pair=at(-104,0,gear("large",128,24,a,0,150))+at(104,0,gear("small",80,15,k,0,-240));
  return finish(box(0,0,w,h,"url(#grid)")+caption(41,tall?125:77,w-90)+
    at(w*.5,h*.48,pair,tall?1:1.09,-14)+
    items.slice(0,2).map((row,i)=>text(w*(i?.73:.28),h*.809,row.label,30,i?k:a,w*.39,"middle")).join(""));
}
export function lessonScene(s) {
  if (["chalk","ruler","formula","ink","ocean"].includes(s.id)) return proof(s);
  if (["cards","syllable"].includes(s.id)) return cards(s);
  if (s.id==="gears") return gearScene(s);
  return plate(s);
}

function plate(s) {
  const {id,w,h,k,a,p,items,tall,focus,caption,enter,move,finish}=s;
  const art=styleArtwork(id,{paper:p,ink:k,accent:a});
  const offset=tall?w*.5:w*.67,y=tall?h*.404:h*.505,scale=tall?3.42:3.92;
  const ink=id==="print" || id==="tactile",pulse=id==="stamp";
  const base=`<g fill="none">${art.base}</g>`;
  const active=move("detail",`<g fill="none">${art.actor}</g>`,.05,.74,
    pulse?{scale:2,opacity:0}:ink?{x:-19,rotate:-7}:{scale:.79,y:12},{scale:1,x:0,y:0,rotate:0,opacity:1},80,45);
  let body=box(0,0,w,h,"url(#wash)")+(ink?paperGrain(w,h):"")+
    at(offset,y,at(-80,-45,base+active),scale)+caption(39,tall?114:131,tall?w*.86:w*.35,k,tall?49:54,ink?serif:undefined);
  const shown=items.length<=3?items:[items[focus]];
  shown.forEach((row,i)=>{
    const x=tall?w*.5:43,ty=tall?h*.637:h*.374,anchor=tall?"middle":"start",step=(h*.815-ty)/shown.length;
    const span=w*(tall?.88:.31),color=row===items[focus]?a:k;
    body+=enter("info"+i,text(x,ty+step*i,row.label,Math.min(34,step*.57),color,span,anchor,800)+
      text(x,ty+step*i+step*.43,row.note,Math.min(24,step*.35),k,span,anchor,450),s.cue(i,shown.length));
  });
  return finish(body);
}

function prism(s) {
  const {w,h,k,a,p,items,finish,draw,caption,tall,enter}=s;
  const x=w*.45,y=h*.516;
  const plate=path("M-124 104L-7 -125L119 104Z","url(#glass)",stroke(k,2.4))+
    path("M-7 -125L33 -146L159 83L119 104Z",k,'opacity=".26"')+
    line("M-124 104L-84 83H159M-84 83L33 -146",k,1,.7);
  let body=`<defs>${gradient("glass",[[a,.42],[p,.18],[k,.64],[p,.12]],false,30)}</defs>`+stars(w,h,k,144)+
    glow(x,y,267)+caption(39,tall?124:80,w-90,k,44)+at(x,y,plate)+
    draw("ray",`M0 ${y+61}L${x-69} ${y-4}L${x+62} ${y}`,k,6,.01,.38);
  const colors=["#ff776a","#ffc65d","#f6e998","#66edc3","#71daff","#b794ff"];
  colors.forEach((c,i)=>{
    const end=y+(i-2.5)*h*.099;
    body+=draw("ray"+i,`M${x+62} ${y}L${w*.95} ${end}`,c,4,.38+i*.04,.72+i*.04);
    const row=items[i];
    if (row) body+=enter("label"+i,text(w*.946,end-13,row.label,23,c,w*.22,"end"),.48+i*.06,6);
  });
  return finish(body);
}

function wave(s) {
  const {id,w,h,a,k,items,focus,caption,move,finish}=s;
  const center=h*.518;
  let body=box(0,0,w,h,"url(#grid)")+caption(46,s.tall?130:79,w-92)+
    line(`M37 ${center}H${w-38}`,a,1,.76);
  if (id==="soundwave") {
    for (let i=0;i<40;i++) {
      const x=w*(.08+i*.84/39);
      const height=h*(.05+Math.abs(Math.sin(i*.21)*Math.sin(i*.724))*.43);
      const t=.05+i*.009;
      body+=move("freq"+i,box(x-4,center-height*.5,8,height,i%4?a:k,4),t,t+.29,{scale:.28},{scale:1},x,center);
      s.tween("freq"+i,t+.29,t+.54,{scale:1},{scale:.65});
    }
  } else {
    const d=seq(122,i=>`${i?"L":"M"}${round(40+i*(w-80)/121)} ${round(center+h*.184*Math.sin(i*.32)*(.23+.77*Math.sin(i*.078)**2))}`);
    body+=line(d,a,16,.16)+s.draw("pulse",d,a,5,.03,.82)+
      move("cursor",line(`M0 ${center-h*.22}v${h*.44}`,k,2),.03,.82,{x:40},{x:w-40},0,0,"linear");
  }
  return finish(body+text(w/2,h*.804,items[focus].label,36,k,w*.77,"middle",800));
}
function flight(s) {
  const {w,h,k,p,a,items,focus,move,caption,finish}=s;
  const x=w/2,y=h/2,bw=w*.67,bh=h*.44;
  let body=stars(w,h,k)+box(0,0,w,h,"url(#wash)")+
    seq(15,i=>line(`M${x} ${y}L${i*w/14} ${h}M${x} ${y}L${i*w/14} 0`,k,1,.22));
  for (let i=0;i<6;i++) {
    const z=.15+i*.224;
    body+=at(x,y,move("gate"+i,box(-bw/2,-bh/2,bw,bh,"none",22,stroke(i%2?k:a,3))+
      line(`M${-bw/2} -48v96M${bw/2} -48v96`,a,9),0,1,{scale:z,opacity:z*.6},{scale:z*1.76,opacity:.72}));
  }
  return finish(body+caption(41,s.tall?130:80,w-84)+at(x,y,box(-w*.195,-50,w*.39,100,p,8)+
    text(0,11,items[focus].label,39,a,w*.36,"middle",850)));
}
export function motionScene(s) {
  const {id,w,h,k,a,p,items,focus,finish,enter,move}=s;
  if ((id==="tunnel" && s.mode==="city") || (id==="signal" && s.mode==="field")) return spatialScene(s);
  if (id==="prism") return prism(s);
  if (id==="tunnel") return flight(s);
  if (["signal","soundwave"].includes(id)) return wave(s);
  if (id==="kinetic" || id==="ribbon") {
    let body=box(0,0,w,h,"url(#wash)")+
      headline(w*.08,h*.19,s.heading,38,k,w*.83,"start",800,mono);
    const row=items[focus];
    const d=`M-44 ${h*.674}C${w*.33} ${h*.985} ${w*.63} ${h*.01} ${w+60} ${h*.42}`;
    body+=s.draw("swoosh",d,a,74,.06,.71)+s.draw("accent",d,k,2,.08,.71)+
      move("word",text(w*.5,h*.6,row.label,Math.min(154,h*.245),k,w*.83,"middle",950,undefined,`paint-order="stroke" stroke="${p}" stroke-width="6"`),.02,.62,
        {scale:.46,rotate:-12},{scale:1,rotate:-3},w*.5,h*.51)+
      enter("sub",text(w*.89,h*.787,row.note,33,k,w*.73,"end",800),.55);
    return finish(body);
  }
  return plate(s);
}
