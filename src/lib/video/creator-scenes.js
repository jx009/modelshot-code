import {box,dot,fitted,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';
import {creatorSymbols} from './creator-symbols.js';
import {episodeArt} from './creator-episode-art.js';
import {summitScene} from './summit-scenes.js';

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
    if(i===2) return gradient('daylight',['#166ac8','#78dcff','#c1efff'])+
      box(-321,-246,642,492,paint('daylight'),25)+layer('pan',repeat(3,n=>move(n*141-118,-94+n*66,
        dot(-28,6,23,ink)+dot(0,-10,39,ink)+dot(45,3,26,ink)+box(-30,0,75,30,ink))))+
      shape('M-321 198L-133 24L-49 117L106 -4L321 176V246H-321Z','#285d8f')+
      shape('M-321 146Q-132 210 -22 178T321 140V246H-321Z','#122749')+
      repeat(3,j=>line(`M${j*103-112} 44v-142l-17 22m17 -22l18 22`,ink,5,trace));
    if(i===1) return repeat(16,n=>move(n%4*176-277,Math.floor(n/4)*136-218,
      dot(0,0,9,'#5094c9')+dot(14,8,10,'#386bae')))+
      line('M-326 0H304','#ff875b',7,trace)+dot(0,0,42,'#86d8ff')+dot(48,20,36,'#63a6ec')+
      layer('turn',repeat(7,n=>spin(51*n,line('M66 0H230l-21 -13m21 13l-21 13','#7cdeff',8,trace))));
    const colours=['#ff845a','#ffc55a','#f5ef82','#80e5bc','#7cdcff','#859fff'];
    const rays=colours.map((c,n)=>line(`M-232 -103L-45 -35L281 ${-160+n*55}`,c,7,trace)).join('');
    return dot(-232,-103,99,accent,'opacity=".14"')+layer('turn',icon(-232,-103,146,accent))+
      rays+shape('M-42 -145L-139 52H68Z',ink,'opacity=".3"')+
      shape('M-340 284Q-50 83 340 237V292H-340Z','#29789b')+
      line('M-335 273Q-50 74 335 226','#97e3ff',5,trace);
  }
  if (id==='sound-return') {
    if(i===1) return box(-300,89,600,81,'#23535a',8)+repeat(12,j=>line(`M${j*50-298} 166l48 -67`,ink,4))+
      line('M-260 -207L0 85L256 -204',accent,9,trace)+line('M0 85V-240',ink,3,'stroke-dasharray="11 12"')+
      repeat(3,j=>move(0,76,spin(-42+j*42,line('M-16 -78Q0 -68 16 -78',ink,6,trace))));
    if(i===2) return line('M-304 16H310',ink,3)+repeat(2,j=>move(j*319-176,16,
      layer('card',repeat(21,n=>{const v=(16+Math.cos((n-10)/4)*93)*(n%3+.92)/(j?2.5:1.6);
        return box(n*11-110,-v,6,v*2,j?accent:ink,3); }))))+
      line('M-180 209V168H145V209',accent,5,trace)+layer('returning',line('M-43 -178h111m-111 0l26 -26m-26 26l26 26',accent,9));
    const wave=repeat(4,n=>line(`M${n*48} ${-68-n*26}q${74+n*21} ${68+n*26} 0 ${136+n*52}`,n===3?ink:accent,10,trace));
    return box(237,-231,69,460,'#32636e',6)+repeat(8,n=>line(`M240 ${-165+n*52}l63 -54`,ink,5,'opacity=".4"'))+
      dot(-254,0,88,accent,'opacity=".11"')+icon(-254,0,116,accent)+
      move(-147,0,layer('outgoing',wave))+line('M-139 -212H213l-20 -16m20 16l-20 16',ink,5,trace);
  }
  const phase=(x,y,r,shapeIndex)=>move(x,y,dot(0,0,r,'#263857',outline('#678cb4',3))+
    (shapeIndex===2?dot(0,0,r,ink):shape(`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Q${[1.53,0,0][shapeIndex]*r} 0 0 ${-r}Z`,ink)));
  if(i===1) return repeat(6,n=>line(`M310 ${-176+n*70}H99l22 -14m-22 14l22 14`,accent,5,trace))+
    move(-98,0,layer('breathe',phase(0,0,197,1)))+repeat(6,n=>dot(-92+n*23,n*59%192-99,9+n*3,'#b0bace'));
  if(i===2) return dot(0,-60,167,'none',outline(accent,3))+dot(0,-60,75,'#369bd2')+
    shape('M-62 -88L-14 -124L5 -93L-30 -47L-9 4L-58 -22Z','#59ddad')+
    repeat(4,n=>move(0,-60,spin(90*n,pop(dot(0,-167,35,ink)))))+
    repeat(3,n=>move((n-1)*159,201,pop(phase(0,0,52,n))));
  return layer('breathe',phase(0,-38,188,0))+icon(256,-203,67,accent)+
    line('M-317 206Q-118 98 0 217Q161 121 313 204',accent,6,trace);
}

function tech({id,i,paper,ink,accent,icon}) {
  if (id==='chip-lanes') {
    const pins=repeat(4,n=>spin(n*90,repeat(5,j=>line(`M${-100+j*50} -140v-46l${(j-2)*16} -27v-59`,accent,4,trace)+dot(-132+j*66,-272,6,accent))));
    if(i===1) return repeat(3,n=>move(n*225-225,0,card(box(-87,-67,174,134,'#15423e',20,outline(accent,4))+
      type(0,19,['↵','?','✓'][n],65,ink))))+line('M-138 0H-87M87 0H138M0 67V180H227V67',accent,6,trace)+
      layer('packet',dot(0,-126,18,accent));
    if(i===2) return repeat(5,j=>move(0,j*87-178,line('M-300 0H-75',accent,5,trace)+
      pop(repeat(7,n=>box(-62+n*50,-20,42,42,n+j<5?accent:ink,5)))))+line('M-308 -225V222',ink,6);
    return pins+box(-146,-146,292,292,'#15423e',32,outline(ink,5))+box(-112,-112,224,224,paper,15)+layer('breathe',icon(0,0,211,accent));
  }
  if (id==='wifi-room') {
    if(i===1) return box(-215,-219,430,446,'#7f5243',12,outline(ink,6))+box(-189,-184,374,367,paper)+
      move(15,-82,icon(0,0,138,accent))+line('M-180 35H181',ink,8)+
      layer('card',shape('M-215 -219L-24 -172V178L-215 226Z','#d8945d',outline(ink,6))+dot(-52,12,12,ink))+
      line('M-290 -232L283 228M289 -242L-288 225','#ff785d',18,trace);
    if(i===0) return icon(-250,10,133,accent)+box(-65,-221,73,442,'#535876',7)+
      repeat(7,n=>line(`M-63 ${n*60-191}h66`,ink,4))+
      repeat(3,n=>move(-172+n*32,0,line('M0 -85Q69 0 0 85',accent,9,trace)))+
      layer('outgoing',line('M55 -43Q77 0 55 43',ink,5))+box(160,-119,134,238,paper,16,outline(ink,6))+
      repeat(3,n=>box(194+n*25,33-n*24,16,n*24+20,n?'#525675':accent,3));
    const x=33,y=24;
    return box(-322,-241,644,482,'#233257',13,outline(ink,7))+
      repeat(4,n=>dot(x,y,40+n*43,'none',`${outline(accent,5)} ${trace} opacity="${1-n*.2}"`))+
      line('M-80 -237V-19M-80 108V237M-80 -52H52M182 -52H322M138 238V98',ink,12)+
      move(x,y,pop(dot(0,0,54,paper)+icon(0,0,79,accent)))+box(198,67,63,111,paper,14,outline(ink,4))+
      repeat(3,n=>box(210+n*15,141-13*n,9,12+n*13,accent,2));
  }
  if(i===1) return line('M-272 -219L15 -37L293 5M-272 219L15 37L293 -5',accent,7,trace)+
    box(-17,-240,34,205,ink,10)+box(-17,35,34,205,ink,10)+box(292,-178,20,356,'#677383',6)+
    layer('breathe',dot(301,0,23,accent));
  if(i===2) return repeat(2,j=>move(j*320-160,0,box(-145,-201,290,402,j?'#f4c47f':'#39373d',16)+
    dot(-51,-92,43,j?ink:'#897469')+shape('M-145 95L-69 -20L-7 80L70 14L145 98V201H-145Z',j?'#995038':paper)+
    pop(type(0,165,j?'f/2':'f/8',46,ink))));
  return dot(0,0,285,'#30373e',outline('#75828d',4))+repeat(60,n=>spin(n*6,line(`M0 -269v${n%5?10:23}`,n%5?ink:accent,4)))+
    dot(0,0,220,paper,outline(ink,4))+layer('turn',icon(0,0,424,ink))+
    layer('breathe',dot(0,0,72,accent))+dot(-14,-12,11,ink,'opacity=".72"');
}

function marker({id,i,ink,accent,icon}) {
  const inkLine=(d,c=ink)=>line(d,c,8,trace);
  const note=(x,y,n)=>move(x,y,spin(n%2?5:-4,card(box(-65,-51,130,102,['#ffdf75','#aee9d1','#ffae91','#d7d6ff'][n],3)+inkLine('M-43 -14h83M-43 12h49'))));
  if(id==='priority-map') {
    if(i===2) return move(0,0,scale(2.9,note(0,0,1)))+inkLine('M-255 76C-414 -194 51 -274 247 -122S139 249 -151 197',accent)+
      pop(dot(151,102,84,accent)+line('M109 99l32 31l54 -61','#fff',14,trace));
    return (i?inkLine('M-309 0H308l-24 -16M0 258V-247l-16 24'):'')+
      repeat(4,n=>note(i?(n%2?138:-138):(n-1.5)*117,i?(n>1?119:-119):n%2?54:-54,n))+
      (i?'':icon(247,-202,80,accent));
  }
  if(id==='decision-tree') {
    if(!i) return repeat(3,j=>move(j%2?69:-71,j*166-163,card(
      box(-212,-67,424,133,j%2?'#dcebe3':'#ffe07d',36,outline(ink,5))+
      (j===1?icon(-144,0,81,ink):type(-144,22,'?',69,ink))+inkLine('M-74 -14H140M-74 23H46'))));
    if(i===2) return box(-273,-173,546,336,'#fff',21,outline(ink,8))+
      pop(shape('M-50 -102L108 -3L-50 94Z',accent))+inkLine('M-143 212H153')+
      move(243,159,card(dot(0,0,71,'#ffe07d')+inkLine('M-34 -6l26 32l43 -55')));
    return box(-99,-240,198,130,'#ffe07d',17,outline(ink,6))+icon(0,-176,95,ink)+
      inkLine('M0 -108V-30L-188 -21V67l-17 -21m17 21l17 -22')+
      inkLine('M4 -30H188L193 67l-17 -20m17 20l12 -18',accent)+note(-188,159,0)+note(190,157,1)+
      inkLine('M-240 113l101 96m-3 -99l-99 101','#e94b31');
  }
  if(!i) return spin(-13,box(-218,-120,436,321,'#fac677',18,outline(ink,8))+
    box(-206,125,420,58,'#fff',18,outline(ink,6))+line('M-170 154H168',ink,3)+
    line('M-168 -106V116',ink,6)+layer('breathe',icon(10,0,164,ink)));
  if(i===2) return repeat(2,n=>move(n?202:-202,122,pop(dot(0,-50,69,n?'#9cdac3':'#ffdf75',outline(ink,6))+
    dot(n?-27:27,-55,6,ink)+inkLine('M-94 99Q0 -95 94 99'))))+
    card(box(-152,-238,304,201,'#fff',61,outline(ink,6))+inkLine('M-98 -43L-157 20L-41 -35')+
      line('M-50 -134l42 42l70 -82',accent,14,trace));
  const book=shape('M-285 63Q-122 26 0 91Q128 23 285 63V230Q110 204 0 260Q-143 215 -285 230Z','#ffebba',outline(ink,6))+
    inkLine('M0 95V253')+repeat(3,n=>inkLine(`M-241 ${100+n*39}q104 -16 179 17M62 ${117+n*39}q83 -34 177 -18`));
  return book+move(0,-102,layer('breathe',dot(0,0,122,'#ffe783')+icon(0,0,189,ink)))+
    inkLine('M-115 -196C-233 -89 -76 111 83 26S117 -291 -98 -212',accent)+type(198,-99,'?',118,accent);
}

function comic({id,i,ink,accent,icon}) {
  const frame=(x,y,w,h,fill)=>box(x,y,w,h,fill,4,outline(ink,10));
  const asleep=id==='snooze-loop' && i<2;
  const surprised=(id==='snooze-loop' && i===2) || (id==='rain-date' && i===1);
  const face=dot(0,0,86,'#fff0ce',outline(ink,9))+
    shape('M-87 -12Q-88 -103 -4 -94Q52 -96 79 -44L52 -52L70 -20L12 -52L-14 -26L-19 -50Z',ink)+
    (asleep?line('M-49 4h23M12 4h23',ink,8):dot(-35,0,9,ink)+dot(24,0,9,ink))+
    (surprised?dot(0,38,17,ink):line(i===2 && id==='cold-brew'?'M-26 46Q-4 19 21 46':'M-26 32Q-4 57 21 32',ink,7));
  const white='#fffceb';
  const bursts=repeat(16,n=>spin(n*22.5,shape('M-11 -205L0 -107L11 -205Z',ink,'opacity=".8"')));
  if(!i) return frame(-325,-259,387,518,white)+frame(84,-259,241,518,accent)+
    move(-135,-25,scale(.86,bursts)+layer('breathe',icon(0,0,213,ink)))+move(204,17,pop(face))+
    move(206,-152,spin(-7,pop(type(0,24,asleep?'Z z':'!',67,ink,900))))+
    (asleep?type(-131,189,'07:00',61,ink):'');
  if(id==='cold-brew') {
    if(i===1)return spin(-9,frame(-138,-222,276,444,ink)+frame(-116,-188,232,353,white)+
      repeat(4,n=>move(n%2?81:-82,n*88-136,card(frame(-185,-34,370,68,n%2?accent:'#bfe5e9')+
      repeat(3,k=>dot(k*29-28,0,8,ink))))));
    return frame(-314,-213,628,425,'#a0e0f7')+
      move(-105,0,dot(0,0,171,white,outline(ink,9))+dot(0,0,143,'#774735')+
      repeat(3,n=>spin(120*n,move(0,-71,pop(box(-34,-32,68,64,'#b1edff',13,outline(ink,6)))))))+
      move(182,19,pop(face))+type(196,-112,'…',82,ink);
  }
  if(id==='snooze-loop') {
    if(i===1) return frame(-300,-174,600,368,white)+move(-107,-42,spin(-68,face))+
      layer('breathe',shape('M-293 17Q-53 -142 294 -61V187H-293Z',accent,outline(ink,8)))+
      type(97,115,'07:05',83,ink,900);
    return move(-89,0,bursts+scale(1.26,pop(face)))+move(204,-16,spin(11,
      frame(-88,-169,176,338,white)+type(0,-62,'09:00',48,ink,900)+pop(dot(0,84,48,'#1ca586')+
        line('M-23 61q0 41 44 45',white,17))))+type(70,-178,'?!',94,ink);
  }
  const drops=repeat(35,n=>line(`M${n*77%634-299} ${n*137%448-220}l-28 68`,ink,4,trace));
  if(i===1) return frame(-293,-246,300,492,white)+move(-127,92,face)+
    layer('card',shape('M-325 -101V-238H34L88 -101Z',accent,outline(ink,9)))+drops+type(134,-69,'?!',111,ink);
  return drops+layer('card',shape('M-314 -33Q0 -456 314 -33Q188 -83 90 -23Q0 -94 -92 -23Q-196 -91 -314 -33Z',accent,outline(ink,8))+
    line('M0 -28V189q0 45 -46 19',ink,11))+move(-109,94,pop(face))+move(109,101,pop(face));
}

function stick({id,i,paper,ink,accent,icon}) {
  function figure(x,y,pose,flip=false) {
    const arms={desk:'M0 -24L58 0L105 -14',push:'M0 -25L46 -44L101 -40',lift:'M0 -36L43 16L87 56',
      stride:'M-66 24L-31 -30L0 -25L41 -9L71 -45'};
    const legs=pose==='desk'?'M0 54L77 63L79 141h33M0 54L-10 139h28':pose==='stride'?'M0 54L-64 113h-23M0 54L48 75L73 130h19':'M0 54L-51 130h-19M0 54L51 130h22';
    return move(x,y,group(flip?'scale(-1 1)':'scale(1)',line('M0 -61V54',ink,16)+
      dot(0,-111,51,paper,outline(ink,13))+dot(21,-116,6,ink)+line('M17 -88l17 -6',ink,5)+
      line(legs,ink,15)+layer(pose==='lift'?'carry':'reach',line(arms[pose],ink,15))+line('M-14 -47H15l-45 31',accent,12)));
  }
  if(id==='stick-team') {
    if(i===1) return line('M-311 166H311',ink,7)+move(0,49,box(-92,-51,184,164,'#ffbe60',9,outline(ink,7))+icon(0,10,96,ink))+
      move(-212,59,layer('arriveLeft',scale(.77,figure(0,0,'stride'))))+
      move(212,59,layer('arriveRight',scale(.77,figure(0,0,'stride',true))))+
      line('M-91 -135H106M-91 -135l35 -33m-35 33l35 33M106 -135l-35 -33m35 33l-35 33',accent,6,trace);
    if(i===2)return line('M-321 216H321',ink,8)+
      move(-199,82,figure(0,0,'lift'))+move(199,82,figure(0,0,'lift',true))+
      layer('hoist',box(-110,-50,220,214,'#ffbe60',13,outline(ink,8))+icon(0,57,140,ink))+
      pop(line('M0 -130V-244l-34 34m34 -34l34 34',accent,10,trace));
    return line('M-329 202H329',ink,10,trace)+figure(-190,69,'push')+
      line('M-318 -8l55 -3M-306 28h36',accent,8,trace)+
      move(0,99,box(-97,-94,194,194,'#ffbe60',13,outline(ink,8))+icon(0,8,119,ink));
  }
  if(i===1) return layer('breathe',icon(-86,-18,396,ink))+box(-241,-52,309,102,paper)+type(-87,27,'02:00',84,accent,900)+
    spin(13,card(box(84,-14,198,240,'#ffe68b',7,outline(ink,6))+line('M116 48H249',ink,8,trace)));
  if(i===2) return spin(-7,box(-232,-212,460,429,'#fff6db',16,outline(ink,8))+
    repeat(7,j=>line(`M-169 ${j*48-139}h${310-j*29%123}`,j===0?accent:ink,8,trace))+
    layer('reach',shape('M88 125L223 -145L286 -118L131 151L78 177Z',accent,outline(ink,6))));
  return line('M-283 205H291M-71 74H258M-53 81V201M230 81V201',ink,11)+figure(-124,58,'desk')+
    move(101,0,spin(9,box(-103,-80,206,132,paper,7,outline(ink,6))+repeat(4,n=>line(`M-68 ${n*26-52}h${n<=i?133:58}`,n<=i?accent:ink,7,trace))))+
    move(131,-180,layer('turn',icon(0,0,161,accent)));
}

const illustrations={science,tech,marker,comic,stick};
export function creatorScene(item,{i,w,h,tall,title,zh,paper}) {
  const {id,topic,symbol:asset,palette:[bg,ink,accent]}=item;
  const icon=(x,y,size,color)=>symbol(asset,x,y,size,color);
  if(id==='stick-summit') return summitScene({i,w,h,tall,title,icon});
  const illustrate=item.episode?episodeArt:illustrations[topic];
  const art=illustrate({id,topic,i,paper:bg,ink,accent,icon,zh});
  const tile=topic==='marker'?line('M0 43H44','#78a1ba',1.5,'opacity=".21"'):
    topic==='tech'?line('M0 44V0H44',accent,1,'opacity=".15"'):topic==='comic'?dot(5,5,2.8,ink,'opacity=".16"'):'';
  const pitch=topic==='comic'?14:44;
  const ground=topic==='science'?gradient('sky',[bg,'#081321'])+paper(paint('sky'))+
    repeat(55,n=>dot((n*151%997/997-.5)*w,(n*n*97%997/997-.5)*h,n%3+1,ink,'opacity=".4"')):
    paper(bg)+(tile?`<pattern id="tile" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse">${tile}</pattern>`+paper(paint('tile')):'');
  const middle=i===1,side=i===2?-1:1;
  const strip=topic==='comic',journal=topic==='travel',focus=topic==='camera';
  const filmGate=focus?repeat(4,n=>move((n%2?1:-1)*w*.445,(n<2?-1:1)*h*.422,
    group(`scale(${n%2?-1:1} ${n<2?1:-1})`,line('M0 67V0H67',ink,4,'opacity=".51"')))):'';
  const rays=strip && middle?layer('turn',repeat(28,j=>spin(360*j/28,shape('M0 -285L-59 -1260H59Z',ink,'opacity=".12"')))):'';
  const binding=journal?repeat(14,n=>move(-w*.467,h*(n/15-.435),dot(0,0,7,ink,'opacity=".4"')+
    line('M-47 0H1',ink,4,'opacity=".6"'))):'';
  const width=w*(tall?.766:middle?.65:.368),size=Math.min(tall?102:middle?68:96,h*.083);
  const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title);
  const words=cjk?Array.from(title):title.split(/\s+/u),join=cjk?'':' ';
  const split=Math.ceil(words.length/2);
  const lines=words.length>1 && fitted(title,width,size)<size*.66?[words.slice(0,split).join(join),words.slice(split).join(join)]:[title];
  const font=Math.min(...lines.map(s=>fitted(s,width,size)));
  const titleArt=lines.map((s,n)=>type(0,(n-(lines.length-1)*.5)*font*1.13+font*.34,s,font,ink,850)).join('');
  const pad=font*lines.length*.57+21;
  const textX=tall?(journal?18:0):middle?0:-w*.248*side;
  const textY=tall?(middle?h*.239:-h*.291):middle?-h*.365:-h*.076;
  const labelWidth=Math.min(width+51,Math.max(180,font*Math.max(...lines.map(s=>Array.from(s).length))+66));
  const backing=strip?box(-labelWidth/2+13,13-pad,labelWidth,2*pad,ink,6)+
    box(-labelWidth/2,-pad,labelWidth,2*pad,'#fffbea',6,outline(ink,6)):
    topic==='marker'?line(`M${-width*.38} ${pad}q${width*.34} -18 ${width*.75} 0`,accent,9,trace):
    journal?line(`M${-labelWidth*.37} ${pad}l${labelWidth*.75} -9`,accent,7,trace):'';
  const copy=move(textX,textY,spin(strip?(middle?3:-3):0,layer('title',backing+titleArt)));
  // Reserve the caption strip independently of the title, also on square frames.
  const factor=Math.min(w*(tall?(middle?.9:.85):middle?.76:.456)/700,h*(tall?.446:middle?.55:.68)/600);
  const x=tall?(journal?20:0):middle?0:w*.235*side;
  const y=tall?(middle?-h*.121:h*.039):middle?h*.023:-h*.055;
  const subject=move(x,y,scale(factor,layer('settle',art)));
  const ambient=topic==='tech'||topic==='ai'||topic==='camera'?move(x,y,
    gradient('accentGlow',[accent,null],'radial')+dot(0,0,Math.min(w*.5,h*.49),paint('accentGlow'),'opacity=".16"')):'';
  if(id==='match-cut') {
    // The cup and wheel must share their centre and radius across the cut.
    return ground+filmGate+move(0,tall?h*.04:h*.014,scale(Math.min(w*.84/700,h*.6/600),art))+
      move(0,tall?-h*.301:-h*.367,layer('title',titleArt));
  }
  return ground+filmGate+binding+rays+ambient+subject+copy;
}
