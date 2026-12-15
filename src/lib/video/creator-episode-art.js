import {box,dot,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';

// One 700 × 600 drawing surface per shot. Motion always lives inside placement
// groups so that keyframes never replace a scale, flip or rotation from the art.
const trace='class="trace" pathLength="1" stroke-dasharray="1"';
const stroke=(ink,w=6)=>`stroke="${ink}" stroke-width="${w}" stroke-linejoin="round"`;
const turn=(angle,art)=>group(`rotate(${angle})`,art);
const pop=art=>layer('pop',art);
const draw=(path,ink,width=8)=>line(path,ink,width,trace);
const tint=amount=>`opacity="${amount}"`;
const check=(x,y,c)=>move(x,y,draw('M-27 -4l20 23L31 -22',c,11));
const rays=(n,r,length,c,w=5)=>repeat(n,j=>turn(360*j/n,line(`M0 -${r}v-${length}`,c,w)));
const wave=(x,y,n,c)=>move(x,y,repeat(n,j=>{
  const height=10+(j*29%39);
  return box(j*13,-height,8,height*2,c,4);
}));
const rules=(x,y,count,ink)=>move(x,y,repeat(count,j=>draw(`M0 ${j*41}h${j===count-1?124:213}`,ink,10)));
const ridge=(high,low)=>shape('M-303 141L-144 -90L-80 -34L37 -182L220 34L303 -27V196H-303Z',high)+
  shape('M-303 172L-60 23L68 97L176 -1L303 93V196H-303Z',low)+
  shape('M-17 -114L37 -182L100 -107L50 -130L32 -111L18 -129Z','#fff7e6');

function explain({id,i,ink,accent,paper}) {
  if(id==='rain-loop') {
    const cloud=dot(-62,-111,48,ink)+dot(0,-139,68,ink)+dot(71,-102,41,ink)+box(-67,-115,139,54,ink);
    if(!i) return move(-200,-141,layer('turn',rays(12,64,23,accent,8))+dot(0,0,46,accent))+
      ridge('#387c8f','#175763')+shape('M-303 159Q-152 192 0 165T303 172V245H-303Z','#63cee6')+
      repeat(3,j=>move(-258+j*43,119,layer('rise',draw('M0 0q-34 -47 0 -90t0 -79l-17 25m17 -25l15 24',ink,6))));
    if(i===1) return group('scale(2.5)',move(0,127,layer('breathe',cloud)))+
      repeat(19,j=>move((j*83%423)-209,j*41%145-51,layer('rain',dot(0,0,j%4*4+7,'#278cb9'))));
    return repeat(33,j=>move(j*63%611-307,j*41%275-251,layer('rain',line('M0 0l-14 41','#a7eaff',6))))+
      shape('M-310 86Q-172 53 0 89T310 73V245H-310Z','#2481a3')+
      repeat(5,j=>move(-240+j*125,122+j*47%110,group('scale(1 .28)',layer('ripple',dot(0,0,54,'none',stroke(ink,7))))));
  }
  if(id==='bent-straw') {
    if(i===1) return box(-305,0,610,229,'#60d8ed',10,tint(.41))+line('M-305 0H305',ink,5)+
      line('M0 -245V229',ink,3,'stroke-dasharray="12 9"')+
      draw('M-155 200L0 0L287 -128m-51 -6l51 6l-24 41','#ffda7e',10)+
      draw('M0 -132A132 132 0 0 1 121 -55M0 132A132 132 0 0 1 -82 104',accent,7);
    if(i===2) return move(-179,104,group('scale(.59)',box(-184,-2,368,214,'#60d8ed',20,tint(.55))+
      line('M-186 -145V186q0 32 32 32H154q32 0 32 -32V-145',ink,10)))+
      layer('rise',line('M-17 197L179 -220',accent,29))+pop(dot(212,80,65,'#247466')+check(212,80,ink));
    return box(-184,-2,368,214,'#60d8ed',20,tint(.55))+line('M-186 -145V186q0 32 32 32H154q32 0 32 -32V-145',ink,10)+
      draw('M-186 0H186',ink,5)+line('M103 -223L-22 0L-128 104',accent,22)+dot(-22,0,52,'none',stroke(ink,3));
  }
  if(i===1) return dot(0,0,224,'#438bb1')+shape('M0 -224A224 224 0 0 1 0 224Z','#203858')+
    line('M0 -246V246',ink,4,'stroke-dasharray="8 15"')+
    draw('M-173 0H170l-27 -26m27 26l-27 26',ink,6)+layer('cityCross',dot(0,0,28,accent,stroke(ink,5)));
  if(i===2) return layer('rise',dot(79,-123,99,ink)+dot(125,-148,87,paper))+
    repeat(8,j=>move(-266+j*76,228,box(-36,-179-j*37%173,72,179+j*37%173,j%2?'#23436a':'#305b83')+
    layer('windows',repeat(8,k=>box(k%2*27-21,-139+Math.floor(k/2)*34,16,16,accent)))))+line('M-311 230H313',ink,6);
  return move(-253,-106,layer('turn',rays(12,58,18,accent,6))+dot(0,0,46,accent))+
    repeat(3,j=>draw(`M-161 ${-171+j*64}h70`,accent,5))+
    move(96,-62,dot(0,0,179,'#478ec1')+shape('M0 -179A179 179 0 0 1 0 179Z','#1e3050')+
      line('M0 -179Q-155 0 0 179Q155 0 0 -179M-179 0H179',ink,4,tint(.46))+
      turn(-60,layer('orbitCity',dot(0,-143,18,accent,stroke(ink,4)))));
}

function devices({id,i,ink,accent,paper}) {
  const bezel=box(-313,-213,626,420,paper,28,stroke(ink,8))+line('M0 208V260M-114 260H114',ink,12);
  if(id==='refresh-rate') {
    const dots=(y,n)=>move(0,y,draw('M-247 0H249',ink,3)+repeat(n,k=>dot(-239+k*478/(n-1),0,20,accent,tint(.15+.72*k/n))));
    if(!i) return bezel+dots(-16,4)+move(0,-16,layer('sweep',dot(0,0,25,ink,stroke(accent,6))));
    if(i===1) return dots(-110,4)+dots(110,10)+layer('sweep',line('M0 -180V172',ink,4))+
      draw('M-241 -200v-23h480v23M-241 202v23h480v-23',ink,5);
    return repeat(6,j=>move((j%3-1)*215,j<3?-99:99,layer('card',box(-101,-72,202,144,'#24556a',8,stroke(ink,3))+
      dot((Math.floor(j/2)-1)*59,0,27,accent)+line('M-82 48H82',ink,3))));
  }
  if(id==='noise-mix') {
    const signal='M-288 0q36 -136 72 0t72 0t72 0t72 0t72 0t72 0t72 0t72 0';
    if(!i) return line('M-287 0H287',ink,3)+draw(signal,accent,11)+layer('sweep',line('M0 -149V149',ink,3));
    if(i===1) return move(0,-117,draw(signal,accent,11))+move(0,117,group('scale(1 -1)',draw(signal,ink,8)))+
      draw('M36 -38V38m-15 -18l15 18l15 -18',ink,5);
    return layer('convergeUp',draw(signal,ink,7))+layer('convergeDown',draw(signal,accent,7))+
      layer('resolve',box(-314,-80,628,160,paper,9)+draw('M-291 0H291','#ffb06a',10)+pop(type(0,181,'0',110,ink)));
  }
  const rgb=['#ff5043','#69dd91','#559dff'];
  const heart=['0110110','1111111','1111111','0111110','0011100','0001000'];
  if(!i)return layer('breathe',heart.map((row,y)=>Array.from(row,(cell,x)=>box(x*80-278,y*80-231,74,74,cell==='1'?accent:'#283443',7)).join('')).join(''));
  if(i===1) return repeat(3,j=>move((j-1)*176,0,pop(box(-80,-187,160,374,rgb[j],16)+type(0,24,'RGB'[j],72,paper))));
  return repeat(3,j=>move(-226,j*170-170,dot(0,0,62,rgb[j])+draw(`M66 0L268 ${170-j*170}`,rgb[j],11)))+
    layer('resolve',dot(144,0,137,'#ff8157',stroke(ink,6)));
}

function board({id,i,ink,accent}) {
  if(id==='opening-hook') {
    if(i===1)return repeat(3,n=>move((n-1)*192,n%2?-49:49,pop(dot(0,0,88,n%2?accent:'#ffdb91')+
      type(0,42,'?',124,n%2?'#fff':ink,900))));
    if(i===2)return box(-263,-181,526,362,ink,21)+box(-239,-159,478,268,'#8dc5b3',12)+
      shape('M-239 80L-98 -108L52 80L183 -44L239 85V108H-239Z','#195c56')+
      pop(dot(0,-20,73,accent)+shape('M-18 -53L32 -20L-18 14Z','#fff'))+draw('M-189 147H195','#fff',8);
    return box(-270,-192,540,319,'#fffef5',50,stroke(ink,9))+
      shape('M-167 116l-47 100L-63 116','#fffef5')+line('M-172 130l-42 86l141 -84',ink,8)+
      move(-123,-88,rules(0,0,4,ink)+draw('M-51 151L268 -16',accent,16));
  }
  if(id==='time-box') {
    if(i===1)return repeat(4,n=>move(0,n*112-168,box(-285,-45,570,90,'#fff',9,stroke(ink,4))+
      (n===2?draw('M-183 0H179',accent,6):layer('card',box(-266,-32,[321,178,0,423][n],64,n===1?'#ffae84':'#ffe191',6)))));
    if(i===2)return turn(-8,box(-156,-204,312,408,'#fff',8,stroke(ink,6))+rules(-103,-124,6,ink))+
      turn(32,layer('reach',shape('M122 -213h58V88l-29 64l-29 -64Z',accent,stroke(ink,5))))+
      pop(dot(-176,125,67,accent)+check(-176,125,'#fff'));
    const slot=[2,6,8,10,13,16,17,19];
    return box(-288,-215,576,439,'#fffef8',22,stroke(ink,8))+line('M-285 -140H283M-171 -246V-183M171 -246V-183',ink,12)+
      repeat(20,j=>move(j%5*112-224,Math.floor(j/5)*88-94,box(-51,-39,102,78,'#e0eae4',7)))+
      slot.map((n,j)=>move(n%5*112-224,Math.floor(n/5)*88-94,pop(box(-48,-36,96,72,j%2?'#ffe191':'#ffae84',8)))).join('');
  }
  if(!i) return box(-298,-189,596,378,'#33546c',22,stroke(ink,8))+
    dot(-56,-48,88,'#ffda81')+shape('M-296 48L-140 -73L21 53L190 -86L296 31V186H-296Z','#377873')+
    layer('card',box(-241,64,482,77,ink,12)+line('M-192 104H-7M19 104H196','#fff',12))+
    pop(dot(196,-99,69,'#fff')+line('M167 -121l58 53m0 -53l-58 53',accent,12));
  if(i===1) return line('M-236 81V0a236 236 0 1 1 472 0V81',ink,27)+
    repeat(2,n=>box(n?157:-263,7,106,201,accent,43,stroke(ink,6)))+layer('breathe',wave(-109,93,17,ink));
  return turn(-9,box(-253,-173,404,278,'#8bc3ab',16,stroke(ink,6))+dot(-108,-76,59,'#ffdb75')+
    shape('M-249 80L-52 -104L146 78V101H-249Z','#085e60'))+
    pop(dot(105,51,123,'#fff',stroke(ink,10))+line('M201 143L286 227',ink,26)+type(105,85,'Aa',101,accent));

}

function panels({id,i,ink,accent}) {
  const white='#fffbea';
  const pane=(x,y,w,h,c)=>box(x,y,w,h,c,7,stroke(ink,11));
  const cat=move(0,-12,shape('M-76 -5L-79 -97L-34 -63Q0 -78 36 -61L78 -96L73 9Q67 79 0 76Q-63 75 -76 -5Z','#ffb950',stroke(ink,8))+
    shape('M-66 -75L-46 -57L-64 -46ZM65 -75L46 -57L63 -46Z','#f37e6c')+
    line('M-15 -63l3 15M0 -66v19M16 -63l-3 15','#bc6129',6)+
    dot(-34,-4,12,ink)+dot(34,-4,12,ink)+dot(-38,-8,4,white)+dot(30,-8,4,white)+
    line('M-58 12L-96 4M-57 24L-91 35M57 12L96 4M57 24L91 35',ink,4)+
    layer('meow',dot(0,27,11,ink)+dot(0,33,6,'#ff9089'))+
    shape('M-8 12H8L0 20Z',ink));
  const burst=repeat(14,j=>turn(j*360/14,shape('M-8 -221L0 -131L8 -221Z',ink)));
  if(id==='box-comic') {
    if(i===1)return turn(-12,pane(-182,-153,364,306,'#b76c44')+
      shape('M-182 -153L-274 -227H275L182 -153ZM-182 153L-260 227H258L182 153ZM-182 -153L-286 -98V168L-182 153ZM182 -153L286 -98V168L182 153Z',accent,stroke(ink,9))+
      layer('rise',pane(-100,-89,200,178,white)+line('M-98 0H98M0 -89V89',ink,14)));
    if(i===2)return burst+group('scale(1.84)',layer('card',cat))+pane(-223,59,446,163,'#d4853c')+
      pop(type(237,-139,'!!',91,ink));
    return pane(-313,-246,626,490,white)+burst+pane(-126,1,252,147,'#e5934a')+
      pane(-126,-74,252,76,accent)+box(-26,5,52,59,'#fff1b4')+pop(type(212,-112,'?',95,ink));
  }
  if(id==='cat-call') {
    if(!i) return repeat(4,j=>move(j%2?164:-164,j<2?-123:123,pane(-151,-108,302,216,j%3?white:'#b4e4df')+
      layer('joinCall',shape('M-96 100Q0 -22 96 100Z',['#e65f35','#5a87c6','#ffb950',ink][j],stroke(ink,6))+
      dot(0,-19,61,j%2?'#f4c795':'#ffe5ba',stroke(ink,6))+
      shape(j%2?'M-63 -31Q-58 -103 19 -85L72 -54L38 -36L6 -53L-48 -25Z':'M-63 -12Q-89 -104 12 -84Q74 -95 62 -15L7 -67L-37 -43Z',ink)+
      line(j===1?'M-24 -15h10M14 -15h10':'M-21 -20v5M19 -20v5',ink,8)+line('M-13 8Q0 19 14 8',ink,5))+
      move(-113,68,dot(0,0,23,'#dc4832')+line('M-8 -9L8 9',white,5))));
    if(i===1)return pane(-299,-34,598,226,white)+repeat(21,j=>pane(j%7*79-272,Math.floor(j/7)*65-15,66,51,j===10?accent:'#dbd6cf'))+
      layer('paw',pane(-69,-221,138,249,'#ffb950')+dot(0,31,96,'#ffb950',stroke(ink,8))+
        repeat(3,j=>line(`M${j*44-43} 84v27`,ink,6)))+draw('M104 37l101 -15M106 77l81 38',ink,11);
    return pane(-293,-221,586,452,accent)+move(0,-28,group('scale(1.78)',pop(cat)))+
      layer('card',pane(-165,103,330,95,white)+repeat(19,n=>move(n*13-119,150,layer('voiceBar',box(-4,-29,8,58,ink,4)))))+
      draw('M-176 -69l-51 -24m54 63l-65 5M176 -69l51 -24m-54 63l65 5',ink,9);
  }
  if(i===1) return pane(-205,-205,410,410,white)+dot(0,0,150,accent,stroke(ink,8))+
    line('M-57 -34v68M57 -34v68',ink,24)+layer('turn',rays(12,221,59,ink,9));
  if(i===2) return line('M-85 -94v-42a85 80 0 0 1 170 0v42',ink,17)+
    pane(-192,-103,384,321,white)+pane(-153,62,306,120,accent)+line('M-147 61H148',ink,15)+
    pop(type(0,24,'?',137,ink))+draw('M191 -126l62 -71M221 -83l83 -29',ink);
  return pane(-313,-225,383,450,white)+pane(94,-225,219,450,accent)+
    move(-122,0,turn(-11,box(-97,-160,194,320,'#27314a',23,stroke(ink,8))+box(-77,-132,154,253,white,13)+
      layer('breathe',type(0,21,'1%',75,'#c13f25',900))+dot(0,140,10,white)))+move(202,0,pop(type(0,55,'!',183,ink,900)));
}

function people({id,i,ink,accent,paper}) {
  const person=(x,y,flip=false)=>move(x,y,group(flip?'scale(-1 1)':'scale(1)',dot(0,-175,39,paper,stroke(ink,10))+
    dot(17,-181,5,ink)+line('M0 -134V-64L-43 -5h-19M0 -64L39 -45L53 -4h18',ink,12)+
    layer('reach',line('M-47 -69L-20 -107L0 -105L40 -89L57 -113',ink,12))+line('M-9 -126h21l-33 20',accent,9)));
  if(id==='stick-balance') {
    if(i===1)return move(0,81,turn(-7,line('M-316 0H293',ink,17)+move(-151,-13,layer('shuffle',person(0,0)))))+
      shape('M36 69L-21 197H92Z',accent)+draw('M-259 196H-84l-26 -19m26 19l-26 19',ink);
    if(i===2)return shape('M0 87L-72 209H72Z',accent)+line('M-292 88H292',ink,16)+
      person(-121,80)+person(216,80,true)+line('M-283 212H283',ink)+
      pop(dot(7,-162,72,accent)+check(7,-162,paper));
    return line('M-319 158H319',ink,8)+shape('M0 34L-67 156H67Z',accent)+
      move(0,34,turn(-14,line('M-295 0H295',ink,16)+person(-216,-8)+person(216,-8,true)))+dot(0,34,13,paper);
  }
  if(id==='stick-detour') {
    if(i===1)return dot(0,0,142,'#87d2f3',stroke(ink,6))+
      repeat(11,j=>turn((j-5)*17,layer('prints',box(-15,-231+j%2*29,34,17,ink,8)+box(-26,-231+j%2*29,7,17,ink,3))));
    if(i===2)return line('M-315 121H308M121 121V-213',ink,9)+shape('M118 -210H272L210 -147L272 -73H118Z',accent)+
      move(-133,114,group('scale(1.46)',layer('stride',person(0,0))))+pop(rays(8,123,35,accent));
    return move(70,74,group('scale(1.52 .51)',dot(0,0,138,'#87d2f3',stroke(ink,6))))+
      move(-224,71,layer('stride',person(0,0)))+pop(type(-119,-129,'?',107,accent));
  }
  if(i===1)return repeat(4,j=>move((j-1.5)*131,27,turn(j*27-40,layer('card',box(-53,-53,106,106,accent,8,stroke(ink,6))))))+
    draw('M-108 -135H-305l37 -24m-37 24l37 24M105 -135H305l-37 -24m37 24l-37 24',ink);
  return line('M-322 161H322',ink,8)+repeat(4,j=>move(i?(j-1.5)*101:0,i?117:117-j*84,pop(box(-47,-40,94,80,accent,8,stroke(ink,4)))))+
    move(i?243:-189,154,layer(i?'leap':'stride',person(0,0)))+(i?draw('M-229 21Q-145 -252 160 -101l-41 14m41 -14l-13 -43',ink):'');
}

function creative({id,i,accent,ink,paper}) {
  const panel=box(-304,-211,608,422,paper,25,stroke(ink,4));
  const water=box(-297,21,594,182,'#2a7486',19)+repeat(5,j=>draw(`M${-263+75*j} ${69+j*26}h${164-j*15}`,ink,4));
  if(id==='prompt-stack') {
    const boat=shape('M-228 -63L-142 64H116L224 -62L42 -9L-35 -142L-122 -26Z','#ff7939')+
      shape('M-35 -142L-22 -6L-122 -26Z','#ffcf85')+shape('M-228 -63L-34 -5L-142 64Z','#f99d5d')+shape('M-34 -5L116 64L224 -62Z','#dc4927');
    if(!i) return panel+layer('breathe',boat);
    if(i===1) return ridge('#497479','#376568')+water+move(31,48,group('scale(.56)',layer('pan',boat)));
    return gradient('light',['#f8bf67','#30343e'],'diagonal')+box(-302,-226,604,452,paint('light'),8)+
      dot(-161,-119,62,'#fff4ce')+water+move(48,41,layer('rise',boat))+
      shape('M-248 -191L174 -4L122 98Z','#ffeda6',tint(.3))+draw('M13 -95L27 36L-85 96','#fffaba',6);
  }
  if(id==='story-panels')return panel+(i===0?box(-139,-51,278,202,ink,5)+shape('M-199 -51L0 -178L199 -51Z',accent)+box(-45,10,90,141,paper):
    i===1?box(-142,-201,280,402,'#865a44')+layer('turn',dot(-36,0,68,accent)+line('M-33 0H155',ink,29)):
      water+dot(104,-83,58,accent)+shape('M-302 -209L-172 -164V167L-302 208Z','#885038')+draw('M-124 -84l42 14l31 -16',ink));
  if(id==='palette-lock') {
    const print=(x,j)=>move(x,0,layer('card',box(-99,-162,198,324,'#36747a',9)+
      dot(-29+j*29,-71,45,accent)+shape(`M-99 82L${-53+j*37} ${j*41-55}L99 82V162H-99Z`,ink)+
      shape('M-99 125Q12 32 99 122V162H-99Z',paper)));
    if(!i)return move(-104,0,group('scale(1.39)',print(0,0)))+
      repeat(3,j=>move(154,j*155-155,pop(dot(0,0,61,[ink,'#36747a',accent][j]))));
    if(i===1)return repeat(3,j=>move(j*211-211,29,turn(j*16-16,
      box(-94,-160,188,327,ink,8)+box(-79,-145,158,180,['#36747a','#a96063','#588488'][j])+pop(dot(0,-59,54,accent)))))+
      draw('M-244 94H240',paper,7);
    return repeat(3,j=>print(j*211-211,j))+check(0,226,accent);
  }
  if(id==='voice-cue') {
    if(!i)return panel+wave(-271,0,21,ink)+wave(-2,0,21,accent)+layer('sweep',line('M0 -139V139',ink,5));
    if(i===1)return draw('M-285 -105H-61M55 -105H283',ink)+wave(-288,0,17,ink)+wave(75,0,17,accent)+
      pop(line('M-23 -57V58M23 -57V58',accent,22))+draw('M-66 125H66',accent);
    return box(-276,-171,276,174,'#715676',13)+box(6,-171,270,174,accent,13)+
      dot(-143,-83,54,ink)+shape('M73 -18L149 -140L217 -18Z',paper)+
      wave(-272,84,19,ink)+wave(31,84,19,accent)+draw('M5 -225V201','#fd725c',8);
  }
  if(i===1)return dot(0,-38,152,'#aad9ed')+layer('resolve',dot(0,-38,152,'#ff7c38'))+
    shape('M0 114l-21 27h42Z',ink)+line('M0 143q-29 21 0 57t0 66',ink,4)+
    draw('M-142 -112L-251 -186M-244 -157l-7 -29h28',accent);
  const sky=(x,after)=>move(x,0,box(-135,-192,270,384,'#30738c',15)+dot(-77,-135,32,'#ffdb79')+
    shape('M-135 192V99L-37 24L57 95L135 52V192Z','#68ac93')+
    line('M46 -15q-38 34 0 56t0 68',ink,4)+layer('rise',dot(46,-62,60,after?'#ff7c38':'#aad9ed')+shape('M46 -5l-12 17h24Z',ink)));
  if(!i)return group('scale(1.28)',sky(0,false)+draw('M-31 -137v148H126V-137Z',accent,6));
  return sky(-151,false)+sky(151,true)+check(202,232,accent);
}

function film({id,i,ink,accent,paper}) {
  const guides=repeat(4,j=>group(`scale(${j%2?-1:1} ${j<2?1:-1})`,line('M-304 -134V-221H-212',ink,9)));
  const playhead=layer('sweep',line('M0 -199V191',ink,5)+shape('M-16 -211H16L0 -173Z',ink));
  if(id==='thirds-frame' && i===1)return layer('breathe',shape('M-271 0Q-113 -220 119 0Q-112 224 -271 0Z',ink)+
    dot(-51,0,86,'#438078')+dot(-35,0,51,paper)+dot(-15,-33,13,ink))+
    draw('M135 0H297l-45 -38m45 38l-45 38',accent,12);
  if(id==='thirds-frame')return guides+repeat(2,j=>draw(`M-303 ${j?74:-74}H303M${j?101:-101} -220V221`,accent,3))+
    move(i===2?-101:0,0,shape('M-128 202Q-119 42 0 39Q122 42 128 202Z',accent)+
      dot(0,-48,91,'#ffe0b7')+shape('M-91 -34Q-127 -187 78 -117L91 -72L6 -97L-32 -47Z','#a9613a')+
      dot(i?49:32,-49,9,paper)+(i?draw('M116 -49H204l-20 -17m20 17l-20 17',ink,6):dot(-32,-49,9,paper)));
  if(id==='match-cut') {
    if(i===1)return dot(0,0,195,'#955133',stroke(ink,24))+
      draw('M-114 0A114 114 0 1 1 21 112Q-88 109 -50 -15Q-16 -103 51 -30','#fce3ba',18)+
      layer('alignWheel',dot(0,0,195,'#221f20',stroke(ink,24))+rays(12,16,165,ink,7)+dot(0,0,27,accent))+
      line('M0 -232V232M-238 0H238',accent,4,'stroke-dasharray="10 11"');
    const rim=dot(0,0,195,i===2?paper:'#955133',stroke(ink,24));
    return guides+(i===2?rim+layer('turn',rays(12,16,165,ink,7))+dot(0,0,27,accent):
      line('M168 -71C317 -115 317 106 168 71',ink,24)+rim+layer('turn',draw('M-114 0A114 114 0 1 1 21 112Q-88 109 -50 -15Q-16 -103 51 -30','#fce3ba',18)))+
      (i===2?line('M-280 201H289',accent,8):'');
  }
  if(id==='window-light' && i===1)return dot(0,0,256,'none',stroke(ink,3))+
    shape('M-191 -92L146 -164L139 139Z',accent,tint(.21))+line('M0 0L211 111','#0c1122',101)+
    dot(0,0,89,'#467a81',stroke(ink,5))+dot(0,0,38,paper)+
    pop(dot(-196,-94,56,accent)+rays(8,106,33,accent))+draw('M-262 97Q-178 201 0 229l-26 -27m26 27l-35 16',ink);
  if(id==='window-light')return guides+line('M-268 159H268',ink,7)+box(-24,159,i?257:101,28,'#070c15',14)+
    shape(i?'M-222 -101L86 -97L23 135Z':'M0 -166L-172 139H166Z',accent,tint(.22))+
    move(i?-213:0,i?-112:-168,turn(i?-54:0,shape('M-66 24L-36 -34H36L66 24Z',accent)))+
    shape('M-31 -79H31V-36Q88 -14 88 23V154H-88V23Q-88 -14 -31 -36Z','#467a81',stroke(ink,5))+
    line('M-64 31V121',accent,11)+(i===2?layer('card',turn(11,box(160,-132,67,247,ink,6)))+line('M66 28V128',ink,9):'');
  if(id==='sound-bridge'){
    if(!i)return box(-252,-218,504,436,'#805948',17)+box(-199,-169,398,338,'#eead68',6)+
      line('M0 -171V171M-198 0H198',paper,14)+layer('rise',wave(-122,56,18,ink));
    if(i===1)return box(-292,-170,284,157,'#805948',12)+box(8,-170,284,157,'#316783',12)+
      dot(166,-106,36,'#ffce6e')+layer('slip',box(-102,4,394,143,'#1d515b',14)+wave(-86,75,28,accent))+
      line('M0 -201V174',ink,5)+shape('M-15 -213H15L0 -182Z',ink);
    return box(-284,-205,568,395,'#316783',17)+dot(105,-81,72,'#ffce6e')+
      repeat(5,j=>move(0,17+31*j,layer('tide',draw('M-277 0q46 -29 92 0t92 0t92 0t92 0t92 0t92 0',ink,7))));
  }
  if(!i)return dot(0,0,206,'#0a1322',stroke(ink,8))+layer('turn',repeat(9,n=>dot(0,0,86+n*12,'none',stroke('#5b5b66',2)))+
    dot(0,0,81,accent)+dot(0,0,16,paper)+line('M0 -102L29 -172',ink,8))+line('M257 -215L99 -47',ink,16);
  if(i===1)return wave(-288,69,45,ink)+repeat(5,j=>move(j*120-240,0,pop(dot(0,-85,42,accent))+draw('M0 -38V152',accent,6)))+playhead;
  return repeat(3,n=>move(n*213-213,19,box(-101,-167,202,273,n===1?accent:ink,11)+
    dot(n*56-50,[-67,53,-91][n],39,paper)+dot(0,155,21,accent)))+
    layer('resolve',line('M0 -204V230','#f05d51',9));
}

function trip({id,i,accent,ink,paper,zh}) {
  const card=box(-313,-226,626,452,'#fff9e8',13,stroke(ink,6));
  if(id==='walk-map' && i===1)return shape('M-315 -236L-68 -83V96L-315 235ZM315 -236L68 -83V96L315 235Z','#c06b46')+
    shape('M-316 235L-68 96H68L316 235Z','#eab363')+box(-70,-85,140,181,ink)+
    pop(box(-196,-31,107,127,accent,7)+turn(-31,box(-134,-123,91,32,'#fff9e8',14)))+
    draw('M-170 197Q117 157 0 79',ink);
  if(id==='walk-map' && i===2)return dot(112,-67,117,'#ffa14d')+
    shape('M-300 55Q-35 -201 300 49V122Q-31 -112 -300 123Z',ink)+
    repeat(6,j=>move(0,104+j*23,layer('tide',draw(`M${-286+j*21} 0h${547-j*39}`,j%2?accent:'#419297'))));
  if(id==='walk-map')return card+repeat(4,j=>repeat(3,k=>box(-290+j*146,-196+k*136,131,119,(j+k)%2?'#c7dbb2':'#f3d398',8)))+
    line('M-280 -168Q-198 140 292 56','#5dbfcb',47)+line('M-238 32l103 -107',ink,17)+
    draw('M-251 68L-162 -35',accent,10)+pop(dot(-162,-35,24,accent,stroke('#fff',9)));
  if(id==='food-diary') {
    if(i===0)return box(-222,-113,444,333,'#f5d186',5,stroke(ink,8))+box(-154,6,165,207,ink)+box(43,16,132,134,'#7dbaba',4,stroke(ink))+
      repeat(8,j=>move(j*65-228,-94,box(-32,-91,65,147,j%2?'#fff9ef':accent,19)))+
      pop(dot(-71,116,59,accent)+type(-71,zh?140:123,zh?'面':'NOODLES',zh?66:19,'#fff'));
    if(i===2)return dot(0,0,232,'#fff',stroke(ink,9))+dot(0,0,181,'#fffbef',stroke('#f1cdad',5))+
      pop(dot(-36,29,18,'none',stroke('#46814a',12)))+move(83,-72,turn(-34,line('M-72 0H271M-72 23H271',ink,11)));
    return shape('M-253 0H253Q224 211 0 211Q-221 211 -253 0Z','#fdf1dc',stroke(ink,9))+
      dot(0,104,44,accent)+line('M-212 -214L248 -115M-208 -238L249 -138',ink,11)+
      repeat(5,j=>draw(`M${-84+j*29} -182q18 37 0 78t0 99`,'#dd8a24',11))+
      repeat(2,j=>move(j?151:-154,0,layer('rise',draw('M0 -26q-31 -43 0 -83',ink,6))));
  }
  if(id==='rail-window' && i===1)return box(-322,-227,644,454,'#9de1d7',15)+ridge('#457886','#246b73')+
    shape('M-308 152L308 -59V219H-308Z','#e8bb5d')+layer('passing',repeat(4,j=>move(j*163-175,184,shape('M-63 0L0 -225L63 0Z','#174c43'))));
  if(id==='rail-window' && i===2)return repeat(9,j=>move(j*66-274,95,box(-28,-103-j*37%173,62,147+j*37%173,'#102038')+
    layer('windows',repeat(4,k=>box(-13,k*28-95,24,11,accent)))))+
    layer('pan',box(-271,117,529,94,ink,27)+repeat(8,n=>box(n*56-225,136,40,38,paper,8)))+line('M-291 237H290',ink,7);
  if(id==='rail-window')return box(-314,-214,628,428,'#ecb17b',49,stroke(ink,16))+
    dot(161,-115,55,accent)+ridge('#457886','#144c53')+
    layer('passing',repeat(4,j=>move(j*117-150,179,shape('M-44 0L0 -137L44 0Z','#103e38'))))+
    box(-317,-213,634,429,'none',44,stroke(ink,25))+line('M-312 73H314',ink,9);
  if(id==='mountain-time' && i===1)return dot(0,0,231,'#f4905c')+
    shape('M-315 206L-5 -187L320 206Z','#6b4450')+shape('M-5 -187L320 206H91L17 17Z','#cf5740')+
    layer('resolve',shape('M-94 -73L-5 -187L132 -22L20 -94L-8 -67L-37 -103Z','#fff9cf'));
  if(id==='mountain-time' && i===2)return layer('rise',dot(-111,-116,87,'#f29744'))+ridge('#ee9d59','#56826a')+
    shape('M-301 135L-190 76L-11 159L169 5L302 138V226H-301Z','#2e604f')+
    draw('M-11 160Q92 146 80 186L108 225','#c6e9e5',12)+repeat(6,n=>move(-271+n*52,208,shape('M-31 0L0 -109L31 0Z',ink)));
  if(id==='mountain-time')return box(-303,-226,606,422,'#28485c',11)+
    layer('windows',repeat(18,j=>dot(j*81%573-277,-211+j*33%75,4,'#fff7de')))+ridge('#305174',ink)+
    repeat(9,j=>move(j*64-256,192,shape(`M-27 0L0 -${42+j*23%79}L27 0Z`,ink)));
  if(i===1)return turn(-18,layer('paw',box(-49,-235,98,135,ink,24)+box(-133,-129,266,59,'#c46f42',12)))+
    move(0,91,layer('resolve',dot(0,0,134,'none',stroke(accent,11))+dot(0,0,112,'none',stroke(accent,3))+
      shape('M-79 34L-25 -49L0 -12L25 -67L83 34Z',accent)));
  if(!i)return turn(-9,box(-261,-137,522,274,'#efb375',16,stroke(ink,6))+
    line('M105 -131V134',ink,5,'stroke-dasharray="8 9"')+pop(type(-75,37,'A17',111,ink,900))+
    repeat(22,n=>box(138,n*10-99,86,n%2?5:2,ink)));
  return card+line('M0 -221V221',ink,4)+move(-147,-49,turn(-10,
    box(-113,-129,226,275,'#efb375',10,stroke(ink,4))+line('M-108 75H108',ink,4,'stroke-dasharray="9 6"')+
    type(0,1,'A17',73,ink,900)+repeat(23,j=>box(-91+j*8,97,j%3?4:2,27,ink))))+
    move(147,-62,pop(dot(0,0,104,'none',stroke(accent,9))+dot(0,0,85,'none',stroke(accent,3))+
      shape('M-67 34L-23 -34L0 -12L24 -43L69 34Z',accent)))+rules(47,98,3,ink);
}

const artists={science:explain,tech:devices,marker:board,comic:panels,stick:people,ai:creative,camera:film,travel:trip};
export function episodeArt(context) {
  const {topic,icon,ink,paper,i}=context;
  const drawing=artists[topic](context);
  return i?drawing:drawing+move(273,-228,dot(0,0,55,paper,stroke(ink,4))+icon(0,0,68,ink));
}
