// Adaptations of HTML scenes pinned in open-films.js. All rendering uses
// the editor's local shapes and numeric tracks, never upstream page scripts.
import {box,dot,fitted,geometry,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';
import {variableDefaults} from './film-variables.js';
import {creatorScene} from './creator-scenes.js';

const white='#fffaf0',ink='#231633';
const trace='class="trace" pathLength="1" stroke-dasharray="1"';
const serif='font-family="Georgia,Noto Serif CJK SC,serif"';
const tilt=(a,s)=>group(`rotate(${a})`,s);
const scale=(k,s)=>group(`scale(${k})`,s);
const mark=(i,c)=>type(0,0,`0${i+1}   /   03`,22,c,600,'letter-spacing="5"');
const headline=(title,width,max,color,attrs='')=>{
  const size=fitted(title,width,max);
  return type(0,size*.34,title,size,color,850,attrs);
};
const grid=(w,h,s,color)=>`<pattern id="grid" width="${s}" height="${s}" patternUnits="userSpaceOnUse">${line(`M0 ${s}V0H${s}`,color,2,'opacity=".18"')}</pattern>`+box(-w/2,-h/2,w,h,paint('grid'));

// nexu-io/html-video: film gate, chromatic title, liquid background hero.
function reel({i,w,h,title,paper}) {
  const sky=[['#3d1420','#ee6d39','#ffce83'],['#2b1639','#be5452','#ffa16a'],['#16334b','#ff996e','#ffe3a5']][i];
  const train=repeat(5,n=>move((n-2)*225,0,box(-110,-56,222,57,'#361e2a',8)+box(-107,-52,216,6,'#f8ac61')+
    repeat(7,k=>box(k*27-97,-41,18,22,'#ffdb89',3))+dot(-73,0,11,'#241829')+dot(73,0,11,'#241829')));
  const hill=(n,y)=>shape(`M-1250 ${y}Q-850 ${y-440+n*70} -472 ${y-112}T32 ${y-46}T566 ${y-149}T1250 ${y-70}V${h/2}H-1250Z`,['#ac4940','#73303a','#321d2b'][n]);
  const track=h*.217;
  return gradient('film',sky)+paper(paint('film'))+gradient('leak',['#ffdc7a',null],'radial')+
    layer('breathe',dot(w*.21,-h*.05,155,'#ffe5ac'))+layer('pan',hill(0,142)+hill(1,223))+
    (i===2?box(-w/2,126,w,h/2,'#466478')+repeat(22,j=>line(`M${(j*173)%w-w/2} ${138+j*14}h${j*13%172+20}`,'#ffc894',4)):'')+
    move(0,track,box(-w/2,4,w,17,'#281526')+repeat(14,j=>box(j*132-863,20,16,580,'#281526'))+layer('train',train))+
    hill(2,track+214)+layer('pan',dot(w*.42,-h*.28,460,paint('leak'),'opacity=".6"'))+
    repeat(2,n=>move(0,n?h/2-39:-h/2,box(-w/2,0,w,39,'#20141e')+repeat(Math.ceil(w/50),j=>box(j*50-w/2+10,10,26,18,'#f6b575',4))))+
    repeat(4,n=>line(`M${(n*.24-.42)*w} ${-h/2+40}v${h-80}`,white,1,'opacity=".22"'))+
    move(0,-h*.245,layer('title',headline(title,w*.82,125,white,serif)+move(0,98,mark(i,white))));
}
function glitch({i,w,h,title,paper}) {
  const a=['#1bffcd','#ffe548','#f23080'][i],b='#fe2487';
  const text=color=>headline(title,w*.79,225,color);
  return paper('#0d0e10')+grid(w,h,66,a)+repeat(2,n=>move(0,(n?1:-1)*h*.27,
    line(`M${-w*.4} 0h${w*.8}`,a,3)+repeat(23,k=>box((k/22-.5)*w*.78,0,4,k%4?9:22,a))))+
    move(0,-h*.18,mark(i,a))+layer('splitA',move(-8,-4,text(a)))+layer('splitB',move(9,6,text(b)))+layer('title',text(white))+
    layer('scan',box(-w/2,0,w,8,a,0,'opacity=".65"'))+`<pattern id="tv" patternUnits="userSpaceOnUse" width="5" height="6">${box(0,0,5,2,'#000',0,'opacity=".21"')}</pattern>`+paper(paint('tv'));
}
function liquid({i,w,h,title,paper}) {
  const colors=['#a78bfa','#7c5cff','#ec4899','#06b6d4'];
  return paper('#1e1b4b')+colors.map((color,k)=>gradient(`g${k}`,[color,null],'radial')+
    move((k%2?1:-1)*w*.31,(k<2?-1:1)*h*.27,layer(k%2?'pan':'back',dot(0,0,810,paint(`g${k}`))))).join('')+
    grid(w,h,83,'#b5d5ff')+move(0,h*.04,layer('turn',repeat(32,n=>tilt(n*5.625,
      `<ellipse rx="${190+i*44}" ry="${386-i*17}" cy="${i===1?70:28}" stroke="${white}" fill="none" stroke-width="2.4" opacity=".7"/>`))))+
    move(0,-h*.31,mark(i,white))+move(0,-h*.035,layer('title',headline(title,w*.85,183,white,'stroke="#392477" stroke-width="6" paint-order="stroke"')));
}

// 2BFT: remapped the four narrative/timing structures onto three editable shots.
function soda({i,frame,paper}) {
  const can=gradient('tin',['#f27046','#ffbe95','#ff855c','#dc4b47'],'horizontal')+
    box(-161,-291,322,584,paint('tin'),63)+repeat(2,n=>box(-137,n?271:-304,274,31,'#ffead9',15,'stroke="#7a3343" stroke-width="4"'))+
    dot(0,-28,133,'#ffebae')+tilt(-24,dot(-27,-13,70,'#fa7683')+dot(26,-16,75,'#ff5868')+shape('M0 -73Q-110 -111 -73 -151Q-4 -150 0 -73','#318952'))+
    repeat(12,n=>dot((n*59)%267-133,(n*89)%493-247,6+n%4,'#fff',`opacity="${n%2?.58:.33}"`))+
    repeat(3,n=>line(`M-99 ${163+19*n}q49 -30 96 0t96 0`,'#ffedaa',7));
  const bubbles=repeat(16,n=>move((n%2?1:-1)*(207+n*33%102),n*131%540-258,layer('lift',dot(0,0,9+n*13%29,'none','stroke="#fff9cb" stroke-width="5"'))));
  return gradient('fruit',[['#ff4583','#ff873c'],['#2d1645','#772451'],['#f53475','#fb4b49']][i],'diagonal')+paper(paint('fruit'))+
    frame(white,layer('turn',repeat(20,n=>tilt(n*18,shape('M0 -178L-30 -363L31 -363Z','#ffdf8a','opacity=".35"'))))+
      tilt([-14,7,-6][i],layer('pop',scale([.91,1.08,.86][i],can)))+bubbles,i===2?'pill':'bold');
}
function lens({i,paper,frame}) {
  const lens=gradient('alloy',['#eee9d9','#262638','#050416','#898698','#121522'],'diagonal')+
    gradient('glass',['#88ecdf','#345daa','#241849','#0c0d24'],'radial')+
    dot(0,0,309,paint('alloy'))+dot(0,0,295,'#191d28')+layer('turn',repeat(84,n=>tilt(n*360/84,line('M0 -267V-289',n%7?'#89878d':white,n%7?4:7))))+
    dot(0,0,247,paint('glass'),'stroke="#888790" stroke-width="4"')+
    layer('turn',repeat(10,n=>tilt(n*36,shape(`M0 -225Q87 -219 146 -163L31 ${-55-i*27}L-49 -115Z`,'#151631','stroke="#615482" stroke-width="3"'))))+
    dot(0,0,65+i*14,'#0c0a19')+layer('pan',dot(-47,-62,35,'#befcf0','opacity=".61"')+dot(15,0,13,'#fff'));
  return gradient('back',['#523969','#0b0b13'],'radial')+paper(paint('back'))+frame(white,
    (i===1?group('scale(.68 .8)',repeat(3,n=>move((n-1)*183,0,layer('pop',dot(0,0,280,'#242444','stroke="#7ee9f4" stroke-width="6" opacity=".52"'))))): '')+
    (i===1?scale(.62,lens):layer('breathe',lens)),'fine');
}
function tempo({i,w,h,title,paper}) {
  const base=['#fee239','#fb447c','#94ecba'][i];
  return paper(base)+layer('turn',repeat(24,n=>tilt(n*15,shape('M0 -138L-34 -490H34Z',ink))))+
    repeat(2,n=>move(0,(n?1:-1)*h*.245,tilt(n?12:-12,layer(n?'pan':'back',box(-w, -41,w*2,82,white)+repeat(20,k=>move((k-10)*105,0,shape('M-31 -25H1L28 0L1 25H-31L-5 0Z',ink)))))))+
    tilt(i%2?6:-6,layer('pop',box(-w*.48,-118,w*.96,236,ink,12)+headline(title,w*.83,174,white)))+
    move(0,-h*.355,box(-86,-31,172,58,ink,29)+move(0,6,mark(i,base)));
}
function voyage({i,paper,w,h,title}) {
  const plane=shape('M-241 -4L227 -132L-54 66Z','#fffdf4')+shape('M-54 66L227 -132L-35 150Z','#c68179')+
    shape('M-18 85L227 -132L128 150Z','#f8d5b8')+shape('M-35 150L-18 85L24 107Z','#944860');
  return gradient('sky',[['#16213e','#355cb2'],['#533483','#e94560'],['#12365b','#ec9257']][i],'diagonal')+paper(paint('sky'))+
    dot(w*.26,-h*.19,144,'#ffd9a7','opacity=".78"')+repeat(3,n=>move(0,h*.22+n*69,layer(n%2?'pan':'back',shape(`M-1400 88Q-680 -142 -12 0T1400 -68V690H-1400Z`,['#614973','#3a3962','#1e2449'][n]))))+
    move(0,h*.063,line('M-824 44C-464 -243 -146 285 -285 59Q-369 -15 -80 21','#ffcbac',4,trace)+layer('flight',tilt([11,-7,-18][i],plane)))+
    move(0,-h*.247,layer('title',headline(title,w*.78,110,white,serif))+line('M-165 87H165','#ffedbd',3,trace));
}
// React Video Editor: local arcs, two original area paths, a notification
// stack and sorted bars. Percentages are inputs, not baked-in chart claims.
const colors=['#50e5ff','#f798e5','#c4fb68'];
function arc(radius,pct,width,color,index) {
  const band=`stroke-width="${width}" stroke-linecap="round"`;
  return tilt(-90,dot(0,0,radius,'none',`stroke="#ffffff" stroke-opacity=".12" ${band}`)+
    (pct?dot(0,0,radius,'none',`class="arc${index}" pathLength="100" stroke-dasharray="${pct} 100" stroke="${color}" ${band}`):''));
}
function rings({i,frame,values}) {
  const gradients=[['#22d3ee','#38bdf8'],['#a78bfa','#f472b6'],['#34d399','#a3e635']];
  const bands=repeat(3,n=>gradient(`ring${n}`,gradients[n],'diagonal')+arc([276,210,144][n],values[n],45,paint(`ring${n}`),n));
  return frame(white,bands+layer('pop',type(0,19,`${values[i]}%`,60,colors[i],800))+
    move(0,338,repeat(3,n=>move((n-1)*178,0,dot(-58,-12,10,colors[n])+type(19,0,`${values[n]}%`,34,white)))));
}
function gauge({i,frame,values}) {
  const v=values[i];
  return frame(white,gradient('arc',['#8394ff','#77f9d9'],'diagonal')+repeat(60,j=>tilt(j*6,line(`M0 -327v${j%5?9:28}`,j%5?'#527bba':'#a7ece5',j%5?3:6)))+
    arc(254,v,34,paint('arc'),i)+(v?tilt(v*3.6,layer('tip',dot(0,-254,14,white))):'')+
    layer('pop',type(0,37,`${v}%`,114,white,600))+move(0,116,mark(i,'#7eeadd')));
}
function compare({i,frame}) {
  const paths=['M0 340L140 320L280 336L420 270L560 292L700 200L860 150L1000 96',
    'M0 300L140 290L280 250L420 270L560 210L700 230L860 180L1000 168'];
  const graph=repeat(6,n=>line(`M0 ${n*88}H1000`,'#8ab1c8',2,'opacity=".5"'))+paths.map((d,j)=>
    gradient(`area${j}`,[colors[j],null])+layer('wash',shape(`${d}V440H0Z`,paint(`area${j}`),'opacity=".36"'))+line(d,colors[j],10,trace)).join('');
  const cursor=i===1?line('M420 10V440',white,4)+dot(420,270,23,white):i===2?line('M950 96h50v72h-50',white,8):dot(1000,96,17,white);
  return frame(white,scale(.687,move(-500,-222,graph+layer('pop',cursor))));
}
function ranked({i,frame,values}) {
  const ranking=values.map((v,j)=>({v,j}));
  if (i>0) ranking.sort((a,b)=>b.v-a.v);
  return frame(white,ranking.map(({v,j},k)=>move(0,(k-1)*159,
    gradient(`row${j}`,[['#60a5fa','#7dd3fc'],['#f472b6','#c084fc'],['#34d399','#22d3ee']][j],'horizontal','gradientUnits="userSpaceOnUse" x1="-218" x2="182" y1="0" y2="0"')+
    type(-304,15,'ABC'[j],44,colors[j])+box(-245,-29,454,58,'#ffffff',29,'opacity=".11"')+
    (v?line(`M-218 0h${4*v}`,paint(`row${j}`),53,trace):'')+layer('pop',type(296,15,`${v}%`,42,i===2 && !k?colors[2]:white)))).join(''));
}
function inbox({i,w,h,frame,paper,shots}) {
  const marks=[line('M-16 0H16M0 -16V16',white,8),dot(0,0,15,white),line('M-18 0L-6 12L17 -12',white,8)];
  const cards=repeat(i===0?1:3,n=>{
    const title=shots[n].title.trim();
    return move(0,i===0?0:(n-1)*(i===1?155:126),layer('card',scale(i===2?.86+.07*n:1,
      box(-346,-57,692,133,'#402359',34,'opacity=".21"')+box(-346,-67,692,133,'#fffbff',34,'opacity=".94"')+
      box(-318,-41,82,82,['#23b899','#f35873','#6f60ea'][n],24)+move(-277,0,marks[n])+
      move(29,-8,headline(title,463,40,'#402359'))+box(-172,28,181+n*35,8,'#ded5e9',4))));
  });
  return gradient('wall',['#5d49bc','#ffa7bf'],'diagonal')+paper(paint('wall'))+
    layer('pan',dot(-w*.38,h*.26,410,'#ffcb86','opacity=".62"'))+layer('back',dot(w*.3,-h*.23,260,'#82bbff','opacity=".64"'))+frame(white,cards);
}
const builders={reel,glitch,liquid,soda,lens,tempo,voyage,rings,gauge,compare,ranked,inbox};

// Use the exact same outer composition for cover and film. Animate only
// nested groups, so the timeline never overwrites authored placement.
export function openScene(item,i,width,height,seconds,title,zh,shots,variant) {
  const {w,h,tall,wrap}=geometry(width,height);
  const stats=variant || variableDefaults(item.id,zh);
  const paper=color=>box(-w/2,-h/2,w,h,color);
  const data=['rings','ranked','gauge','compare'].includes(item.id);
  function frame(color,art,mode='regular') {
    const x=tall?0:w*(i===2?-.234:.234),y=tall?h*.076:-h*.045;
    const size=tall?Math.min(h*.49/720,w*.88/720):Math.min(w*.45/720,h*.75/720);
    const textWidth=tall?w*.83:w*.408;
    const copy=headline(title,textWidth*.96,mode==='bold'?134:106,color,mode==='fine'?serif:'');
    const source=stats?.source || (zh?'示例数据':'Illustrative data');
    const label=data?type(0,-92,source,fitted(source,textWidth,29),'#a2e8ff',500):move(0,-99,mark(i,color));
    return move(x,y,scale(size,art))+move(-x,tall?-h*.259:-20,layer('title',label+
      (mode==='pill'?box(-textWidth*.55,-79,textWidth*1.1,158,'#211527',79):'')+copy));
  }
  const backdrop=data?gradient('bg',['#153861','#0a1029'],'radial')+paper(paint('bg'))+grid(w,h,65,'#486aa5'):'';
  const svg=wrap(item.topic?creatorScene(item,{i,w,h,tall,title,zh,paper}):backdrop+builders[item.id]({i,w,h,frame,title,paper,shots,values:stats?.values}));
  const tracks=[];
  function cue(name,from,to,at,length,spread=0,ease='out') {
    const count=svg.split(`class="${name}"`).length-1;
    if(!count) return;
    tracks.push({target:`.${name}`,from,to,start:seconds*at,duration:seconds*length,ease,
      ...(count>1 && spread?{stagger:seconds*spread/(count-1)}:{})});
  }
  cue('title',{opacity:.22,y:50},{opacity:1,y:0},0,.29);
  if (item.topic) {
    cue('settle',{scale:.95},{scale:1},0,1,0,'inOut');
    cue('outgoing',{x:-36},{x:91},0,.84,0,'linear');
    cue('returning',{x:98},{x:-37},0,.84,0,'linear');
    cue('reach',{rotate:-12},{rotate:5},.08,.36,0,'inOut');
    cue('reach',{rotate:5},{rotate:-9},.45,.43,0,'inOut');
    cue('stride',{x:-41,y:43},{x:0,y:0},.05,.78,0,'inOut');
    cue('hoist',{y:0},{y:-62},.26,.51,0,'inOut');
  }
  cue('splitA',{x:-51},{x:8},0,.32,0,'inOut');
  cue('splitB',{x:48},{x:-9},.04,.3,0,'inOut');
  cue('scan',{y:-h*.4},{y:h*.4},0,1,0,'linear');
  cue('turn',{rotate:-19},{rotate:34},0,1,0,'linear');
  cue('breathe',{scale:.91},{scale:1.035},0,1,0,'inOut');
  cue('pop',{scale:.64,rotate:-9,opacity:.18},{scale:1,rotate:0,opacity:1},.04,.42,.23);
  cue('card',{opacity:0,y:83,scale:.88},{opacity:1,y:0,scale:1},.05,.31,.38);
  cue('pan',{x:-76},{x:82},0,1,0,'linear');
  cue('back',{x:96,y:-51},{x:-111,y:50},0,1,0,'inOut');
  cue('lift',{y:86,opacity:.1},{y:-85,opacity:.98},0,.75,.23,'inOut');
  cue('flight',{x:-265,y:110,rotate:22},{x:151,y:-25,rotate:-6},0,.95,0,'inOut');
  cue('train',{x:-w*.52},{x:w*.52},0,1,0,'linear');
  cue('wash',{opacity:0},{opacity:.95},.25,.5,.13);
  const arcChart=item.id==='rings'||item.id==='gauge';
  // For a partial dash the offset must start at the actual dash length,
  // otherwise short arcs stay hidden during most of the reveal.
  if(arcChart) {
    stats.values.forEach((value,index)=>cue(`arc${index}`,{strokeDashoffset:value},{strokeDashoffset:0},
      .06+(item.id==='rings'?index*.11:0),.58));
    cue('tip',{opacity:0},{opacity:1},.58,.12);
  } else cue('trace',{strokeDashoffset:1},{strokeDashoffset:0},.04,.53,.24,'inOut');
  const css='svg{display:block;width:100%;height:100%}.pop,.card,.turn,.breathe,.flight{transform-origin:center;transform-box:fill-box}'+(item.topic?'.settle,.reach{transform-origin:center;transform-box:fill-box}':'');
  return {svg,part:{html:`<div class="composition">${svg}</div>`,css:`.composition{position:absolute;inset:0}${css}`,tracks}};
}
