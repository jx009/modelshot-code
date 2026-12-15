import {box,dot,fitted,gradient,group,layer,line,move,paint,repeat,shape,type} from './open-art.js';

// A single hiker, recognised by the citrus scarf and boot trim at three
// distances. Foot positions below are contacts, not centres of bounding boxes.
const snow='#fff7d9',night='#09232f',lime='#d0f878',gold='#ffb270';
const scale=(n,art)=>group(`scale(${n})`,art);
const fade=a=>`opacity="${a}"`;
const trace='pathLength="1" stroke-dasharray="1" class="trail"';
const bird=(x,y,size)=>move(x,y,scale(size,line('M-24 -6Q-6 -6 0 4Q9 -10 24 -11',night,3)));
const conifers=(x,y,n,colour)=>repeat(n,j=>move(x+j*38,y+Math.sin(j)*15,
  scale(.43+j*17%9/10,shape('M0 -98L-17 -58H-10L-28 -31H-15L-34 0H34L16 -31H26L11 -58H18Z',colour))));
function hiker(back) {
  return line('M0 -101L-4 -52L-24 -4H-39M-4 -52L22 -4H37',night,14)+
    line(back?'M-39 -60L-24 -85L0 -92L24 -79L31 -48':'M-22 -47L-21 -81L0 -92L26 -80L39 -110',night,11)+
    dot(0,-127,27,night)+dot(back?-14:16,-132,3,snow)+
    line('M-28 -125Q-14 -162 18 -146',snow,3)+
    move(-4,-101,layer('scarf',shape('M0 -4C-32 -25 -56 18 -100 -8L-84 6L-99 12Q-72 25 0 4Z',lime)))+
    line('M-12 -102L14 -99',lime,11)+line('M-40 0H-19M21 0H39',lime,4);
}
function skyline(i,w,h) {
  const sky=[['#0d2340','#31738a','#ffca86'],['#0c2534','#1e585d','#9ecdaa'],['#253358','#de7662','#ffd392']][i];
  return gradient('air',sky,'vertical',`gradientUnits="userSpaceOnUse" x1="0" y1="${-h*.43}" x2="0" y2="${h*.24}"`)+
    box(-w/2,-h/2,w,h,paint('air'))+repeat(46,j=>dot((j*373%987/987-.5)*w,(-.49+j*j*7%37/100)*h,j%3+1,snow,fade(.4)))+
    layer('mist',repeat(7,j=>line(`M${-w*.6+j*243} ${j*71%163-181}h${76+j*19}`,snow,2+j%3,fade(.24))))+
    layer('horizon',shape('M-1100 175L-816 26L-695 95L-415 -73L-309 35L-220 12L70 137L288 -87L506 38L671 -65L750 0L1040 -135V1000H-1100Z','#30556b',fade(.66))+
    shape('M-502 -20L-415 -73L-350 -7L-402 -37L-428 -29L-435 -45Z M180 0L288 -87L416 -14L303 -52L278 -37L263 -49Z',snow,fade(.75)));
}

// Normalised stage is 900 units wide on portrait. The title occupies the
// open sky, leaving the lower strip for the project's own timed captions.
function approach(span,icon) {
  const x=span*.292;
  const trail=`M${-x} 186`+repeat(12,()=>`h${x/6}v-24`)+`h${span*.15}`;
  return move(x,-125,layer('dawn',dot(0,0,185,snow,fade(.09))+dot(0,0,130,snow,fade(.18))+dot(0,0,96,snow)))+
    layer('flock',bird(30,-130,.65)+bird(94,-116,.49)+bird(62,-160,.87))+
    shape(`M-1050 127L${-x-159} 69L${-x} 174L${x} -101L1020 -135V970H-1050Z`,'#215061')+
    shape(trail+'L1040 -18V1000H-1040V205Z','#103442')+line(trail,snow,5)+
    repeat(12,j=>line(`M${-x+x*(j+1)/6} ${186-j*24}l-13 76`,'#39706e',2))+
    move(x+35,-156,icon(0,0,108,night))+move(-x-34,182,scale(1.14,layer('lookup',hiker(false))))+
    conifers(-985,295,13,night)+conifers(x+150,19,14,night)+
    shape('M-1000 173Q-699 197 -466 244T192 265L1000 86V970H-1000Z',night);
}
function step() {
  const shoe=shape('M-111 -103L13 -102Q24 -46 107 -39Q151 -34 155 -8L141 0H-116Z',night)+
    shape('M-111 -96H10L21 -77L-22 -63L-112 -74Z','#317273')+
    line('M-84 -94L-83 -38L-22 -25L19 -40',gold,8)+
    line('M-16 -62L16 -76M3 -53L32 -65M27 -45L52 -55',snow,7)+
    shape('M-122 -17Q41 -4 157 -24L162 -3Q46 12 -122 0Z',lime)+repeat(9,j=>line(`M${j*31-110} 0h15`,night,6));
  return layer('horizon',conifers(-1060,166,52,'#1f4349'))+
    shape('M-1040 214H-230V85H257V-39H1040V930H-1040Z','#102c36')+
    line('M-1040 214H-230V85H257V-39H1040',snow,9)+
    repeat(15,j=>line(`M${-198+29*j} 110l-43 55`,'#24505b',6))+
    move(-353,206,layer('heel',scale(.72,line('M298 -1540L32 -421L-63 -68',night,64)+shoe)))+
    move(10,80,layer('foot',line('M256 -1490L45 -358L-54 -82',night,57)+
      line('M-77 -192L-47 -89',snow,69)+line('M-75 -186l60 -16m-56 34l59 -17',lime,9)+shoe))+
    move(153,60,layer('contact',line('M32 -4l32 -27M17 -18l15 -45M41 10l46 -3',lime,8)))+
    repeat(12,j=>move((j%2?162:-127)+j*3,66,layer('dust',dot(0,0,3+j%5,snow))));
}
function overlook(span) {
  const x=span*.215;
  return move(-span*.1,3,layer('dawn',gradient('halo',[gold,null],'radial')+dot(0,0,311,paint('halo'))+dot(0,0,92,snow)))+
    shape('M-1040 -42L-568 54L-390 28L-84 123L169 41L357 86L910 -134H1040V940H-1040Z','#605670')+
    layer('flock',bird(-223,-62,.83)+bird(-129,-86,.57)+bird(-179,-111,.65))+
    shape('M-1060 37L-493 99L-97 173L173 126L443 27L1050 -24V930H-1060Z','#284255')+
    repeat(34,j=>box(-span*.36+(j*71%(span*.46)),185+j*43%69,5+j%6,4,snow,2,fade(.74)))+
    line(`M${-span*.37} 257Q-182 162 -57 202T${x} 165Q${x-430} 141 ${x} 48`,gold,6,trace)+
    move(x,0,shape('M-231 518L-166 265L-83 165L-156 50L-110 13L79 -4L221 47L940 78V1000H-231Z',night)+
      shape('M-156 50L-110 13L79 -4L154 20L-12 42L-97 110Z','#155060')+
      line('M-156 50L-110 13L79 -4',gold,6)+move(-42,6,group('scale(1.4 1.4)',hiker(true)))+
      line('M90 -1V-271',night,8)+layer('pennant',shape('M93 -263Q147 -277 202 -226L161 -224L183 -193Q135 -232 93 -212Z',lime)))+
    conifers(x+252,93,18,night);
}
export function summitScene({i,w,h,tall,title,icon}) {
  const span=tall?775:w;
  const art=i===0?approach(span,icon):i===1?step():overlook(span);
  const width=tall?w*.84:w*.4;
  const font=fitted(title,width,tall?83:74);
  const caption=move(tall?0:w*(i===1?.266:-.248),tall?(i===1?h*.277:-h*.317):-h*.3,
    layer('title',type(0,font*.34,title,font,snow,850,'stroke="#0a2437" stroke-opacity=".32" stroke-width="6" paint-order="stroke"')));
  const offsetY=tall?(i===1?-h*.035:h*.07):0;
  return skyline(i,w,h)+move(0,offsetY,scale(tall?Math.min(h/1150,1):1,art))+caption;
}

export function summitMotion(cue) {
  cue('horizon',{x:37},{x:-26},0,1,0,'linear');
  cue('mist',{x:-114},{x:81},0,1,0,'linear');
  cue('flock',{x:-124,y:45},{x:155,y:-61},0,1,0,'linear');
  cue('dawn',{y:77,opacity:.58},{y:0,opacity:1},0,.88,0,'inOut');
  cue('lookup',{rotate:6},{rotate:-5},.13,.52,0,'inOut');
  cue('pennant',{rotate:4},{rotate:-4},0,1,0,'inOut');
  cue('scarf',{rotate:6},{rotate:-6},0,.46,0,'inOut');
  cue('scarf',{rotate:-6},{rotate:5},.46,.54,0,'inOut');
  cue('foot',{x:-288,y:116,rotate:-5},{x:-75,y:-103,rotate:7},0,.35,0,'inOut');
  cue('foot',{x:-75,y:-103,rotate:7},{x:0,y:0,rotate:0},.35,.22,0,'in');
  cue('contact',{opacity:0,scale:.5},{opacity:1,scale:1},.55,.055);
  cue('contact',{opacity:1},{opacity:0},.61,.14);
  cue('dust',{y:0,opacity:0},{y:-27,opacity:1},.56,.08,.07);
  cue('dust',{y:-27,opacity:1},{y:-89,opacity:0},.65,.25,.07);
  cue('heel',{x:-40,y:0},{x:94,y:-209},.58,.42,0,'inOut');
  cue('trail',{strokeDashoffset:1},{strokeDashoffset:0},.09,.78,0,'inOut');
}
