import {at,box,circle,glow,gradient,group,headline,line,oval,path,round,seq,stars,stroke,text} from "./stage.js";

// Parallel projection of a street in world coordinates. Grouping in depth
// order keeps roofs, cars and trees occluded during a continuous dolly.
function street(s) {
  const {w,h,tall,a,p,k,items,focus,move,enter,finish}=s;
  const ax=.91,az=.39,by=.57;
  const point=(x,z,y=0)=>[round(ax*x+az*z),round(by*(az*x-ax*z)-y)];
  function solid(x,z,y,dx,dz,dy,top,side,front) {
    const [A,B,C,D,E,F,G]=[[x,z,y+dy],[x+dx,z,y+dy],[x+dx,z+dz,y+dy],[x,z+dz,y+dy],
      [x,z,y],[x+dx,z,y],[x+dx,z+dz,y]].map(v=>point(...v).join(" "));
    const quad=(a,b,c,d,c1)=>path(`M${a}L${b}L${c}L${d}Z`,c1);
    return quad(A,B,F,E,front)+quad(B,C,G,F,side)+quad(A,B,C,D,top);
  }
  const tree=line("M0 0V-45","#826e5d",6)+oval(14,1,28,9,"#364955",.17)+
    circle(0,-53,26,"url(#leaf)")+circle(-10,-64,8,"white",'opacity=".16"');
  const block=(x,z,levels)=>{
    const sx=136,sz=170,y=levels*29;
    let facade=solid(x,z,0,sx,sz,y,"#ffffff","#9eacb7","#ccd6df");
    facade+=solid(x+21,z+27,y,55,83,12,"#e4ecf2","#a6b2c4","#bbc4ce");
    let windows="";
    for (let i=0;i<levels;i++) {
      const at=9+i*29;
      windows+=`M${point(x+8,z,at)}l109 27M${point(x+sx,z+9,at)}l56 -76`;
    }
    return facade+line(windows,"#687e95",7,.65,'stroke-linecap="butt"');
  };
  const road="#415067",white="#fbffff",period=1760,edge=period/2;
  const ground=group(box(-1500,-edge,3000,period,"#dbe6e6")+
    box(-136,-edge,272,period,road)+box(-1500,-100,3000,200,road)+
      line(`M0 -${edge}V-100M0 100V${edge}M-1500 0H-136M136 0H1500`,white,5,1,'stroke-dasharray="31 24"')+
      line(`M-129 -${edge}V-100H-1490M129 -${edge}V-100H1490M-129 ${edge}V100H-1490M129 ${edge}V100H1490`,white,4,.89)+
      seq(2,i=>seq(10,j=>box(-111+j*23,i?142:-176,12,34,white))),
      `transform="matrix(${ax} ${az*by} ${az} ${-ax*by} 0 0)"`);
  let far="",near="";
  for (let j=0;j<6;j++) {
    const z=(j<3?1:-1)*(153+(j%3)*239)-(j<3?0:168);
    far+=block(-362,z,3+(j*3)%5);
    near+=block(242,z,2+(j*2)%4);
    for (let i=0;i<2;i++) {
      const along=z+33+i*107;
      const l=point(-176,along),r=point(179,along);
      far+=at(l[0],l[1],tree,.9);
      near+=at(r[0],r[1],tree);
    }
  }
  function vehicle(color) {
    return oval(4,5,39,21,"#142433",.33)+solid(-26,-46,0,52,95,19,color,"#8095ae",color)+
      solid(-21,-23,19,42,49,14,"#f8faff","#1d3551","#192841")+
      line(`M${point(-18,-46,10)}l7 2M${point(11,-46,10)}l7 2`,"#fd6952",5);
  }
  const scale=tall?.91:.92;
  const cx=w*.52,cy=h*.57;
  const startZ=s.prior?.streetZ ?? -345,endZ=startZ+405;
  const wrap=z=>((z+edge)%period+period)%period-edge;
  const from=point(59,startZ),end=point(59,endZ);
  const offset=pt=>({x:round(-pt[0]),y:round(-pt[1])});
  const tiles=(id)=>[-period,0,period].map(z=>{
    const [x,y]=point(0,z);
    return `<use href="#${id}" x="${x}" y="${y}"/>`;
  }).join("");
  const defs=`<defs>${gradient("leaf",[["#8cd698"],["#289668"],["#16584b"]],false,53)}
    <g id="roadTile">${ground}</g><g id="farTile">${far+at(-60,-86,vehicle("#7ee1ea"))}</g><g id="nearTile">${near}</g></defs>`;
  const camera=move("pan",tiles("roadTile")+tiles("farTile")+tiles("nearTile"),.03,.83,offset(from),offset(end),0,0,"linear");
  const scan=move("scan",oval(0,0,202,114,"#1cfaee",.16)+
    group(oval(0,0,198,112,"none"),stroke("#23e6d8",4)),.11,.86,{scale:.21,opacity:1},{scale:1.27,opacity:.7});
  const roadView=at(cx,cy,camera+scan+vehicle(white),scale);
  const row=items[focus];
  const badge=at(cx,cy-89,box(-103,-37,206,53,p,12)+
    path("M-12 13L0 28L12 13Z",p)+circle(-80,-10,6,a)+text(6,-2,row.label,25,k,145,"middle"));
  return finish(defs+roadView+enter("label",badge,s.cue(focus),14)+
    box(30,30,Math.min(w-60,460),tall?112:87,p,10,'opacity=".92"')+
    headline(50,tall?81:69,s.heading,34,k,Math.min(415,w-106))+
    (row.note?text:headline)(51,tall?117:98,row.note || s.kicker,19,a,Math.min(409,w-113)),{streetZ:wrap(endZ)});
}

function field(s) {
  const {w,h,k,a,p,items,focus,move,enter,finish,tall}=s;
  const project=(x,y)=>[round(x*41-y*12),round(x*-9-y*23)];
  const lineAt=(x,y,u,v)=>`M${project(x,y)}L${project(u,v)}`;
  const axes=seq(17,i=>lineAt(i-8,-6,i-8,6))+seq(13,i=>lineAt(-8,i-6,8,i-6));
  const scale=Math.min(w/950,h/586);
  const core=at(w*.5,h*.532,move("gridField",
    path(`M${project(-8,-6)}L${project(8,-6)}L${project(8,6)}L${project(-8,6)}Z`,p,'opacity=".6"')+
    line(axes,k,1.4,.19)+s.draw("divider",lineAt(-8,0,8,0),k,3,.38,.81)+
    seq(2,j=>{
      const color=j?a:"#ff9162";
      return seq(10,i=>{
        const [x,y]=project((i*5.57)%12-6,(j?1:-1)*(1.2+(i*7.4)%3.8));
        return move("pin"+j+i,at(x,y,oval(0,1,15,5,color,.3)+line("M0 0V-30",color,2.5)+
          circle(0,-33,25,"url(#sphere"+j+")")+circle(0,-33,8,color)+circle(-2,-36,3,"#fff")),.06+j*.26+i*.026,.29+j*.26+i*.026,{opacity:0,y:-52},{opacity:1,y:0});
      });
    }),0,1,{scale:.85,rotate:3},{scale:1.046,rotate:-3}),scale);
  return finish(`<defs>${["#ff9162",a].map((c,i)=>gradient("sphere"+i,[[c],[c,.26],[c,0]],true)).join("")}</defs>`+
    stars(w,h,k)+glow(w*.09,h*.85,w*.52)+box(0,0,w,h,"url(#shade)")+
    core+headline(40,tall?115:66,s.heading,40,k,w*.69)+
    enter("logic",text(w-40,h*.797,items[focus].label,35,a,w*.43,"end"),.57));
}

export function spatialScene(s) {
  return s.mode==="city"?street(s):field(s);
}
