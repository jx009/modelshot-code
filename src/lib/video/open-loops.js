// Adapted to native, seekable SMIL from the pinned examples in open-films.js.
// No CSS clocks, scripts, external fonts or images. Static presentation
// attributes form each poster after animation elements are stripped.
import {box,dot,fitted,geometry,gradient,group,line,move,paint,repeat,shape,type} from './open-art.js';

function animation(period) {
  const timing=(phase=0,n=1)=>`dur="${period/n}s" begin="-${(phase*period/n).toFixed(4)}s" repeatCount="indefinite"`;
  const animate=(key,values,phase,n,times='')=>`<animate attributeName="${key}" values="${values}" ${timing(phase,n)} ${times?`keyTimes="${times}"`:''}/>`;
  const transform=(kind,values,phase,n,times='')=>`<animateTransform attributeName="transform" type="${kind}" values="${values}" ${timing(phase,n)} ${times?`keyTimes="${times}"`:''}/>`;
  return {animate,transform,timing};
}

// kmikeym / motion-backgrounds: perspective floor, mesh fields, grid and star tiles.
function sunset({w,h,c,animate,transform}) {
  const horizon=h*.105;
  return gradient('sky',['#160b3b','#91286d','#ff835b','#ffb15c'])+gradient('sun',['#fff597','#ff657f'])+
    gradient('flare',['#ff7d71',null],'radial')+box(-w/2,-h/2,w,h,paint('sky'))+
    dot(0,horizon-178,440,paint('flare'))+`<clipPath id="bands">${box(-242,-242,484,249,'white')}${repeat(9,i=>box(-242,i*26+13,484,20-i*1.5,'white'))}</clipPath>`+
    move(0,horizon-214,`<g clip-path="url(#bands)">${transform('translate','0 0;0 -19;0 0')}${dot(0,0,230,paint('sun'))}</g>`)+
    move(0,horizon,shape(`M${-w/2} 0v-90l130 -91 90 90 58 -34L-136 -7H130L${w*.39} -158l60 44L${w/2} -164V0Z`,'#29103d')+
      box(-w/2,0,w,h*.4,'#10031f')+repeat(23,i=>line(`M${(i-11)*22} 0L${(i-11)*170} ${h*.4}`,c,2,'opacity=".76"'))+
      repeat(12,i=>`<rect x="${-w/2}" y="${h*.004*i*i}" width="${w}" height="3" fill="${c}">${animate('y',`0;${h*.016};${h*.066};${h*.18};${h*.42}`,i/12,2)}${animate('opacity','0;.8;1;1;0',i/12,2)}</rect>`)+
      line(`M${-w/2} 0h${w}`,'#ffdae6',5));
}
function aurora({w,h,c,transform}) {
  const colors=['#7c5cff','#1684f8',c,'#ff5ea0'];
  return box(-w/2,-h/2,w,h,'#181244')+colors.map((color,i)=>{
    const x=(i<2?-1:1)*w*.27,y=(i%2?1:-1)*h*.26;
    return gradient(`glow${i}`,[color,null],'radial')+move(x,y,`<g>${transform('translate',`0 0;${-x*.73} ${-y*.87};0 0`,i*.19)}${dot(0,0,740,paint(`glow${i}`))}</g>`);
  }).join('')+group('rotate(-25)',repeat(21,i=>`<g>${transform('translate','0 -32;0 44;0 -32',i/44)}${line(`M-1200 ${260+i*10}Q-360 ${-520+i*24} 0 ${i*9-15}T1200 -300`,'#ffffff',i%5?1.5:3,'opacity=".45"')}</g>`));
}
function scanner({w,h,c,transform}) {
  const grid=`<pattern id="grid" width="170" height="170" patternUnits="userSpaceOnUse">${repeat(5,i=>line(`M${34*i} 0v170M0 ${34*i}h170`,c,i?1:3,`opacity="${i?.13:.32}"`))}</pattern>`;
  const cube='M0 -278L246 -139V139L0 278L-246 139V-139ZM-246 -139L0 0L246 -139M0 0V278';
  return grid+gradient('light',['#06122a',c],'horizontal')+box(-w/2,-h/2,w,h,'#06122a')+
    `<g>${transform('translate','0 0;170 170')}${box(-w/2-170,-h/2-170,w+170,h+170,paint('grid'))}</g>`+
    dot(0,0,346,'none',`stroke="${c}" stroke-width="4" stroke-dasharray="2 13"`)+
    repeat(3,i=>group(`scale(${1-i*.22})`,line(cube,c,5-i,`opacity="${1-i*.2}"`)))+
    `<g>${transform('translate',`${-w*.8} 0;${w*.8} 0`)}${box(-w*.26,-h/2,w*.26,h,paint('light'),0,'opacity=".31"')}${line(`M0 ${-h/2}v${h}`,c,5)}</g>`;
}
function starscape({w,h,c,transform,animate}) {
  return gradient('sky',['#101739','#2f478b',c])+box(-w/2,-h/2,w,h,paint('sky'))+
    repeat(3,i=>{
      const size=[220,300,420][i];
      return `<pattern id="stars${i}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${repeat(5-i,j=>dot(12+(j*137+i*54)%size,18+(j*53+i*27)%size,1.6+i,'#fff9e4'))}</pattern>`+
        `<g>${transform('translate',`0 0;0 -${size}`,0,i+1)}${animate('opacity','.5;1;.5',i/3,i+1)}${box(-w/2,-h/2,w,h+size,paint(`stars${i}`))}</g>`;
    })+move(0,-112,shape('M72 -156A174 174 0 1 0 161 80A156 156 0 0 1 72 -156','#fff0b8'))+
    repeat(3,i=>shape(`M${-w/2} ${70+93*i}l174 -91 130 74 97 -43L${i*145-130} ${220-i*31}L${w*.28} ${34+i*83}L${w/2} ${102+i*91}V${h/2}H${-w/2}Z`,['#455a9b','#28386a','#151e41'][i]));
}

// Animora: adapted paths and normalized key poses from src/model/templates.ts.
function heartbeat({paper,c,transform,animate}) {
  return paper('#fff1f2')+move(0,-77,`<g>${transform('scale','1;1.22;1;1.14;1;1',0,2,'0;.0875;.1875;.275;.45;1')}`+
    shape('M0 188C-388 -20 -140 -297 0 -130C140 -297 388 -20 0 188',c)+line('M-159 -58Q-134 -125 -80 -113','#ffffff',19,'opacity=".65"')+'</g>')+
    move(0,236,`<path d="M-320 0 H-120 L-90 -50 L-50 60 L-20 -90 L10 40 L40 0 H320" fill="none" stroke="${c}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1">${animate('stroke-dashoffset','1;0;0',0,2,'0;.75;1')}${animate('opacity','1;1;0',0,2,'0;.75;1')}</path>`);
}
function chime({paper,c,transform}) {
  return paper('#e4e6ff')+dot(0,0,350,'#f6f4ff')+group('scale(2)',
    `<g>${transform('rotate','0 0 -110;18 0 -110;-15 0 -110;11 0 -110;-7 0 -110;3 0 -110;0 0 -110;0 0 -110',0,2,'0;.06;.135;.21;.285;.36;.43;1')}`+
    dot(0,-105,22,'#392657')+dot(0,84,20,'#ff8042')+shape('M0 -110 C-58 -110 -78 -64 -78 -18 V34 L-100 64 H100 L78 34 V-18 C78 -64 58 -110 0 -110 Z',c,'stroke="#392657" stroke-width="6" stroke-linejoin="round"')+line('M-52 -19Q-53 -60 -23 -76','#fff5bc',11)+'</g>'+
    move(79,-83,`<g>${transform('scale','0;0;1.15;1;1;0',0,2,'0;.075;.21;.275;.85;1')}${dot(0,0,37,'#fe4d65','stroke="#fff" stroke-width="5"')}${type(0,13,'3',38,'#fff')}</g>`));
}
function dial({paper,c,timing,transform}) {
  return paper('#fbdf9b')+dot(0,18,335,'#dcaa60')+dot(0,0,330,'#fffbed','stroke="#222732" stroke-width="20"')+
    repeat(60,i=>group(`rotate(${6*i})`,line(`M0 -294v${i%5?11:34}`,'#222732',i%5?3:11)))+
    `<g transform="rotate(-42)">${transform('rotate','-42;318')}${line('M0 18V-153','#222732',34)}</g>`+
    `<g><animateTransform attributeName="transform" type="rotate" calcMode="discrete" values="${Array.from({length:60},(_,i)=>i*6).join(';')}" ${timing(0,2)}/>${line('M0 49V-248',c,9)}${dot(0,-214,19,c)}</g>`+dot(0,0,22,'#252132')+dot(0,0,10,c);
}
function daynight({paper,w,h,c,animate,transform}) {
  const times='0;.15;.35;.65;.85;1';
  const cycle=(key,a,b)=>animate(key,`${a};${a};${b};${b};${a};${a}`,0,1,times);
  return paper('#bcebf1')+`<g opacity="0">${cycle('opacity',0,1)}${paper('#242052')}${repeat(41,i=>dot((i*179)%w-w/2,(i*71)%h-h/2,2+i%4,'white'))}</g>`+
    repeat(2,i=>shape(`M${-w/2} ${240+i*73}Q-331 ${-82+i*160} 30 260T${w/2} ${115+i*91}V${h/2}H${-w/2}Z`,i?'#196881':'#5ca6b5'))+
    box(-356,-174,712,348,'#ffffff',174)+`<rect x="-335" y="-153" width="670" height="306" rx="153" fill="#6acbea">${cycle('fill','#6acbea','#373078')}</rect>`+
    `<g transform="translate(-178 0)">${transform('translate','-178 0;-178 0;178 0;178 0;-178 0;-178 0',0,1,times)}<g>${transform('scale','1 1;1 1;1.13 1;1 1;1 1;1.13 1;1 1;1 1',0,1,'0;.15;.25;.35;.65;.75;.85;1')}${dot(0,0,127,c)}<g opacity="0">${cycle('opacity',0,1)}${dot(34,-26,94,'#373078')}</g></g></g>`;
}
function seal({paper,c,animate}) {
  return paper('#e9f8dc')+`<rect x="-284" y="-284" width="568" height="568" rx="66" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="14 10">${animate('stroke-dashoffset','0;-96')}</rect>`+
    `<g fill="none" stroke="${c}" stroke-linecap="round" stroke-dasharray="1" stroke-width="26"><circle r="205" pathLength="1" transform="rotate(-90)">${animate('stroke-dashoffset','1;0;0;1',0,1,'0;.41;.82;1')}</circle>`+
    `<path d="M-102 7L-36 82L110 -75" stroke-linejoin="round" pathLength="1">${animate('stroke-dashoffset','1;0;0;1',0,1,'0;.33;.58;.82;1')}</path></g>`;
}
function morph({paper,c,animate,transform}) {
  // Same vertex count and winding at each stop avoids path-library/runtime JS.
  const contour=kind=>Array.from({length:40},(_,i)=>{
    const a=i*Math.PI/20,x=Math.sin(a),y=-Math.cos(a);
    const r=kind===0?209:kind===1?192/(Math.abs(x)**6+Math.abs(y)**6)**(1/6):202+64*Math.cos(5*a);
    return `${Math.round(x*r)},${Math.round(y*r)}`;
  }).join(' ');
  const poses=[0,1,2,0].map(contour);
  return paper('#ffe4ed')+`<ellipse cy="282" rx="196" ry="19" opacity=".16" fill="#581c87">${animate('rx','196;139;196',0,3)}</ellipse>`+
    move(0,-41,`<g>${transform('rotate','0;90;180;360')}<polygon points="${poses[2]}" fill="${c}">${animate('points',poses.join(';'))}${animate('fill',`${c};#ec4899;#f59e0b;${c}`)}</polygon>${dot(-62,-35,17,'#271842')}${dot(62,-35,17,'#271842')}${line('M-28 34Q0 69 28 34','#271842',12)}</g>`);
}

// WaterTian: shared 0/.22/.85/1 envelope with cyclic negative offsets.
function ribbons({paper,c,animate}) {
  const colors=[c,'#ffd75b','#a6e3a1','#89b4fa','#cba6f7'];
  return paper('#25223c')+group('rotate(-33)',repeat(13,i=>{
    const y=(i-6)*80,length=450+Math.round(260*Math.cos(i*.92));
    return box(-378,y,756,58,'#393456',29)+`<rect x="-378" y="${y}" width="${length}" height="58" rx="29" fill="${colors[i%5]}">${animate('width',`0;${length};${length};0`,(13-i)*.05,1,'0;.22;.85;1')}</rect>`;
  }));
}
function reveal({paper,c,animate,title,w}) {
  const width=w*.8,size=fitted(title,width,242);
  const label=fill=>type(0,size*.34,title,size,fill,900,`stroke="${c}" stroke-width="2"`);
  return paper('#151422')+`<clipPath id="mask"><rect x="${-width/2}" y="-180" width="${width*.7}" height="360">${animate('width',`0;${width};${width};0`,0,1,'0;.22;.85;1')}</rect></clipPath>`+
    label('none')+`<g clip-path="url(#mask)">${label(c)}${box(-width/2,159,width,10,c)}</g>`+repeat(35,i=>box((i/34-.5)*width,-195,3,i%5?12:32,c));
}
const builders={sunset,aurora,scanner,starscape,heartbeat,chime,dial,daynight,seal,morph,ribbons,reveal};
export function openLoop(item,width,height,seconds,variant,title) {
  const {wrap,w,h}=geometry(width,height);
  const paper=fill=>box(-w/2,-h/2,w,h,fill);
  return wrap(builders[item.id]({w,h,paper,title:title || item.title,c:variant?.color || item.color,...animation(seconds/(variant?.cycles || 1))}));
}
