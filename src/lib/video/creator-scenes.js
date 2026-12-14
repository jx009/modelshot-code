import {box,dot,fitted,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';
import {creatorSymbols} from './creator-symbols.js';

const trace='class="trace" pathLength="1" stroke-dasharray="1"';
const outline=(ink,width)=>`stroke="${ink}" stroke-width="${width}"`;
const spin=(angle,art)=>group(`rotate(${angle})`,art);
const scale=(factor,art)=>group(`scale(${factor})`,art);
const card=art=>layer('card',art);
const pop=art=>layer('pop',art);
function symbol(id,x,y,size,color) {
  return move(x,y,scale(size/24,`<g transform="translate(-12 -12)" fill="none" ${outline(color,1.5)} stroke-linecap="round" stroke-linejoin="round">${creatorSymbols[id]}</g>`));
}

// Illustrations occupy a 700 × 600 local stage. Keep placement transforms
// outside animated layers: the preview and export clocks own inner transforms.
function science({id,i,ink,accent,icon}) {
  if (id==='sky-light') {
    const colours=['#ff845a','#ffc55a','#f5ef82','#80e5bc','#7cdcff','#859fff'];
    const rays=colours.map((c,n)=>line(`M-232 -103L-45 -35L281 ${-160+n*55}`,c,7,trace)).join('');
    const scatter=repeat(9,n=>spin(40*n,line('M55 0H164l-16 -10m16 10l-16 10','#72cfff',7,trace)));
    return dot(-232,-103,99,accent,'opacity=".14"')+layer('turn',icon(-232,-103,146,accent))+
      (i===0?rays+shape('M-42 -145L-139 52H68Z',ink,'opacity=".3"'):
        line('M-170 -75L61 -22',ink,8,trace)+move(61,-22,dot(0,0,32,'#94deff')+scatter))+
      shape('M-340 284Q-50 83 340 237V292H-340Z',i===2?'#78dafa':'#29789b')+
      line('M-335 273Q-50 74 335 226','#97e3ff',5,trace);
  }
  if (id==='sound-return') {
    const wave=repeat(4,n=>line(`M${n*48} ${-68-n*26}q${74+n*21} ${68+n*26} 0 ${136+n*52}`,n===3?ink:accent,10,trace));
    return box(237,-231,69,460,'#32636e',6)+repeat(8,n=>line(`M240 ${-165+n*52}l63 -54`,ink,5,'opacity=".4"'))+
      dot(-254,0,88,accent,'opacity=".11"')+icon(-254,0,116,accent)+
      move(i===2?64:-147,0,layer(i===2?'returning':'outgoing',i===2?group('scale(-1 1)',wave):wave))+
      line('M-139 -212H213l-20 -16m20 16l-20 16',ink,5,trace)+(i?line('M208 211H-139l20 -16m-20 16l20 16',accent,5,trace):'');
  }
  const phase=(x,y,r,shapeIndex)=>move(x,y,dot(0,0,r,'#263857',outline('#678cb4',3))+
    (shapeIndex===2?dot(0,0,r,ink):shape(`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Q${[1.53,0,0][shapeIndex]*r} 0 0 ${-r}Z`,ink)));
  return layer('breathe',phase(0,-38,188,i))+repeat(3,n=>move((n-1)*129,222,pop(phase(0,0,39,n))))+
    (i===1?repeat(4,n=>line(`M335 ${-120+n*55}H212l12 -9m-12 9l12 9`,accent,5,trace)):icon(256,-203,67,accent));
}

function tech({id,i,paper,ink,accent,icon}) {
  if (id==='chip-lanes') {
    const pins=repeat(4,n=>spin(n*90,repeat(5,j=>line(`M${-100+j*50} -140v-46l${(j-2)*16} -27v-59`,accent,4,trace)+dot(-132+j*66,-272,6,accent))));
    const cells=i===1?repeat(3,n=>move(0,n*55-55,card(box(-89,-18,178,36,accent,6)))):
      repeat(25,n=>move(n%5*39-78,Math.floor(n/5)*39-78,pop(box(-15,-15,30,30,n%3?accent:ink,5))));
    return pins+box(-146,-146,292,292,'#15423e',32,outline(ink,5))+box(-112,-112,224,224,paper,15)+
      (i===0?layer('breathe',icon(0,0,211,accent)):cells)+repeat(4,n=>spin(90*n,line('M197 234h38v-38',ink,4)));
  }
  if (id==='wifi-room') {
    const [x,y]=[[-172,42],[-217,-139],[33,24]][i];
    return box(-322,-241,644,482,'#233257',13,outline(ink,7))+
      repeat(4,n=>dot(x,y,40+n*(i===1?19:43),'none',`${outline(accent,5)} ${trace} opacity="${1-n*.2}"`))+
      line('M-80 -237V-19M-80 108V237M-80 -52H52M182 -52H322M138 238V98',ink,12)+
      (i===1?box(-292,-211,150,143,'none',9,outline('#fd9b67',10)):'')+
      move(x,y,pop(dot(0,0,54,paper)+icon(0,0,79,accent)))+box(198,67,63,111,paper,14,outline(ink,4))+
      repeat(3,n=>box(210+n*15,141-13*n,9,12+n*13,i===2||n===0?accent:'#496383',2));
  }
  return dot(0,0,285,'#30373e',outline('#75828d',4))+repeat(60,n=>spin(n*6,line(`M0 -269v${n%5?10:23}`,n%5?ink:accent,4)))+
    dot(0,0,220,paper,outline(ink,4))+layer('turn',icon(0,0,424,ink))+
    layer('breathe',dot(0,0,[72,34,115][i],accent))+dot(-14,-12,11,ink,'opacity=".72"');
}

function marker({id,i,ink,accent,icon}) {
  const inkLine=(d,c=ink)=>line(d,c,8,trace);
  const note=(x,y,n)=>move(x,y,spin(n%2?5:-4,card(box(-65,-51,130,102,['#ffdf75','#aee9d1','#ffae91','#d7d6ff'][n],3)+inkLine('M-43 -14h83M-43 12h49'))));
  if(id==='priority-map') {
    return (i?inkLine('M-309 0H308l-24 -16M0 258V-247l-16 24'):'')+
      repeat(4,n=>note(i?(n%2?138:-138):(n-1.5)*117,i?(n>1?119:-119):n%2?54:-54,n))+
      (i===2?inkLine('M229 -171C120 -250 2 -116 67 -58S310 -82 220 -169L194 -184',accent):icon(247,-202,80,accent));
  }
  if(id==='decision-tree') {
    return box(-99,-240,198,130,'#ffe07d',17,outline(ink,6))+icon(0,-176,95,ink)+
      inkLine('M0 -108V-30L-188 -21V67l-17 -21m17 21l17 -22')+
      inkLine('M4 -30H188L193 67l-17 -20m17 20l12 -18',accent)+note(-188,159,0)+note(190,157,1)+
      (i>0?inkLine('M-240 113l101 96m-3 -99l-99 101','#e94b31'):'')+(i===2?inkLine('M107 237Q203 229 281 233',accent):'');
  }
  const book=shape('M-285 63Q-122 26 0 91Q128 23 285 63V230Q110 204 0 260Q-143 215 -285 230Z','#ffebba',outline(ink,6))+
    inkLine('M0 95V253')+repeat(3,n=>inkLine(`M-241 ${100+n*39}q104 -16 179 17M62 ${117+n*39}q83 -34 177 -18`));
  return book+move(0,-102,layer('breathe',dot(0,0,122,'#ffe783')+icon(0,0,189,ink)))+
    (i===1?inkLine('M-115 -196C-233 -89 -76 111 83 26S117 -291 -98 -212',accent)+type(198,-99,'?',118,accent):
      repeat(7,n=>move(0,-104,spin(n*30-90,inkLine('M0 -143v-40',accent)))))+
    (i===2?inkLine('M156 -88l34 42 99 -117',accent):'');
}

function comic({id,i,ink,accent,icon}) {
  const frame=(x,y,w,h,fill)=>box(x,y,w,h,fill,4,outline(ink,10));
  const asleep=id==='snooze-loop' && i<2;
  const surprised=(id==='snooze-loop' && i===2) || (id==='rain-date' && i===1);
  const face=dot(0,0,86,'#fff0ce',outline(ink,9))+
    shape('M-87 -12Q-88 -103 -4 -94Q52 -96 79 -44L52 -52L70 -20L12 -52L-14 -26L-19 -50Z',ink)+
    (asleep?line('M-49 4h23M12 4h23',ink,8):dot(-35,0,9,ink)+dot(24,0,9,ink))+
    (surprised?dot(0,38,17,ink):line(i===2 && id==='cold-brew'?'M-26 46Q-4 19 21 46':'M-26 32Q-4 57 21 32',ink,7));
  const reaction=id==='rain-date' && i===2?move(-50,0,scale(.61,face))+move(57,12,scale(.59,face)):face;
  const bursts=repeat(16,n=>spin(n*22.5,shape('M-10 -173L0 -111L10 -173Z',ink,'opacity=".8"')));
  const effects=id==='cold-brew'?repeat([1,4,2][i],n=>move(-225+n*130,0,card(i===2?
      box(0,-30,64,64,'#8fdbfc',9,outline(ink,5)):line('M0 46Q-47 9 0 -14T0 -61',ink,9,trace)))):
    id==='rain-date'?repeat(i?14:8,n=>move(n*39-259,0,line(i?'M7 -45l-24 77':'M0 -21v42',ink,6,trace))):
      type(0,24,['07:00','07:05','09:00'][i],70,ink,900);
  return frame(-325,-276,383,350,'#fffceb')+frame(80,-276,245,350,accent)+
    move(-135,-100,scale(.89,bursts)+layer('turn',icon(0,0,245,ink)))+move(204,-74,pop(reaction))+
    move(209,-216,spin(-7,pop(type(0,24,asleep?'Z z':surprised?'?!':i===2?'…':'!',60,ink,900))))+
    frame(-325,99,650,170,'#fffceb')+move(id==='cold-brew'?(i===1?23:159):0,184,effects);
}

function stick({id,i,paper,ink,accent,icon}) {
  function figure(x,y,pose,flip=false) {
    const arms={desk:'M0 -24L58 0L105 -14',push:'M0 -25L46 -44L101 -40',lift:'M0 -36L43 16L87 9',
      stride:'M-66 24L-31 -30L0 -25L41 -9L71 -45',cheer:'M-85 -108L-53 -45L0 -24L48 -57L74 -126'};
    const legs=pose==='desk'?'M0 54L77 63L79 141h33M0 54L-10 139h28':pose==='stride'?'M0 54L-64 113h-23M0 54L48 75L73 130h19':'M0 54L-51 130h-19M0 54L51 130h22';
    return move(x,y,group(flip?'scale(-1 1)':'scale(1)',line('M0 -61V54',ink,16)+
      dot(0,-111,51,paper,outline(ink,13))+dot(21,-116,6,ink)+line('M17 -88l17 -6',ink,5)+
      line(legs,ink,15)+layer('reach',line(arms[pose],ink,15))+line('M-14 -47H15l-45 31',accent,12)));
  }
  if(id==='stick-summit') {
    return line('M-326 246h182v-72H12V102H168V30h158',ink,10,trace)+
      icon(266,-50,141,accent)+move([-235,-73,95][i],[116,44,-28][i],layer('stride',figure(0,0,i===2?'cheer':'stride')))+
      repeat(3,n=>dot(-271+n*49,-214,13,n<=i?accent:ink));
  }
  if(id==='stick-team') {
    return line('M-329 202H329',ink,10,trace)+figure(-190,69,i===0?'push':'lift')+
      (i?figure(190,69,'lift',true):line('M-318 -8l55 -3M-306 28h36',accent,8,trace))+
      move(0,79,layer(i===2?'hoist':'breathe',box(-97,-94,194,204,'#ffbe60',13,outline(ink,8))+icon(0,8,119,ink)))+
      (i===2?line('M0 -143v-102l-30 30m30 -30l30 30',accent,10,trace):'');
  }
  return line('M-283 205H291M-71 74H258M-53 81V201M230 81V201',ink,11)+figure(-124,58,'desk')+
    move(101,0,spin(9,box(-103,-80,206,132,paper,7,outline(ink,6))+repeat(4,n=>line(`M-68 ${n*26-52}h${n<=i?133:58}`,n<=i?accent:ink,7,trace))))+
    move(131,-180,layer('turn',icon(0,0,161,accent)))+(i===2?line('M224 -234l36 -28M239 -196h53',ink,7,trace):'');
}

const illustrations={science,tech,marker,comic,stick};
export function creatorScene(item,{i,w,h,tall,title,zh,paper}) {
  const {id,topic,symbol:asset,palette:[bg,ink,accent]}=item;
  const icon=(x,y,size,color)=>symbol(asset,x,y,size,color);
  const art=illustrations[topic]({id,i,paper:bg,ink,accent,icon});
  const tile=topic==='marker'?line('M0 43H44','#78a1ba',1.5,'opacity=".21"'):
    topic==='tech'?line('M0 44V0H44',accent,1,'opacity=".15"'):topic==='comic'?dot(5,5,2.8,ink,'opacity=".16"'):'';
  const pitch=topic==='comic'?14:44;
  const ground=topic==='science'?gradient('sky',[bg,'#081321'])+paper(paint('sky'))+
    repeat(55,n=>dot((n*151%997/997-.5)*w,(n*n*97%997/997-.5)*h,n%3+1,ink,'opacity=".4"')):
    paper(bg)+(tile?`<pattern id="tile" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse">${tile}</pattern>`+paper(paint('tile')):'');
  const width=w*(tall?.84:.41),size=Math.min(tall?104:94,h*.086);
  const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title);
  const words=cjk?Array.from(title):title.split(/\s+/u),join=cjk?'':' ';
  const split=Math.ceil(words.length/2);
  const lines=words.length>1 && fitted(title,width,size)<size*.66?[words.slice(0,split).join(join),words.slice(split).join(join)]:[title];
  const font=Math.min(...lines.map(s=>fitted(s,width,size)));
  const titleArt=lines.map((s,n)=>type(0,(n-(lines.length-1)*.5)*font*1.13+font*.34,s,font,ink,850)).join('');
  const top=-(font*lines.length*.57+36);
  const copy=move(tall?0:-w*.238,tall?-h*.263:-h*.06,layer('title',
    move(0,top,repeat(3,n=>box(n*46-64,-5,37,9,n===i?accent:ink,4,n===i?'':'opacity=".3"')))+titleArt+
    (topic==='marker'?line(`M${-width*.4} ${-top-14}q${width*.34} -18 ${width*.79} 0`,accent,9,trace):'')));
  const factor=Math.min(w*(tall?.87:.46)/700,h*(tall?.45:.67)/600);
  return ground+copy+move(tall?0:w*.231,tall?h*.089:-h*.045,scale(factor,layer('settle',art)));
}
