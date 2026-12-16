// Adaptations of HTML scenes pinned in open-films.js. All rendering uses
// the editor's local shapes and numeric tracks, never upstream page scripts.
import {box,dot,fitted,geometry,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';
import {rankMetrics} from './film-metrics.js';
import {variableDefaults} from './film-variables.js';
import {creatorScene} from './creator-scenes.js';
import {summitMotion} from './summit-scenes.js';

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
  const back=gradient('film',sky)+paper(paint('film'));
  const heading=move(0,-h*.266,layer('title',headline(title,w*.82,117,white,serif)));
  if(!i) return back+dot(-w*.28,h*.27,290,'#f78541')+move(0,h*.066,tilt(-9,layer('card',
    box(-394,-154,788,308,'#fff2cb',19)+line('M181 -150V151','#a14638',5,'stroke-dasharray="12 13"')+
    repeat(26,j=>box(220,j*9-111,134,j%3?6:3,ink))+
    box(-335,-105,182,139,'#c85932',32)+repeat(2,j=>box(-311+j*71,-82,60,57,white,5))+
    line('M-319 85l47 -55m59 0l43 55M-347 58h189',ink,8)+
    type(12,19,'07 / 16',66,'#942d24',800)+line('M-107 63H119',ink,4,trace))))+heading;
  if(i===2) return back+dot(w*.19,0,123,'#fff0b9')+box(-w/2,56,w,h/2,'#335e78')+
    layer('pan',repeat(55,j=>line(`M${j*153%w-w/2-60} ${j*67%400+71}h${j*17%143+18}`,j%3?'#9acccc':'#ffe1ae',4)))+
    move(-109,94,layer('back',shape('M-69 0L-53 23H49L69 0Z',ink)+shape('M0 -127V-12H-61ZM8 -84V-12H51Z',white)))+
    box(-w/2,-h/2,w,h,'none',98,'stroke="#281526" stroke-width="72"')+heading;
  const train=repeat(5,n=>move((n-2)*225,0,box(-110,-56,222,57,'#361e2a',8)+box(-107,-52,216,6,'#f8ac61')+
    repeat(7,k=>box(k*27-97,-41,18,22,'#ffdb89',3))+dot(-73,0,11,'#241829')+dot(73,0,11,'#241829')));
  const hill=(n,y)=>shape(`M-1250 ${y}Q-850 ${y-440+n*70} -472 ${y-112}T32 ${y-46}T566 ${y-149}T1250 ${y-70}V${h/2}H-1250Z`,['#ac4940','#73303a','#321d2b'][n]);
  const track=h*.217;
  return back+gradient('leak',['#ffdc7a',null],'radial')+
    layer('breathe',dot(w*.21,-h*.05,155,'#ffe5ac'))+layer('pan',hill(0,142)+hill(1,223))+
    move(0,track,box(-w/2,4,w,17,'#281526')+repeat(14,j=>box(j*132-863,20,16,580,'#281526'))+layer('train',train))+
    hill(2,track+214)+layer('pan',dot(w*.42,-h*.28,460,paint('leak'),'opacity=".6"'))+
    repeat(2,n=>move(0,n?h/2-39:-h/2,box(-w/2,0,w,39,'#20141e')+repeat(Math.ceil(w/50),j=>box(j*50-w/2+10,10,26,18,'#f6b575',4))))+
    repeat(4,n=>line(`M${(n*.24-.42)*w} ${-h/2+40}v${h-80}`,white,1,'opacity=".22"'))+
    heading;
}
function glitch({i,w,h,title,paper}) {
  const a=['#1bffcd','#ffe548','#f23080'][i],b='#fe2487';
  const text=color=>headline(title,w*.79,225,color);
  if(i===1)return paper('#121126')+layer('turn',repeat(16,j=>tilt(22.5*j,shape('M-8 -175L-25 -856L22 -610Z',j%3?a:b))))+
    tilt(-8,layer('pop',box(-w*.444,-99,w*.888,198,ink)+text(white)));
  if(i===2)return paper(b)+layer('card',repeat(5,j=>box(-w/2,j*128-245,w,62,ink,0,'opacity=".21"')))+
    layer('title',text(white))+move(0,185,layer('pan',repeat(6,j=>move(j*91-260,0,shape('M0 -36L51 0L0 36Z',ink)))));
  return paper('#0d0e10')+grid(w,h,66,a)+repeat(2,n=>move(0,(n?1:-1)*h*.27,
    line(`M${-w*.4} 0h${w*.8}`,a,3)+repeat(23,k=>box((k/22-.5)*w*.78,0,4,k%4?9:22,a))))+
    move(0,-h*.18,mark(i,a))+layer('splitA',move(-8,-4,text(a)))+layer('splitB',move(9,6,text(b)))+layer('title',text(white))+
    layer('scan',box(-w/2,0,w,8,a,0,'opacity=".65"'))+`<pattern id="tv" patternUnits="userSpaceOnUse" width="5" height="6">${box(0,0,5,2,'#000',0,'opacity=".21"')}</pattern>`+paper(paint('tv'));
}
function liquid({i,w,h,title,paper}) {
  const colors=['#a78bfa','#7c5cff','#ec4899','#06b6d4'];
  if(i===1)return gradient('field',['#33174d','#9e2778'],'diagonal')+paper(paint('field'))+
    layer('pan',dot(-172,-44,246,'#f59969'))+layer('back',tilt(26,box(0,-168,319,319,'#573aff',47)))+
    layer('title',headline(title,w*.83,158,white,'stroke="#392477" stroke-width="5" paint-order="stroke"'));
  if(i===2)return paper('#341751')+layer('turn',repeat(26,n=>tilt(n*360/26,
    box(-24,-388,45,148,colors[n%4],22))))+layer('title',headline(title,w*.84,164,white));
  return paper('#1e1b4b')+colors.map((color,k)=>gradient(`g${k}`,[color,null],'radial')+
    move((k%2?1:-1)*w*.31,(k<2?-1:1)*h*.27,layer(k%2?'pan':'back',dot(0,0,810,paint(`g${k}`))))).join('')+
    grid(w,h,83,'#b5d5ff')+move(0,h*.04,layer('turn',repeat(32,n=>tilt(n*5.625,
      `<ellipse rx="${190+i*44}" ry="${386-i*17}" cy="${i===1?70:28}" stroke="${white}" fill="none" stroke-width="2.4" opacity=".7"/>`))))+
    move(0,-h*.31,mark(i,white))+move(0,-h*.035,layer('title',headline(title,w*.85,183,white,'stroke="#392477" stroke-width="6" paint-order="stroke"')));
}

// 2BFT: remapped the four narrative/timing structures onto three editable shots.
function soda({i,frame,paper}) {
  if(i===1)return gradient('popPink',['#731944','#ff713c'])+paper(paint('popPink'))+frame(white,
    dot(0,0,273,'#f3a058','stroke="#ffefdb" stroke-width="27"')+dot(0,0,210,'#ed623f')+
    layer('turn',tilt(31,box(-68,-160,136,274,'#fce2ba',61)+dot(0,-84,43,'#9b2c44')+dot(0,42,34,'#d5895a')))+
    repeat(23,j=>move(j*121%504-249,j*93%593-180,layer('lift',dot(0,0,j%4*5+9,'none','stroke="#fff2cf" stroke-width="6"')))));
  if(i===2)return gradient('peach',['#ff9859','#d82e63'],'diagonal')+paper(paint('peach'))+frame(white,
    shape('M-199 -211H199L148 283H-148Z','#ffe1a7','stroke="white" stroke-width="9"')+
    shape('M-174 -23Q-73 -59 0 -23T174 -23L137 263H-137Z','#ef6448')+
    repeat(5,j=>move((j%2?78:-78)+j*3,j*86-156,layer('card',tilt(j*16,box(-56,-56,112,112,'#fff',19,'opacity=".7"')))))+
    move(158,-201,layer('pop',dot(0,0,109,'#ffcf93')+dot(-35,0,53,'#ff6e61'))),'pill');
  const can=gradient('tin',['#f27046','#ffbe95','#ff855c','#dc4b47'],'horizontal')+
    box(-161,-291,322,584,paint('tin'),63)+repeat(2,n=>box(-137,n?271:-304,274,31,'#ffead9',15,'stroke="#7a3343" stroke-width="4"'))+
    dot(0,-28,133,'#ffebae')+tilt(-24,dot(-27,-13,70,'#fa7683')+dot(26,-16,75,'#ff5868')+shape('M0 -73Q-110 -111 -73 -151Q-4 -150 0 -73','#318952'))+
    repeat(12,n=>dot((n*59)%267-133,(n*89)%493-247,6+n%4,'#fff',`opacity="${n%2?.58:.33}"`))+
    repeat(3,n=>line(`M-99 ${163+19*n}q49 -30 96 0t96 0`,'#ffedaa',7));
  const bubbles=repeat(16,n=>move((n%2?1:-1)*(207+n*33%102),n*131%540-258,layer('lift',dot(0,0,9+n*13%29,'none','stroke="#fff9cb" stroke-width="5"'))));
  return gradient('fruit',['#ff4583','#ff873c'],'diagonal')+paper(paint('fruit'))+
    frame(white,layer('turn',repeat(20,n=>tilt(n*18,shape('M0 -178L-30 -363L31 -363Z','#ffdf8a','opacity=".35"'))))+
      tilt(-14,layer('pop',scale(.91,can)))+bubbles,'bold');
}
function lens({i,paper,frame}) {
  if(i===1)return gradient('barrel',['#221c41','#110f26'])+paper(paint('barrel'))+frame(white,
    repeat(5,j=>line(`M-340 ${j*89-178}L305 0`,'#fec091',4,trace))+
    repeat(3,j=>move((j-1)*195,0,layer('card',shape('M0 -261Q-152 0 0 261Q152 0 0 -261Z','#5eacff','opacity=".55" stroke="#aeebff" stroke-width="7"')))));
  if(i===2)return paper('#11142a')+frame(white,tilt(-9,layer('card',
    box(-290,-233,580,508,white,8)+box(-259,-201,518,364,'#dc895f')+dot(108,-89,85,'#fff5ba')+
    shape('M-259 72L-95 -144L120 132L259 13V163H-259Z','#37395d')+line('M-179 208H179',ink,6,trace))));
  const lens=gradient('alloy',['#eee9d9','#262638','#050416','#898698','#121522'],'diagonal')+
    gradient('glass',['#88ecdf','#345daa','#241849','#0c0d24'],'radial')+
    dot(0,0,309,paint('alloy'))+dot(0,0,295,'#191d28')+layer('turn',repeat(84,n=>tilt(n*360/84,line('M0 -267V-289',n%7?'#89878d':white,n%7?4:7))))+
    dot(0,0,247,paint('glass'),'stroke="#888790" stroke-width="4"')+
    layer('turn',repeat(10,n=>tilt(n*36,shape(`M0 -225Q87 -219 146 -163L31 ${-55-i*27}L-49 -115Z`,'#151631','stroke="#615482" stroke-width="3"'))))+
    dot(0,0,65+i*14,'#0c0a19')+layer('pan',dot(-47,-62,35,'#befcf0','opacity=".61"')+dot(15,0,13,'#fff'));
  return gradient('back',['#523969','#0b0b13'],'radial')+paper(paint('back'))+frame(white,
    layer('breathe',lens));
}
function tempo({i,w,h,title,paper}) {
  const base=['#fee239','#fb447c','#94ecba'][i];
  if(i===1)return paper(base)+repeat(21,j=>move((j-10)*w/20,0,
    layer('card',box(-12,-h*.4+(j*69%118),24,h*.8-(j*79%198),ink,12))))+
    layer('pop',box(-w*.45,-106,w*.9,212,white,18)+headline(title,w*.79,148,ink));
  if(i===2)return paper(base)+layer('turn',repeat(24,j=>tilt(15*j,box(-16,-413,32,161,j%2?ink:'#fb447c',16))))+
    dot(0,0,240,white)+layer('title',headline(title,w*.84,163,ink));
  return paper(base)+layer('turn',repeat(24,n=>tilt(n*15,shape('M0 -138L-34 -490H34Z',ink))))+
    repeat(2,n=>move(0,(n?1:-1)*h*.245,tilt(n?12:-12,layer(n?'pan':'back',box(-w, -41,w*2,82,white)+repeat(20,k=>move((k-10)*105,0,shape('M-31 -25H1L28 0L1 25H-31L-5 0Z',ink)))))))+
    tilt(i%2?6:-6,layer('pop',box(-w*.48,-118,w*.96,236,ink,12)+headline(title,w*.83,174,white)))+
    move(0,-h*.355,box(-86,-31,172,58,ink,29)+move(0,6,mark(i,base)));
}
function voyage({i,paper,w,h,title}) {
  if(i!==2){
    const sheet=i===0?tilt(-12,box(-144,-177,288,354,white,6)+line('M-104 -97H92M-101 -36H40M-101 28H90','#79688d',7,trace)):
      shape('M-245 0L0 -184L245 0L0 184Z',white)+shape('M-245 0L245 0L0 184Z','#f8b897')+
      line('M-245 0H245M0 -184V184','#a84a6b',5,trace);
    return gradient('paper',[i?'#933059':'#233572','#573992'],'diagonal')+paper(paint('paper'))+
      move(0,47,layer('card',sheet))+move(0,-h*.273,layer('title',headline(title,w*.8,103,white,serif)));
  }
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
  if(i===1)return frame(white,repeat(3,k=>move(0,k*184-182,
    line('M-266 0H266','#244569',36)+
    (values[k]?line(`M-266 0h${values[k]*5.32}`,colors[k],36,trace):'')+
    layer('pop',type(-203,-48,`${values[k]}%`,46,white)))));
  if(i===2)return frame(white,repeat(3,k=>move((k-1)*231,k===1?-95:88,
    arc(97,values[k],22,colors[k],k)+layer('pop',type(0,12,`${values[k]}%`,39,white)))));
  const bands=repeat(3,n=>gradient(`ring${n}`,gradients[n],'diagonal')+arc([276,210,144][n],values[n],45,paint(`ring${n}`),n));
  return frame(white,bands+layer('pop',type(0,19,`${values[i]}%`,60,colors[i],800))+
    move(0,338,repeat(3,n=>move((n-1)*178,0,dot(-58,-12,10,colors[n])+type(19,0,`${values[n]}%`,34,white)))));
}
function gauge({i,frame,values}) {
  const v=values[i];
  if(!i)return frame(white,line('M-298 19H297','#355c78',21)+line('M-298 19H297',colors[0],5,trace)+
    repeat(3,j=>move((j-1)*271,19,layer('pop',dot(0,0,32,j?ink:colors[0],'stroke="white" stroke-width="6"')+
      type(0,114,`0${j+1}`,44,white))))+layer('card',type(0,-94,`${v}%`,115,white)));
  if(i===2)return frame(white,repeat(3,k=>move((k-1)*217,226,
    layer('card',box(-76,-values[k]*4,152,values[k]*4,colors[k],10)+type(0,-values[k]*4-36,`${values[k]}%`,53,white))))+line('M-340 226H340',white,6));
  return frame(white,gradient('arc',['#8394ff','#77f9d9'],'diagonal')+repeat(60,j=>tilt(j*6,line(`M0 -327v${j%5?9:28}`,j%5?'#527bba':'#a7ece5',j%5?3:6)))+
    arc(254,v,34,paint('arc'),i)+(v?tilt(v*3.6,layer('tip',dot(0,-254,14,white))):'')+
    layer('pop',type(0,37,`${v}%`,114,white,600))+move(0,116,mark(i,'#7eeadd')));
}
function compare({i,frame}) {
  if(i===1)return frame(white,dot(0,0,248,'#1c466a')+line('M-254 191L235 -176',colors[0],14,trace)+
    line('M-254 -109L235 101',colors[1],14,trace)+line('M0 -294V294',white,4,'stroke-dasharray="10 11"')+layer('pop',dot(0,0,27,white)));
  if(i===2)return frame(white,repeat(2,j=>move(0,j*253-127,line('M-261 0H180',colors[j],8,trace)+dot(180,0,23,colors[j])))+
    line('M213 -127H281V127H213',white,8,trace));
  const paths=['M0 340L140 320L280 336L420 270L560 292L700 200L860 150L1000 96',
    'M0 300L140 290L280 250L420 270L560 210L700 230L860 180L1000 168'];
  const graph=repeat(6,n=>line(`M0 ${n*88}H1000`,'#8ab1c8',2,'opacity=".5"'))+paths.map((d,j)=>
    gradient(`area${j}`,[colors[j],null])+layer('wash',shape(`${d}V440H0Z`,paint(`area${j}`),'opacity=".36"'))+line(d,colors[j],10,trace)).join('');
  const cursor=dot(1000,96,17,white);
  return frame(white,scale(.687,move(-500,-222,graph+layer('pop',cursor))));
}
function ranked({i,frame,values}) {
  const ranking=i?rankMetrics(values):values.map((v,j)=>({v,j}));
  if(!i)return frame(white,ranking.map(({v,j})=>move((j-1)*215,0,layer('card',box(-94,-165,188,330,'#193953',22)+
    dot(0,-64,57,colors[j])+type(0,-46,'ABC'[j],55,ink)+type(0,82,`${v}%`,56,white)))).join(''));
  if(i===2)return frame(white,ranking.map(({v,j},k)=>{
    const place=ranking.findIndex(row=>row.v===v);
    return move([0,-220,220][k],211,layer('card',
      box(-101,-381+place*102,202,381-place*102,colors[j],11)+type(0,-416+place*102,`${v}%`,56,white)+
      type(0,-78,'ABC'[j],83,ink)));
  }).join(''));
  return frame(white,ranking.map(({v,j},k)=>move(0,(k-1)*159,
    gradient(`row${j}`,[['#60a5fa','#7dd3fc'],['#f472b6','#c084fc'],['#34d399','#22d3ee']][j],'horizontal','gradientUnits="userSpaceOnUse" x1="-218" x2="182" y1="0" y2="0"')+
    type(-304,15,'ABC'[j],44,colors[j])+box(-245,-29,454,58,'#ffffff',29,'opacity=".11"')+
    (v?line(`M-218 0h${4*v}`,paint(`row${j}`),53,trace):'')+layer('pop',type(296,15,`${v}%`,42,i===2 && !k?colors[2]:white)))).join(''));
}
function inbox({i,w,h,frame,paper,shots}) {
  if(i===2)return gradient('camp',['#252446','#925099'])+paper(paint('camp'))+frame(white,
    layer('riseMoon',dot(101,-145,104,'#ffddaa'))+repeat(22,j=>dot(j*93%597-284,j*61%173-276,j%5+2,white))+
    shape('M-299 111L-181 -98L-19 94L151 -47L312 125Z','#523a70')+
    layer('card',shape('M-216 184L-54 -97L203 -73L316 184Z','#ff8258')+shape('M-216 184L-54 -97L102 184Z','#ffcb5a')+
      shape('M-142 184L-54 3L33 184Z',ink))+line('M-316 190H325',white,7,trace));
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
    if(item.id==='stick-summit') summitMotion(cue);
    if(i===0) cue('settle',{scale:.94},{scale:1.03},0,1,0,'inOut');
    if(i===1) cue('settle',{x:-14,scale:1.05},{x:12,scale:1},0,1,0,'linear');
    if(i===2) cue('settle',{scale:1.09},{scale:.97},0,1,0,'inOut');
    if (item.episode) {
      cue('rain',{y:-18,opacity:.1},{y:54,opacity:1},.09,.58,.25,'in');
      cue('rise',{y:22},{y:-16},.07,.8,.1,'inOut');
      cue('passing',{x:41},{x:-102},0,1,0,'linear');
      cue('sweep',{x:-235},{x:235},.04,.91,0,'linear');
      cue('orbitCity',{rotate:-30},{rotate:30},0,1,0,'linear');
      cue('cityCross',{x:-157},{x:155},0,1,0,'linear');
      cue('windows',{opacity:0},{opacity:1},.1,.21,.62);
      cue('ripple',{scale:.1,opacity:1},{scale:1.45,opacity:.18},.1,.53,.35);
      cue('convergeUp',{y:142},{y:0},.06,.42,0,'inOut');
      cue('convergeDown',{y:-142},{y:0},.06,.42,0,'inOut');
      cue('resolve',{opacity:0},{opacity:1},.51,.3);
      cue('paw',{y:-157},{y:0},.06,.39,0,'in');
      cue('paw',{y:0},{y:-31},.45,.25);
      cue('joinCall',{opacity:0,y:24},{opacity:1,y:0},.02,.24,.43);
      for(let beat=0;beat<3;beat++) {
        cue('meow',{scale:.24},{scale:1.27},.18+beat*.23,.09);
        cue('meow',{scale:1.27},{scale:.24},.27+beat*.23,.14,0,'inOut');
        cue('voiceBar',{scale:.29},{scale:1.17},.12+beat*.23,.09,.19);
        cue('voiceBar',{scale:1.17},{scale:.29},.21+beat*.23,.13,.19);
      }
      cue('prints',{opacity:0},{opacity:1},.03,.14,.79);
      cue('shuffle',{x:-106},{x:75},.12,.72,0,'inOut');
      cue('slip',{x:106},{x:0},.1,.66,0,'inOut');
      cue('alignWheel',{x:114,y:-43,opacity:.05},{x:0,y:0,opacity:.88},.14,.72,0,'inOut');
      cue('tide',{x:19,y:-9},{x:-21,y:9},0,.65,.31,'inOut');
      cue('leap',{x:-467,y:0},{x:-245,y:-169},.03,.42,0,'out');
      cue('leap',{x:-245,y:-169},{x:0,y:0},.45,.42,0,'in');
    }
    cue('outgoing',{x:-36},{x:91},0,.84,0,'linear');
    cue('returning',{x:98},{x:-37},0,.84,0,'linear');
    cue('packet',{x:-225},{x:0},.12,.28,0,'inOut');
    cue('packet',{x:0},{x:225},.6,.28,0,'inOut');
    cue('arriveLeft',{x:-96},{x:18},.05,.64,0,'inOut');
    cue('arriveRight',{x:96},{x:-18},.13,.64,0,'inOut');
    cue('carry',{rotate:0},{rotate:-38},.26,.51,0,'inOut');
    cue('reach',{rotate:-12},{rotate:5},.08,.36,0,'inOut');
    cue('reach',{rotate:5},{rotate:-9},.45,.43,0,'inOut');
    cue('stride',{x:-41,y:43},{x:0,y:0},.05,.78,0,'inOut');
    cue('hoist',{y:0},{y:-62},.26,.51,0,'inOut');
  }
  cue('splitA',{x:-51},{x:8},0,.32,0,'inOut');
  cue('splitB',{x:48},{x:-9},.04,.3,0,'inOut');
  cue('scan',{y:-h*.4},{y:h*.4},0,1,0,'linear');
  cue('turn',{rotate:-19},{rotate:item.id==='match-cut' && i===2?305:34},0,1,0,'linear');
  cue('breathe',{scale:.91},{scale:1.035},0,1,0,'inOut');
  cue('pop',{scale:.64,rotate:-9,opacity:.18},{scale:1,rotate:0,opacity:1},.04,.42,.23);
  cue('card',{opacity:0,y:83,scale:.88},{opacity:1,y:0,scale:1},.05,.31,.38);
  cue('pan',{x:-76},{x:82},0,1,0,'linear');
  cue('back',{x:96,y:-51},{x:-111,y:50},0,1,0,'inOut');
  cue('lift',{y:86,opacity:.1},{y:-85,opacity:.98},0,.75,.23,'inOut');
  cue('flight',{x:-265,y:110,rotate:22},{x:151,y:-25,rotate:-6},0,.95,0,'inOut');
  cue('riseMoon',{y:98},{y:0},0,.82,0,'inOut');
  cue('train',{x:-w*.52},{x:w*.52},0,1,0,'linear');
  cue('wash',{opacity:0},{opacity:.95},.25,.5,.13);
  const arcChart=item.id==='rings'||item.id==='gauge';
  // For a partial dash the offset must start at the actual dash length,
  // otherwise short arcs stay hidden during most of the reveal.
  if(arcChart) {
    stats.values.forEach((value,index)=>cue(`arc${index}`,{strokeDashoffset:value},{strokeDashoffset:0},
      .06+(item.id==='rings'?index*.11:0),.58));
    cue('tip',{opacity:0},{opacity:1},.58,.12);
  }
  cue('trace',{strokeDashoffset:1},{strokeDashoffset:0},.04,.53,.24,'inOut');
  const css='svg{display:block;width:100%;height:100%}.pop,.card,.turn,.breathe,.flight{transform-origin:center;transform-box:fill-box}'+
    (item.topic?'.settle,.reach,.contact,.scarf,.ripple,.pennant,.meow,.voiceBar{transform-origin:center;transform-box:fill-box}.foot,.lookup{transform-origin:50% 100%;transform-box:fill-box}.carry{transform-origin:0% 0%;transform-box:fill-box}':'');
  return {svg,part:{html:`<div class="composition">${svg}</div>`,css:`.composition{position:absolute;inset:0}${css}`,tracks}};
}
