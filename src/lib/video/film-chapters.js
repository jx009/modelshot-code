import {simplify} from "./film-variables.js";
// Art direction is part of the versioned recipe, not a gallery-only poster.
// Every actor below still uses the same declarative keyframes as the editor.
export function chapterArt(id,n,zh,{many,line,circle,label,reveal,snow,sand,sea,red,escape},variant) {
  const fit=(text,px,size)=>Math.min(size,Math.floor(px/Math.max(1,Array.from(text).reduce((n,c)=>n+(/[a-z0-9 .]/i.test(c)?.64:1),0))));
  const ink="#142136";
  const waves=(y,count)=>many(count,i=>line(`M-360 ${y+i*17}q45 -24 90 0t90 0t90 0t90 0t90 0t90 0t90 0t90 0`,sea,3,reveal));
  switch(id) {
    case "song": {
      const year=variant?.year || '1050';
      const date=label(0,13,escape(year),snow,fit(year,96,38));
      const ribbon=(y,x,color)=>line(`M-284 0H-210C-160 0 -190 ${y} -113 ${y}H${x}`,color,13,reveal);
      if (!n) return `<defs><radialGradient id="metal" cx="22%" cy="16%" r="90%"><stop stop-color="#f9d997"/><stop offset=".6" stop-color="#b58650"/><stop offset="1" stop-color="#725033"/></radialGradient></defs>
        <g class="detail">${date}</g><g class="opening"><path d="M0 -215a215 215 0 1 1 0 430a215 215 0 1 1 0 -430M-53 -53v106h106V-53Z" fill="url(#metal)" stroke="${sand}" stroke-width="7" fill-rule="evenodd"/>
        ${circle(0,0,192,'none',`stroke="${sand}" stroke-width="3"`)}${many(45,i=>line('M0 -184V-177','#6b4726',2,`transform="rotate(${8*i})"`))}
        ${variant?many(4,i=>circle([0,115,0,-115][i],[-115,0,115,0][i],18,ink)):`${label(0,-90,'皇',ink,76)}${label(0,147,'宋',ink,76)}${label(-124,27,'寶',ink,72)}${label(124,27,'通',ink,72)}`}</g>`;
      const names=variant?.names || (zh?['辽','北宋','西夏']:['Liao','Song','Xia']);
      const event=variant?.event || (zh?'同一时期':'ONE PERIOD');
      const colors=[sand,red,sea];
      const bands=many(3,i=>`<g class="branch">${ribbon((i-1)*100,300-i*22,colors[i])}</g><g class="step">${label(-69,100*(i-1)-22,escape(names[i]),colors[i],fit(names[i],350,29))}</g>`);
      const guide=n===2?`<g class="cursor">${line('M69 -152V151',snow,3)}${label(69,-184,escape(year),snow,fit(year,380,43))}</g>${many(3,i=>circle(69,100*(i-1),13,snow,'class="impact"'))}`:
        `<g class="detail">${label(0,-208,escape(event),snow,fit(event,640,37))}</g>`;
      return bands+guide+label(0,212,zh?'并存关系示意 · 非等比年表':'SCHEMATIC · NOT TO SCALE',snow,21);
    }
    case "waves": {
      const accent=variant?.color || sea;
      const benefit=variant?.benefit || (zh?'剩余振幅减小':'REDUCED AMPLITUDE');
      const band='M-174 53V-47a174 174 0 0 1 348 0V53';
      const arc=line(band,ink,45)+line(band,'#98c9d8',29)+line(band,'#e2fbff',5);
      const cup=(sign)=>`<g transform="translate(${sign*146} 67) rotate(${-sign*11})"><rect x="-62" y="-107" width="124" height="214" rx="48" fill="#23475e" stroke="#b6e5f8" stroke-width="5"/>
        <rect x="-47" y="-89" width="94" height="178" rx="38" fill="${ink}"/><ellipse rx="34" ry="66" fill="${variant?.color || "#305270"}"/>${many(9,i=>line(`M-19 ${i*11-44}h38`,'#5e87a4',3))}${circle(0,0,12,sea)}</g>`;
      const sine=amplitude=>'M-328 0'+many(8,i=>`q41 ${i%2?-amplitude:amplitude} 82 0`);
      if (!n) return (variant?label(0,265,escape(variant.product),snow,fit(variant.product,570,36)):'')+arc+`<g class="cupLeft">${cup(-1)}</g><g class="cupRight">${cup(1)}</g>
        <g transform="translate(150 61)"><g class="mesh">${circle(0,0,55,ink,`stroke="${sea}" stroke-width="4"`)}${many(8,i=>line('M0 -46V46',accent,1,`transform="rotate(${22.5*i})"`))}</g></g>`+
        `<g class="detail">${line('M-123 -34L-73 -86H68',sand,3,reveal)}${label(0,-104,zh?'麦克风':'MIC',sand,27)}</g>`;
      if (n===1) return line('M-360 0H360',snow,2,'opacity=".35"')+`<g class="noise">${line(sine(155),accent,8,reveal)}</g><g class="opposite">${line(sine(-155),red,8,reveal)}</g>`+
        label(0,-239,zh?'环境声':'NOISE',accent,30)+label(0,240,zh?'反相信号':'OPPOSITE PHASE',red,30);
      return `<g class="spin">${arc}${cup(-1)}${cup(1)}</g><g class="detail">${line(sine(18),accent,5,reveal)}${label(0,254,escape(benefit),snow,fit(benefit,600,30))}</g>`;
    }
    case "fraction": {
      const chalk='pathLength="1" stroke-dasharray="1" class="chalk"';
      const disk=line('M0 -188a188 188 0 1 1 0 376a188 188 0 1 1 0 -376',snow,5,chalk);
      if (variant) {
        const {parts,take}=variant,reduced=simplify(parts,take);
        function pieces(total,selected) {
          const arc=2*Math.PI/total,x=(184*Math.sin(arc)).toFixed(3),y=(-184*Math.cos(arc)).toFixed(3);
          return many(total,i=>`<g transform="rotate(${i*360/total})"><path d="M0 0V-184A184 184 0 0 1 ${x} ${y}Z" fill="${i<selected?sand:'#30544b'}" stroke="${snow}" stroke-width="3" class="step"/></g>`);
        }
        const fraction=`${take} / ${parts}`;
        if (!n) return disk+many(parts,i=>line('M0 0V-188',snow,4,`transform="rotate(${360*i/parts})" ${chalk}`))+label(0,247,zh?`${parts} 等份`:`${parts} EQUAL PARTS`,sand,36);
        if (n===1) return disk+pieces(parts,take)+line('M174 -144Q305 -207 276 -33l-13 -18M276 -33l17 -16',red,6,chalk)+label(0,247,fraction,sand,40);
        return `<g transform="translate(-195 0) scale(.73)">${disk}${pieces(parts,take)}</g><g class="detail">${label(0,16,'=',snow,58)}</g><g transform="translate(195 0) scale(.73)">${disk}${pieces(reduced.parts,reduced.take)}</g>`+label(-195,225,fraction,sand,41)+label(195,225,`${reduced.take} / ${reduced.parts}`,sand,41);
      }
      const grid=line('M-188 0H188M0 -188V188',snow,5,chalk);
      const quarters=many(4,i=>`<g transform="rotate(${90*i})"><path class="step" d="M5 -5V-181A176 176 0 0 1 181 -5Z" fill="${i<2?sand:'#30544b'}" stroke="${snow}" stroke-width="3"/></g>`);
      const arrows=line('M178 -144Q305 -207 276 -33l-13 -18M276 -33l17 -16',red,6,chalk);
      if (!n) return disk+grid+`<g class="detail">${label(0,247,zh?'四等份':'FOUR EQUAL PARTS',sand,37)}</g>`;
      if (n===1) return disk+quarters+arrows+label(0,247,'2 / 4',sand,40);
      return `<g transform="translate(-195 0) scale(.73)">${disk}${quarters}</g><g class="detail">${label(0,16,'=',snow,58)}</g><g transform="translate(195 0) scale(.73)">${disk}<path d="M0 -188A188 188 0 0 1 0 188Z" fill="${sand}" class="step"/></g>`+label(-195,225,'2 / 4',sand,41)+label(195,225,'1 / 2',sand,41);
    }
    case "citrus": {
      const wedge=`<path d="M-7 -15L-54 -147Q0 -168 54 -147L7 -15Z" fill="#ffa71d" stroke="#fff3cf" stroke-width="6"/>`;
      if (!n) return `<g class="spin">${circle(0,0,188,"#fd8b0b",'stroke="#ffdf83" stroke-width="17"')}${many(8,i=>`<g transform="rotate(${45*i})"><g class="step">${wedge}</g></g>`)}</g>${line("M-240 75L244 -90",snow,5,reveal)}`;
      if (n===1) return many(8,i=>`<g transform="rotate(${45*i})"><g class="burst">${wedge}</g></g>`)+many(22,i=>circle(i*177%620-310,i*117%380-120,5+i%6*3,"#fff7d633",'stroke="#fff2cd" stroke-width="2" class="float"'));
      return `<g class="step"><path d="M-152 -153L-98 222H98L152 -153Z" fill="#fff5d833" stroke="#fff3cf" stroke-width="8"/><path d="M-128 -55Q-50 -110 0 -55T128 -55L90 205H-90Z" fill="#ffab19"/>${many(14,i=>circle((i*89)%166-83,105+i*13%82,4+i%5,"#fff8cf",'class="fizz"'))}<g transform="translate(130 -164) rotate(65)">${wedge}</g></g>${label(0,83,zh?"鲜橙":"CITRUS",ink,38)}`;
    }
    case "rain": {
      const hero=variant?.hero || red,friend=variant?.friend || sea;
      const drizzle=variant?.weather==='snow'?many(38,i=>circle(i*193%700-345,i*157%540-350,i%5+3,snow,'class="rain"')):many(26,i=>line(`M${i*191%740-335} ${i*173%600-380}l-47 125`,snow,i%4+1,'class="rain" opacity=".7"'));
      const child=(x,y,shirt,flip=1)=>`<g transform="translate(${x} ${y}) scale(${flip} 1)">
        <path d="M-65 125L-54 43Q0 -2 54 43L65 125Z" fill="${shirt}" stroke="${ink}" stroke-width="7"/>
        ${circle(0,0,61,'#fdd4aa',`stroke="${ink}" stroke-width="6"`)}<path d="M-63 8Q-86 -83 2 -75Q73 -78 66 -10L17 -41L2 -19L-38 -32L-53 12Z" fill="${ink}"/>
        <g class="look">${circle(-11,0,5,ink)}${circle(29,0,5,ink)}</g>${line('M9 25q7 6 14 -1',ink,4)}${line('M-45 48L-38 120M42 49L38 119',ink,9)}</g>`;
      const comic=(x,y,text)=>`<g transform="translate(${x} ${y})"><g class="detail"><path d="M-139 -51H113Q154 -51 154 -9V19Q154 51 115 51H-62L-100 87L-95 51H-139Q-162 51 -162 12V-12Q-162 -51 -139 -51Z" fill="${snow}" stroke="${ink}" stroke-width="7"/>${label(0,10,escape(variant?.lines[n] || text),ink,fit(variant?.lines[n] || text,277,35))}</g></g>`;
      if (!n) return drizzle+`<path d="M-380 -272H-10L-109 280H-380Z" fill="#f67d3d" stroke="${snow}" stroke-width="9"/><g transform="translate(-205 -55)"><g class="step">${circle(0,0,111,snow,`stroke="${ink}" stroke-width="10"`)}${many(12,i=>line('M0 -84v-10',ink,5,`transform="rotate(${i*30})"`))}${line('M0 -65V0L40 34',ink,10)}</g></g>`+child(90,83,hero)+comic(173,-124,zh?'叮！':'RING!');
      if (n===1) return drizzle+`<path d="M-383 -83L-294 -251H309L390 -83Z" fill="#f55139" stroke="${ink}" stroke-width="10"/>`+many(9,i=>line(`M${i*74-297} -243l${(i-4)*18} 157`,ink,6))+child(-136,92,hero)+comic(81,1,zh?'还在下？':'Still raining?');
      return drizzle+`<g class="sail">${line("M0 -226V173q0 86 -64 27",ink,13)}<path d="M-294 0Q-190 -379 100 -187Q241 -122 294 0Q206 -71 146 0Q69 -71 0 0Q-73 -71 -146 0Q-215 -71 -294 0Z" fill="#ffb636" stroke="${ink}" stroke-width="9"/>${line('M-146 0Q-125 -180 0 -214Q120 -165 146 0',ink,6)}</g>`+child(-112,89,hero)+`<g class="reply">${child(113,89,friend,-1)}</g>`+comic(173,-149,zh?'走吧！':'Let’s go!');
    }
    case "whale": {
      const whale=`<path d="M-215 -42C-147 -112 -44 -96 58 -34S153 -2 190 -23Q179 -82 130 -98Q194 -111 216 -56Q259 -118 299 -87Q246 -51 228 -3C170 122 -120 121 -215 19Q-237 -1 -215 -42Z" fill="#123450" stroke="${sea}" stroke-width="5"/>${circle(-158,-23,7,snow)}${line('M-210 6Q-147 32 -89 21',snow,3)}<path d="M-50 23Q27 45 40 124Q-25 117 -50 23" fill="${sea}"/>`;
      const pulse=(x,color)=>many(5,i=>circle(x,-80,29+i*30,"none",`class="ping" stroke="${color}" stroke-width="3"`));
      if (!n) return waves(156,5)+`<g transform="translate(-42 -20)"><g class="drift">${whale}</g></g>`;
      if (n===1) return pulse(-163,sand)+waves(125,7)+many(4,i=>line(`M-154 -85q120 ${i*77-116} 240 0t240 0`,snow,3,reveal));
      return waves(145,6)+pulse(-188,sand)+pulse(171,sea)+`<g transform="translate(90 54) scale(-.65 .65)"><g class="drift">${whale}</g></g>`;
    }
    case "garden": {
      const earth=circle(0,126,168,"#19514f",`stroke="${sea}" stroke-width="4"`);
      if (!n) return earth+`<g class="seed"><path d="M0 -225Q109 -125 0 -108Q-109 -125 0 -225" fill="${sand}"/>${line('M0 -199V-124',ink,3)}</g>`;
      if (n===1) return earth+many(22,i=>line(`M${(i*83)%544-269} ${-237-i*47%200}l-22 65`,sea,7,'class="rain"'))+line('M0 50Q-22 -38 0 -114Q12 -162 86 -189Q74 -93 0 -114Q-92 -64 -103 -162Q-49 -164 0 -114',sand,8,reveal);
      return null;
    }
    case "loom":
      if (!n) return line('M-363 132C-160 -321 -14 295 128 -131Q293 -280 356 19',snow,7,reveal)+circle(0,0,224,"none",`stroke="${sand}" stroke-width="1"`);
      if (n===1) return many(13,i=>line(`M-302 ${i*31-169}Q-35 ${220-i*36} 302 ${i*31-169}`,i%2?snow:red,4,reveal))+many(11,i=>line(`M${i*52-264} -239V239`,sand,1,'opacity=".55"'));
      return null;
    case "route": {
      const map=many(15,i=>line(`M-400 ${i*22-232}q159 120 255 9t290 15 286 -39`,sand,1,'opacity=".4"'));
      const path=['M-312 132Q-178 -66 -82 0','M-82 0Q15 -12 92 -51T301 -135','M-82 0Q86 195 300 -135M-235 45Q-55 -177 92 -51'];
      return map+path.slice(0,n+1).map((d,i)=>line(d,i===2?sea:sand,7,reveal)).join('')+many([2,4,6][n],i=>circle([-312,-82,92,301,103,-235][i],[132,0,-51,-135,48,45][i],13,snow,'class="step"'))+label(-275,193,zh?"长安":"Chang’an",snow,28);
    }
    case "focus":
      if (n===2) return many(6,i=>`<ellipse class="ping" rx="${54+i*52}" ry="${11+i*16}" cy="46" fill="none" stroke="${sea}" stroke-width="4"/>`);
      return `<g class="${n?"seed":"step"}"><path d="M0 -265C-13 -209 -136 -64 0 -56C136 -64 13 -209 0 -265Z" fill="#b2faf888" stroke="#ddffff" stroke-width="4"/>${line('M-29 -142Q-40 -112 -20 -95',snow,6)}</g>${line('M-309 121H309',sea,3,reveal)}`;
    case "signal":
      return many(n+1,i=>`<g transform="rotate(${i*120})">${circle(0,-140,140,"#6ddafa18",`stroke="${[sand,sea,red][i]}" stroke-width="5" ${reveal}`)}${circle(0,-140,14,snow,'class="step"')}</g>`)+(n===2?circle(0,0,10,snow,'class="impact"'):'')+label(0,239,zh?"测距示意 · 非实际比例":"SCHEMATIC · NOT TO SCALE",snow,21);
    default:return null;
  }
}
