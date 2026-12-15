import {box,dot,line,shape,group,move,layer,repeat,gradient,type,fitted,geometry} from "./open-art.js";
import {shotCaptions} from "./animation-director.js";

const gold="#efbb72",ivory="#fff1cf",jade="#70e6cf",amber="#ffc06f";
const trace='pathLength="1" stroke-dasharray="1"';
const serif='font-family="Georgia,Noto Serif CJK SC,serif"';

// The engraving at the centre changes with the argument. Each path has
// its own drawing clock, while the surrounding landscape keeps moving.
const engravings=[
  ["M-70 0A70 70 0 1 0 70 0A70 70 0 1 0-70 0","M0-58V58M-58 0H58","M-41 41L41-41L15 15Z","M-36 36L-8-8L36-36L8 8Z"],
  ["M-62-50H62V50H-62Z","M-40-56V56M-20-56V56M0-56V56M20-56V56M40-56V56","M-68-31H68M-68 31H68","M-52-18V17M-31-17V8M-11-17V17M10-17V11M30-17V17M51-17V8"],
  ["M-56 54V-37H-16L-24-23L-16-9H-56","M-12 54V-59H27L19-45L27-31H-12","M32 54V-26H71L63-12L71 2H32","M-71 54H70"],
  ["M-78 24Q0-83 78 24","M-80 35Q0-70 80 35","M-73 13V-8M-48-9V-29M-22-24V-45M0-30V-51M22-24V-45M48-9V-29M73 13V-8","M-73-8Q0-90 73-8","M-55 48H-17M-7 48H42M-21 61H15"],
  ["M-76-66H76","M-76 0H76","M-76 66H76","M-88-66V66M88-66V66"],
  ["M-74 52H74L64-12H-64Z","M-21 52V28A21 21 0 0 1 21 28V52","M-48-12V-40H48V-12M-28-12V-40M28-12V-40","M-71-47Q-24-43 0-71Q24-43 71-47L54-40H-54Z","M-76 0H76"],
  ["M-62-62H62V62H-62Z","M-50-50H50V50H-50Z","M-33-30H0V30H32","M-32 0H32M-32 0V30M32 0V-30"]
];

function engraving(i,cue) {
  return engravings[i].map((d,j)=>{
    const id="carve"+j;
    cue(id,{strokeDashoffset:1},{strokeDashoffset:0},.2+j*.105,.28,"inOut");
    return line(d,j%2?ivory:gold,3.6,trace+' class="'+id+'"');
  }).join("");
}

// An illustrated ridge, its watchtower and the sun keep their world positions
// across cuts. The central stream diagram forks and rejoins on the spoken beats.
function chronicle({w,h,i,zh,progress,next,cue}) {
  const width=w*.75,y=h*.124;
  const back=gradient("sky",["#0b161f","#203943","#946044"])+
    gradient("halo",["#e89b56","#e89b5600"],"radial")+
    box(-w/2,-h/2,w,h,"url(#sky)")+
    repeat(54,j=>dot((j*139%503)/503*w-w/2,(j*79%331)/331*h*.55-h*.5,j%3*.45+.6,ivory,'opacity=".32"'));
  const peak=(j,k)=>Math.round(55*Math.sin(j*.96+k)+32*Math.cos(j*1.76+k)+16*Math.sin(j*3+k));
  const mountains=repeat(3,k=>{
    const ridge=repeat(47,j=>(j?" L":"M")+(j*51-1160)+" "+(peak(j,k)+h*(.17+k*.09)));
    const ink=["#2d4447","#192f39","#0b1921"][k];
    return layer("range"+k,shape(ridge+" V1000 H-1160Z",ink)+
      repeat(5,j=>move(0,j*8,line(ridge,gold,1.1,'opacity=".17"'))));
  });
  const tower=move(w*.31,h*.25,repeat(4,j=>move(0,-j*32,group("scale("+(1-j*.12)+")",
    box(-34,-30,68,36,"#101c22")+shape("M-62 -22 Q-20 -23 0 -53 Q20 -23 62 -22 Q38 -12 0 -16 Q-38 -12 -62 -22Z","#0d1a22")+
    line("M-62 -22 Q-20 -23 0 -53 Q20 -23 62 -22",gold,1.4)+
    repeat(5,n=>box(n*12-26,-13,5,10,gold,1,'opacity=".61"'))))));
  const sun=layer("sun",dot(0,0,171,"url(#halo)",'opacity=".46"')+dot(0,0,48,"#e38c58")+
    dot(0,0,57,"none",'stroke="#efbb72" stroke-width="1.2"'));
  cue("sun",{x:w*(progress*.86-.43),y:h*.1},{x:w*(next*.86-.43),y:h*.1},0,1,"linear");
  for (let k=0;k<3;k++) cue("range"+k,{x:-progress*55*(k+1)},{x:-next*55*(k+1)},0,1,"linear");
  const tags=zh?["时间与空间","前 221 年","魏　蜀　吴","589 年","1050 年","1279　1368　1644　1912","更替　与　并存"]:
    ["Time and place","221 BCE","Wei   Shu   Wu","589 CE","1050 CE","1279   1368   1644   1912","Succession and overlap"];
  const split=j=>[0,2,4,6].includes(j);
  const marks=i===5?["1279","1368","1644","1912"].map((year,j)=>{
    cue("year"+j,{opacity:0,y:12},{opacity:1,y:0},.05+j*.23,.1);
    return layer("year"+j,type((j-1.5)*w*.17,-h*.087,year,46,gold,650,serif));
  }).join(""):layer("date",type(0,-h*.087,tags[i],fitted(tags[i],w*.70,48),gold,650,serif));
  if (i!==5) cue("date",{opacity:0,y:12},{opacity:1,y:0},.11,.18);
  const stream=chapter=>repeat(3,j=>{
    const bend=(j-1)*(split(chapter)?86:12);
    const d="M"+(-width/2)+" 0 C"+(-width*.25)+" 0 "+(-width*.31)+" "+bend+" 0 "+bend+
      " S"+(width*.25)+" 0 "+width/2+" 0";
    return line(d,j===1?gold:ivory,j===1?5:2.5,chapter===i?trace+' class="river'+j+'"':"");
  });
  const paths=layer("previous",stream(i-1))+stream(i);
  cue("previous",{opacity:1},{opacity:0},.14,.6,"inOut");
  for(let j=0;j<3;j++) cue("river"+j,{strokeDashoffset:1},{strokeDashoffset:0},.075*j,.76,"inOut");
  const seal=engraving(i,cue);
  const lanes=i===4?repeat(3,j=>move(0,66*(j-1),layer("state"+j,
    box(-103,-24,206,48,"#132731",24,'stroke="#c69862"')+type(0,10,(zh?["辽","北宋","西夏"]:["Liao","Northern Song","Western Xia"])[j],zh?31:23,ivory,650,serif)))):"";
  if (lanes) for (let j=0;j<3;j++) cue("state"+j,{opacity:0},{opacity:1},.38+j*.105,.13);
  return back+sun+mountains+tower+marks+move(0,y,paths+
    dot(0,0,117,"#10232b",'stroke="#ac885b" stroke-width="2"')+
    dot(0,0,107,"none",'stroke="#d2ad71" stroke-dasharray="1 8" stroke-width="5"')+seal+lanes);
}

function endpoint(x,y,server,zh) {
  const color=server?amber:jade,base="#0e2842";
  const hardware=server?repeat(3,i=>move(0,i*33-33,box(-78,-14,156,28,base,6,'stroke="#ffc06f" stroke-width="2"')+
    repeat(7,n=>box(n*7-63,-7,3,14,color,1,'opacity=".48"'))+dot(52,0,4,color)+dot(64,0,4,color))):
    box(-80,-52,160,100,base,9,'stroke="#70e6cf" stroke-width="4"')+
    line("M-48 -20L-31 -4L-48 12M-16 12H18",jade,5)+
    shape("M-98 52H98L82 64H-82Z",color);
  return move(x,y,hardware+type(0,-77,server?(zh?"服务器":"Server"):(zh?"浏览器":"Browser"),32,color));
}

// The same client, server, sequence numbers and completed messages remain
// on screen. The only new geometry is the next message in the exchange.
const signals=[
  ["M-122 0H-58M58 0H122","M-105-11L-120 0L-105 11","M106-11L121 0L106 11","M-83-20Q-64 0-83 20M83-20Q64 0 83 20"],
  ["M-89-32H48L88 0L48 32H-89Z","M-72-14V14M-61-14V14M-50-14V14","M54-8L64 0L54 8","M-91 44H34"],
  ["M-94-37H72V9H-94Z","M-91 9V39H72V9","M-79-14L-71-6L-57-21","M-57 24H-79M-68 13V35","M-100-37L-131 1L-100 39"],
  ["M-46-46A65 65 0 1 1-65 0","M-66-40L-44-49L-39-26","M0-48V-36M48 0H36M0 48V36M-48 0H-36","M-102 0H-85M85 0H102"],
  ["M-68-40H62V40H-68Z","M-57 0L-45 12L-26-12","M74-24L102 0L74 24","M-95-19H-80M-109 0H-81M-95 19H-80"],
  ["M-96-14H-44L-20-38H20L44-14H96","M-96 14H-44L-20 38H20L44 14H96","M-20-3L-4 13L24-17","M-125-24V24H-98V-24ZM98-24H125V24H98Z"]
];

function exchange({w,h,i,zh,cue}) {
  const side=w*.35,top=-h*.10,step=h*.11;
  const back=gradient("deep",["#081929","#102f4a","#061424"])+box(-w/2,-h/2,w,h,"url(#deep)")+
    repeat(19,j=>line("M"+(-w/2)+" "+(h*(j/18-.5))+"h"+w,"#8fbbd5",1,'opacity=".065"'));
  const columns=repeat(2,j=>{
    const x=j?side:-side;
    return endpoint(x,top,!!j,zh)+line("M"+x+" "+(top+72)+"V"+h*.32,j?amber:jade,2.5,'opacity=".48" stroke-dasharray="6 9"');
  });
  const count=[0,1,2,2,3,3][i];
  const rows=repeat(count,j=>{
    const direction=j===1?-1:1, x=side*direction, color=j===1?amber:jade;
    const active=(i===1 && !j)||(i===2 && j===1)||(i===4 && j===2);
    const label=["SYN    100","SYN    500     ACK    101","ACK    501"][j];
    const message=line("M"+(-x)+" 0 H"+x,color,4,trace)+
      shape("M"+x+" 0 l"+(-direction*21)+" -11 v22Z",color);
    const words=type(0,-16,label,fitted(label,w*.47,31),color,650,'font-family="monospace"');
    if (active) {
      cue("arrow",{strokeDashoffset:1},{strokeDashoffset:0},.10,.63,"inOut");
      cue("packet",{x:-x},{x},.10,.63,"inOut");
      cue("packet",{opacity:1},{opacity:0},.73,.09);
      cue("arrive",{opacity:0},{opacity:1},.73,.09);
      cue("numbers",{opacity:0,y:6},{opacity:1,y:0},.24,.14);
    }
    const ink=active?layer("arrow",line("M"+(-x)+" 0 H"+x,color,4,trace))+
      layer("packet",dot(0,0,19,color,'opacity=".25"')+dot(0,0,8,"#ffffff"))+
      layer("arrive",shape("M"+x+" 0 l"+(-direction*21)+" -11 v22Z",color)):message;
    return move(0,top+128+step*j,'<g opacity="'+(active || i===5?1:.60)+'">'+ink+(active?layer("numbers",words):words)+"</g>");
  });
  const emblem=signals[i].map((d,j)=>{
    const name="signal"+j;
    cue(name,{strokeDashoffset:1},{strokeDashoffset:0},.04+j*.11,.46,"inOut");
    return line(d,i===2 || i===3?amber:jade,4,trace+' class="'+name+'"');
  }).join("");
  const copy=[type(0,11,"TCP",36,ivory),type(4,10,"100",30,ivory),
    type(5,-5,"101",25,ivory)+type(5,33,"500",24,ivory),type(0,14,"?",44,ivory),type(14,11,"501",30,ivory),""][i];
  const indicator=move(0,top,layer("pulse",emblem+copy));
  cue("pulse",{opacity:.58,scale:.92},{opacity:1,scale:1},.07,.76,"inOut");
  return back+columns+rows+indicator;
}

export function lessonScene(item,i,width,height,window,total,title,zh) {
  const {w,h,wrap}=geometry(width,height);
  const {start,duration}=window;
  const tracks=[];
  function cue(name,from,to,at,length,ease="out") {
    tracks.push({target:"."+name,from,to,start:at*duration,duration:length*duration,ease});
  }
  const scroll=item.genre==="history";
  const art=(scroll?chronicle:exchange)({w,h,i,zh,progress:start/total,next:(start+duration)/total,cue});
  const heading=layer("heading",type(0,-h*(scroll ? .218 : .28),title,fitted(title,w*.86,scroll?88:62),scroll?ivory:"#f2f8ff",750,scroll?serif:""));
  cue("heading",{opacity:.08,y:18},{opacity:1,y:0},0,.14);
  const svg=wrap(art+heading);
  return {svg,part:{html:svg,css:"svg{display:block}.pulse{transform-box:fill-box;transform-origin:center}",tracks}};
}

const spokenLabels={
  "dynasty-river":[{}, {date:/二百二十一|221/}, {date:/魏|Wei/}, {date:/五百八十九|589/},
    {date:/一〇五〇|1050/,state0:/辽|Liao/,state1:/北宋|Northern Song/,state2:/西夏|Western Xia/},
    {year0:/一二七九|1279/,year1:/一三六八|1368/,year2:/一六四四|1644/,year3:/一九一二|1912/},{}],
  "tcp-handshake":[{}, {numbers:/一百|hundred/}, {numbers:/五百|five hundred/},{}, {numbers:/五百零一|five hundred/},{}]
};

// Re-evaluate anchors after the first recording, including a reused audition.
// Custom narration without the keyword keeps the authored transition.
export function syncLessonLabels(id,index,scene,part) {
  const labels=spokenLabels[id]?.[index];
  if (!labels || !scene.narration) return;
  const cues=shotCaptions(scene,1280);
  for (const track of part.tracks) {
    const phrase=labels[track.target.slice(1)];
    if (!(phrase instanceof RegExp)) continue;
    const cue=cues.find(c=>phrase.test(c.text));
    if (!cue) continue;
    track.duration=Math.min(.45,scene.duration*.12);
    track.start=Math.min(scene.duration-track.duration,cue.start);
  }
}
