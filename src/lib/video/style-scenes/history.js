import {at,box,brush,circle,fade,gradient,headline,line,oval,paperGrain,path,pin,ring,round,seq,serif,stroke,text} from "./stage.js";

function hall(ink,roof,lights) {
  const eaves="M-145 -50Q-120 -36 -76 -67L-50 -87H50L76 -67Q118 -36 145 -50Q113 -26 72 -29H-72Q-113 -26 -145 -50Z";
  return box(-130,-2,260,12,ink)+box(-109,-34,218,32,ink)+
    seq(9,i=>box(i*24-100,-27,9,20,lights,0,'opacity=".61"'))+
    path(eaves,ink,stroke(roof,2))+
    seq(19,i=>line(`M${(i-9)*5} -85L${(i-9)*11} -38`,roof,1,.41))+
    line("M-60 -90Q-52 -84 -39 -87H39Q52 -84 60 -90",roof,4)+
    line("M-130 -3H130M-109 -31H109",roof,2)+box(-90,11,180,5,ink);
}
function mountains(w,h,ink,i) {
  const base=round(h*(.39+i*.145));
  let d=`M-140 ${base}`;
  for (let j=0;j<108;j++) {
    const x=j*12-130;
    const y=base+round((Math.sin(j*.164+i*3)+Math.cos(j*.3+i*5)*.49+Math.sin(j*.82)*.18+Math.cos(j*3.5)*.12)*h*.104);
    d+=`L${x} ${y}`;
  }
  return path(d+`V${h+40}H-140Z`,ink);
}

function landscape(s) {
  const {id,w,h,k,a,p,items,focus,move,finish,tall,enter}=s;
  const cut=id==="paper",dark=id==="dynasty";
  const ink=dark?"#0e1215":k;
  const sunX=w*.74,sunY=h*(tall && dark?.205:.285);
  const seal=at(w*.1,h*.18,box(-20,-32,40,64,a,4)+
    box(-16,-28,32,56,"none",2,stroke(p,1))+path("M-10 -23H9V-14H-6V-5H8V13H-4V22M-10 -5V8M8 22V19", "none",stroke(p,3)));
  const inherited=dark && s.prior?.view;
  const end=inherited?-1:1;
  let body=box(0,0,w,h,"url(#wash)")+
    move("sun",circle(sunX,sunY,cut?117:88,dark?"#ffe19a":a)+ring(sunX,sunY,97,a,1.5,.62),0,.9,{y:inherited?0:38},{y:0});
  for (let j=0;j<3;j++) {
    const dx=18*(j+1);
    body+=move("ridge"+j,fade(mountains(w,h,ink,j),[.21,.49,.86][j]),0,1,{x:-dx*end},{x:dx*end},0,0,"linear");
    if (j===1) {
      const castle=hall(ink,dark?a:p,dark?a:p);
      body+=at(w*.745,h*(tall && dark?.343:.5),castle+at(0,-80,castle,.69)+at(0,-132,castle,.41),tall?.73:1);
    }
  }
  body+=fade(seq(8,i=>at(w*.54+(i%4)*45,h*.23+(i*37%79),line("M-10 -4Q-3 -5 0 2Q5 -5 11 -6",ink,2.6),.64+i*.043)),.74);
  if (!dark) {
    const row=items[focus];
    body+=paperGrain(w,h)+seal+headline(w*.15,h*.23,s.heading,62,k,w*.46,"start",750,brush)+
      headline(w*.156,h*.23+45,s.kicker,23,k,w*.46,"start",550,serif)+
      enter("verse",text(w*.5,h*.746,row.label,45,p,w*.82,"middle",700,brush)+
        text(w*.5,h*.815,row.note,26,p,w*.8,"middle",500,serif),.48);
    return finish(body);
  }
  const n=items.length,y0=h*.657;
  const pts=items.map((v,i)=>tall?[w*.15,h*(.425+i*.38/Math.max(n-1,1))]:
    [w*(n===1?.5:.11+.78*i/(n-1)),y0]);
  const old=s.prior?.labels?.length===n && items.every((_,i)=>s.carry(i));
  const span=(w-50)/n;
  const mist=tall?.338:.466;
  body+=box(0,h*mist,w,h*(1-mist),"url(#mist)")+
    `<defs>${gradient("mist",[[p,0],[p,.93],[p]],false,90)}</defs>`+
    headline(w*.074,h*.14,s.kicker,21,a,w*.49,"start",650,serif)+
    headline(w*.07,h*.28,s.heading,tall?56:68,k,w*.53,"start",800,serif);
  if (s.mode==="parallel" && n>1) {
    const stride=h*(tall?.43:.32)/n;
    const y1=h*(tall?.405:.475);
    const ax=w*.107,mid=y1+stride*n/2;
    body+=box(0,y1-5,w,stride*n+18,p,0,'opacity=".82"')+circle(ax,mid,9,a);
    items.forEach((item,i)=>{
      const row=y1+stride*(i+.5),t=s.cue(i),hot=focus===i;
      const curve=`M${ax} ${mid}C${w*.19} ${mid} ${w*.115} ${row} ${w*.225} ${row}H${w*.31}`;
      const branch=hot?a:k;
      body+=s.draw("branch"+i,curve,branch,hot?4:2,t,t+.15)+
        enter("name"+i,circle(w*.31,row,5,branch)+text(w*.34,row+8,item.label,Math.min(33,stride*.62),branch,w*.22,"start",750,serif)+
          text(w*.61,row+8,item.note,Math.min(24,stride*.51),k,w*.34,"start",450,serif),t,6);
    });
    return finish(body,{focus,view:end>0});
  }
  const d=tall?`M${w*.15} ${h*.39}V${h*.86}`:`M36 ${y0}H${w-36}`;
  body+=line(d,a,2,.43)+seq(49,i=>line(tall?`M${w*.15} ${h*(.39+i*.0098)}h${i%4?4:12}`:
    `M${36+i*(w-72)/48} ${y0}v${i%4?5:14}`,a,1.5,.67));
  if (!old) body+=s.draw("year",d,a,3,.04,.73);
  const from=pts[old?s.prior.focus:0] || pts[0],to=pts[focus];
  body+=move("seal",circle(0,0,23,"#c53426")+ring(0,0,19,k,1)+circle(0,0,5,k),
    .13,.8,{x:from[0],y:from[1]},{x:to[0],y:to[1]});
  items.forEach((row,i)=>{
    const [x,y]=pts[i],hot=focus===i;
    const tag=circle(x,y,6,a)+text(tall?x+44:x,tall?y+10:y-37,row.label,36,hot?a:k,tall?163:span*.89,tall?"start":"middle",800,serif)+
      text(tall?x+224:x,tall?y+9:y+69,row.note,26,k,tall?w-x-245:span*.9,tall?"start":"middle",500,serif);
    body+=old?tag:enter("point"+i,tag,s.cue(i),13);
  });
  return finish(body,{focus,view:end>0});
}

function dossier(s) {
  const {w,h,p,k,a,items,enter,focus,tall,draw,finish}=s;
  const cx=w/2,cy=h*.49,red="#a42922",brown="#42291c";
  const paper=`<defs>${gradient("sheet",[["#fff3cb"],["#dfc08a"]],false,70)}${gradient("desk",[["#986340"],[p]],true)}</defs>`;
  const pw=tall?w*.77:w*.44,ph=tall?h*.51:h*.83;
  let scene=paper+box(0,0,w,h,"url(#desk)")+
    seq(11,i=>line(`M0 ${i*h/10}h${w}m-${w} 3h${w}`,"#170d0a",2,.3))+
    seq(19,i=>line(`M0 ${i*h/18}q130 -12 240 0t220 0t260 0t320 5`,a,1,.16))+
    at(cx,cy,box(-pw*.59,-ph*.52,pw*1.27,ph*1.1,"#201410",6,'opacity=".61"')+
      box(-pw*.64,-ph*.55,pw*1.27,ph*1.07,"#bd8748",7)+box(-pw*.64,-ph*.6,154,38,"#c99b60",6)+
      box(-pw*.52,-ph*.48,pw,ph,"#f5dfaa"),1,-4);
  const x=cx-pw*.5,y=cy-ph*.5;
  const data=items.map((r,i)=>{
    const step=ph*.46/items.length,by=y+ph*.32+(i+.5)*step;
    const color=i===focus?red:brown;
    return enter("clue"+i,
      text(x+35,by,r.label,Math.min(29,step*.62),color,pw*.31,"start",800,serif)+
      text(x+pw*.425,by,r.note,Math.min(23,step*.52),brown,pw*.49,"start",600,serif)+
      line(`M${x+33} ${by+step*.27}h${pw-66}`,brown,1,.27),s.cue(i),9,.16);
  }).join("");
  scene+=box(x+8,y+11,pw,ph,brown,0,'opacity=".52"')+box(x,y,pw,ph,"url(#sheet)")+
    headline(cx,y+ph*.124,s.kicker,18,brown,pw-80,"middle",500,serif)+
    headline(cx,y+ph*.233,s.heading,42,brown,pw-65,"middle",900,serif)+
    line(`M${x+30} ${y+ph*.273}h${pw-60}m-${pw-60} 5h${pw-60}`,brown,2,.76)+data+
    at(cx+pw*.34,y+ph*.866,ring(0,0,38,red,3,.66)+ring(0,0,32,red,1.6,.55)+
      path("M-18 -13h38M-18 -4h38M-18 5h38M-18 14h25","none",stroke(red,3)),1,-17);
  for (let i=0;i<Math.min(items.length,tall?2:4);i++) {
    const xx=tall?w*(i?.75:.25):w*(i%2?.846:.154);
    const yy=tall?123:h*(i<2?.277:.713);
    const subject={
      person:circle(0,-21,30,"#392f29")+path("M-56 49Q-49 4 0 7T56 49Z","#392f29"),
      place:at(0,23,hall("#352923","#bd996f",k),.5),
      object:circle(0,-11,48,"#392f29")+ring(0,-11,41,k,2)+line("M-17 -39L0 -11H29",k,5),
      document:at(0,-12,box(-39,-51,78,102,k)+seq(6,j=>line(`M-29 ${j*13-36}h${j%2?50:57}`,brown,3,.76)),1,7)
    }[items[i].motif || "document"];
    const shot=box(-78,-77,179,188,"#180d06",1,'opacity=".46"')+
      box(-87,-87,176,186,k)+box(-77,-77,156,126,"#8f7862")+
      circle(37,-45,18,"#dac499")+
      path("M-77 31L-29 -46L21 18L58 -18L79 12V49H-77Z","#65594e")+
      subject+
      text(0,84,items[i].label,23,brown,146,"middle",800,brush);
    const edge=i%2?x+pw-24:x+24;
    const sy=tall?y+22:y+27+(i<2?0:ph*.68);
    const pinY=yy-67;
    scene+=enter("photo"+i,at(xx,yy,shot,tall?.86:1,i%2?7:-8),.04+i*.085,-25)+
      draw("thread"+i,`M${xx} ${pinY}Q${(xx+edge)/2} ${sy+43} ${edge} ${sy}`,red,3,.16+i*.115,.36+i*.115)+
      pin(xx,pinY,red)+pin(edge,sy,red);
  }
  return finish(scene+paperGrain(w,h,.09)+box(0,0,w,h,"url(#shade)"));
}
export function historyScene(s) {
  if (s.id==="archive") return dossier(s);
  if (["dynasty","scroll","paper"].includes(s.id)) return landscape(s);
  const {id,w,h,items,focus,p,k,a,caption,enter,move,tall,finish}=s;
  const item=items[focus],seal=id==="seal";
  const vase=path("M-64 -147Q-67 -138 -42 -130C-13 -14 -112 -81 -104 57Q-102 102 -59 131L-63 146H63L59 131Q102 102 104 57C112 -81 13 -14 42 -130Q67 -138 64 -147Z","url(#clay)",stroke(a,2))+
    oval(0,-145,65,10,k)+oval(0,-145,55,6,p)+
    seq(4,i=>line(`M-98 ${27+i*12}q98 24 196 0`,p,3,.58))+
    seq(7,i=>at(-84+i*28,57+12*Math.sin(i*Math.PI/6),path("M-12 0L0 -13L12 0L0 13Z",p)+circle(0,0,4,a)))+
    line("M-41 -109q41 11 82 0M-47 -84q47 12 94 0M-61 131q61 9 122 0",a,4);
  const stamp=box(-140,-140,280,280,k,13)+box(-129,-129,258,258,"none",7,stroke(p,6))+
    text(0,24,item.label,102,p,232,"middle",850,brush)+ring(0,0,185,a,1,.6);
  const x=tall?w*.5:w*.685,y=tall?h*.39:h*.49;
  return finish(`<defs>${gradient("clay",[[p],[a],[k],[a],[p]])}</defs>`+box(0,0,w,h,"url(#wash)")+
    oval(x,y+161,170,19,"#110f0f",.29)+
    caption(46,tall?125:108,tall?w-90:w*.46,k,49,serif)+
    at(x,y,move("object",seal?stamp:vase,.05,.85,seal?{scale:1.45,rotate:-24,opacity:0}:{y:31,rotate:-6},{scale:1,rotate:seal?-6:0,opacity:1,y:0}))+
    enter("tag",text(49,h*.67,item.label,42,a,w*.46,"start",700,brush)+text(49,h*.75,item.note,26,k,tall?w*.82:w*.44),.52));
}
