// Original, self-contained SVG fragments. The selector and the film compiler
// use the same aligned drawings. Only literal geometry and validated hex
// colors flow into these strings, never prompt text, URLs or user artwork.
const repeat=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join("");
const group=(transform,content)=>'<g transform="'+transform+'">'+content+'</g>';
const rotate=(n,x,y,content)=>group("rotate("+n+" "+x+" "+y+")",content);
const translate=(x,y,content)=>group("translate("+x+" "+y+")",content);

export function styleArtwork(id,palette) {
  const {paper:p,ink:k,accent:a}=palette || {};
  if (![p,k,a].every(color=>typeof color==="string" && /^#[a-f\d]{6}$/i.test(color))) return null;
  const path=(d,color=k,width=1.5,opacity=1,fill="none")=>
    '<path d="'+d+'" stroke="'+color+'" stroke-width="'+width+'" fill="'+fill+'" opacity="'+opacity+'"/>';
  const fill=(d,color=k,opacity=1)=>path(d,"none",0,opacity,color);
  const dot=(x,y,r,color=k,opacity=1,line="none",weight=1)=>
    '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'" opacity="'+opacity+'" stroke="'+line+'" stroke-width="'+weight+'"/>';
  const ring=(x,y,r,color=k,width=1.6,opacity=1)=>dot(x,y,r,"none",opacity,color,width);
  const rect=(x,y,w,h,r=2,color=k,opacity=1,stroke="none")=>
    '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'" stroke="'+stroke+'" opacity="'+opacity+'"/>';
  const grid=path("M20 0V90 M40 0V90 M60 0V90 M80 0V90 M100 0V90 M120 0V90 M140 0V90 M0 15H160 M0 30H160 M0 45H160 M0 60H160 M0 75H160",k,.6,.14);
  const sun=(x,y,r)=>dot(x,y,r*1.55,a,.12)+dot(x,y,r*1.2,a,.2)+dot(x,y,r,a);
  const peaks=fill("M0 73 26 48 42 58 72 22 108 62 128 44 160 71V90H0Z",k,.16)+fill("M0 78 31 55 60 72 97 31 125 68 142 59 160 78V90H0Z",k,.62);
  const paperLines=repeat(5,i=>path("M21 "+(20+i*12)+"H139",k,1,.12));
  const cross=(x,y)=>translate(x,y,path("M-4 0H4M0 -4V4",k,1,.6));
  const ticks=(x,y,r,count=12)=>repeat(count,i=>rotate(i*360/count,x,y,path("M"+x+" "+(y-r)+"v"+(i%3?3:6),k,1.4,.7)));
  const person=(x,y,color)=>translate(x,y,dot(0,-17,7,color)+path("M0 -7V10L-9 24M0 10 10 24M-11 3 0 -5 9 1 16 -6",color,3.5));
  const contour=repeat(5,i=>translate(0,i*7,path("M-6 8Q17 -4 37 13T84 15T132 10T169 9",k,1.1,.28)));
  const frame=rect(23,12,114,66,6,p,1,k)+rect(23,12,114,13,5,k,.14)+[30,36,42].map(x=>dot(x,18,1.6,k,.76)).join("");
  const cube=(x,y,c)=>translate(x,y,fill("M0 0 19 -10 38 0 19 10Z",c)+fill("M0 0 19 10V30L0 20Z",c,.56)+fill("M38 0 19 10V30L38 20Z",c,.83));
  const arrow=(x,y)=>translate(x,y,path("M0 0 6 25 11 17 19 29 24 26 16 14 26 13Z",p,1.7,1,a));
  const point=(x,y)=>ring(x,y,6,a,1.8)+dot(x,y,3,a);
  const cog=(x,y,r,c,count)=>ring(x,y,r,c,7)+repeat(count,i=>rotate(i*360/count,x,y,rect(x-2.4,y-r-8,4.8,10,1,c)))+dot(x,y,4,c);
  const box=(x,y,w)=>rect(x,y,w,20,4,p,1,k)+rect(x+5,y+5,6,10,1,k,.7)+rect(x+15,y+6,w-20,2,1,k)+rect(x+15,y+11,w-24,2,1,k,.45);
  // Sample marks, glyphs and made-up measurements stay in the preview.
  // The renderer receives only the supporting geometry and neutral actor.
  const art=(base,actor,movement="drift",sample="",sampleActor="")=>({base,actor,movement,sample,sampleActor});
  switch (id) {
    case "nodes": return art(grid+path("M34 45H80V23H112M80 45V67H112",a,1.6)+box(10,35,40)+box(107,13,42)+box(107,57,42),sun(65,45,4)+dot(65,45,2,p),"transmit");
    case "cut-zoom": return art(paperLines+path("M15 36Q37 11 63 27T135 25M16 58Q38 33 65 49T137 47",k,2)+repeat(8,i=>path("M"+(25+i*14)+" 66l8 -13",k,1,.4)),
      path("M95 57 116 75",k,7)+dot(78,39,25,p,1,k,3)+ring(78,39,21,a,1)+path("M63 38 74 31 87 37 86 49 74 53 63 46ZM74 31V22M87 37 96 33",a,2),"scan");
    case "compare-fold": return art(rect(20,13,120,64,5,k,.09)+dot(57,45,19,k)+ring(104,45,20,a,4)+path("M96 45h16M104 37v16",a,3),path("M80 8V82",k,1.8)+dot(80,45,8,k)+path("M75 45H85M77 43 75 45 77 47M83 43 85 45 83 47",p,1.3),"scan");
    case "gears": return art(grid+path("M13 13H48M111 77h36",k,1.2,.5)+rotate(15,107,39,cog(107,39,14,k,12)),cog(61,39,21,a,16),"spin");
    case "ink": return art(paperLines+path("M50 34 78 19 107 34 79 50ZM50 34V58L79 72 107 57V34M79 50V72M25 52Q24 19 55 18M48 13 56 18 49 24M115 47Q135 53 120 69",k,2.3)+repeat(5,i=>path("M"+(55+i*4)+" "+(40+i*2)+"l-1 15",k,1,.52)),path("M38 56C31 21 105 5 116 41S66 84 43 64Q30 55 40 43",a,2.3),"trace");
    case "ocean": return art(grid+cross(21,15)+cross(139,75)+path("M50 15V75M110 15V75M32 44H128M81 7V83",k,.9,.65)+ring(80,45,28,k)+ticks(80,45,32),path("M80 17 104 59H56ZM80 17V59",a,2.3)+ring(80,45,14,a),"spin");
    case "chalk": return art(path("M12 76H148",k,2.2,.9)+rect(107,71,19,4,1,a),path("M30 64Q22 35 50 18T102 37Q116 71 80 70T32 59M34 65 43 68",a,2.5),"trace",path("M33 60 68 16 103 60ZM68 16V60M62 60V54H68M107 20h20M107 26h20M114 45l5 6 14 -16",k,2.2,.9));
    case "ruler": return art(grid+ring(80,46,27,k,1)+path("M25 61H135M54 70 80 19 108 70M33 50Q59 10 87 17M73 17Q103 10 126 50",k,1.2),path("M80 46 108 46 99 50M80 46V19",a,2.3)+dot(80,46,3,a)+dot(108,46,3,a),"swing");
    case "cards": return art(rotate(-14,75,46,rect(38,19,68,52,5,k,.6))+rotate(12,85,47,rect(52,18,68,52,5,k)),rect(45,16,70,56,6,a)+path("M68 43 77 52 95 33",p,4)+fill("M101 72V58H115Z",k,.35),"lift");
    case "formula": return art(grid,path("M40 64Q78 90 121 61L117 70M121 61 110 62M42 26Q54 11 75 20",a,2.2),"trace",path("M37 36 52 53M52 36 37 53M64 45H78M71 38V52M89 42H103M89 48H103",k,3)+ring(121,45,10,a,3));
    case "lab": return art(path("M14 75H146M37 17H61M44 17V38L27 66Q23 73 32 73H67Q75 73 71 66L54 38V17M92 27H130M95 27V68Q95 73 101 73H121Q127 73 127 68V27M96 34H104M96 40H101",k,2)+fill("M39 52Q51 46 60 52L69 69H29Z",a)+rect(98,48,26,22,2,k,.7),dot(50,44,3,a)+ring(45,34,3,a)+dot(112,41,3,k)+ring(118,33,2,k),"rise");
    case "syllable": return art(rect(18,23,37,37,4,k,.13)+rect(61,23,37,37,4,k,.13)+rect(104,23,37,37,4,k,.13),path("M19 64v5h55l6 6 6 -6h54v-5",a,2.4),"trace",path("M28 50 36 32 45 50M31 44H42M73 51V32H82Q92 38 82 41Q94 47 82 51ZM73 41H82M130 35Q115 26 115 42T130 48",k,2.8));
    case "dynasty": return art(path("M12 46H48C65 46 57 24 75 24H93Q104 24 109 37T129 46H150M48 46C65 46 57 67 75 67H93Q104 67 109 55T129 46",a,2)+[22,48,129].map(x=>dot(x,46,3.3,k)).join("")+repeat(14,i=>path("M"+(14+i*10)+" 79v-5",k,1,.45)),sun(83,24,5)+sun(83,67,5)+path("M83 31V60",a,1.3,.65),"pulse");
    case "scroll": return art(dot(105,25,13,a,.85)+peaks+fill("M0 68Q45 48 88 78T168 63V90H0Z",k,.74)+rect(21,13,10,16,1,a),path("M22 79Q52 63 81 71T141 63",p,2.5),"trace");
    case "archive": return art(rect(19,9,122,72,1,k,.1)+repeat(9,i=>rect(24+i*13,12,7,4,1,k,.62)+rect(24+i*13,74,7,4,1,k,.62))+path("M49 38 80 22 111 38ZM50 65H110M55 60H105",k,2)+repeat(5,i=>rect(58+i*10,41,4,17,0,k,.74)),fill("M21 71 76 19H115L60 71Z",a,.38),"scan");
    case "relic": return art(path("M20 76H140M36 72H124",k,1,.53)+fill("M65 16H95Q83 27 99 39T94 69H66Q45 51 61 39T65 16Z",k,.85),path("M63 18H97M61 40Q80 46 99 40M59 48Q80 53 101 48M67 66H93",a,3.5)+path("M73 23Q76 36 66 44T70 61",p,1.5,.7),"pulse");
    case "chronicle": return art(rotate(-8,80,45,rect(32,17,97,64,0,k,.24))+rect(33,11,94,67,0,p,1,k)+rect(40,18,80,8,0,k)+rect(40,32,38,22,0,k,.8)+repeat(6,i=>path("M84 "+(33+i*5)+"h34",k,1,.8))+path("M40 59H77M40 65H118M40 70H93",k,1.4),path("M81 43 121 41M40 70H88",a,3),"trace");
    case "seal": return art(ring(80,45,36,a,.8,.55)+cross(23,18)+cross(137,72),rotate(-7,80,45,rect(54,19,52,52,5,k)+path("M63 27V62H74V38H68V51M71 28H80V61M89 27H98V44H89V62H98V53M86 35H92",p,4)),"stamp");
    case "night-map": return art(contour+path("M1 76Q45 49 78 69T164 48",k,2,.24)+dot(25,62,4,a)+dot(128,23,4,a)+point(80,42),path("M25 62Q28 25 65 38T105 32 128 23",a,2.4),"trace");
    case "atlas": return art(contour+peaks+path("M11 85Q31 74 68 71T117 60 156 42",a,5,.6)+dot(120,22,10,k,.7),path("M22 67Q51 37 82 56T134 33",k,2.2),"trace");
    case "metro": return art(path("M10 63H47L83 27H150",k,5)+path("M36 10V25L79 68H150",a,5)+[[26,63],[83,27],[114,27],[36,21],[100,68],[133,68]].map(([x,y])=>dot(x,y,3,p,1,k,1.5)).join(""),dot(64,46,8,p,1,k,2.5)+dot(64,46,4,a),"pulse");
    case "sail": return art(contour+ring(115,39,26,k,1,.6)+ticks(115,39,29)+path("M10 78Q39 64 48 42T90 23",k,1.5),fill("M115 11 121 39 115 66 109 39Z",a)+fill("M94 39 115 34 136 39 115 44Z",k),"swing");
    case "contour": return art(contour+fill("M10 78 37 52 59 61 84 43 115 68 126 55 150 78Z",k,.7)+path("M10 78H150M84 18V78",k,1,.4),path("M10 78 37 52 59 61 84 43 115 68 126 55 150 78",a,2.4),"trace");
    case "travel": return art(paperLines+rotate(-10,58,47,rect(24,21,66,52,2,k)+rect(29,26,56,35,0,p)+fill("M29 61 47 42 58 53 69 36 85 61Z",a)+dot(42,35,5,a))+path("M85 65Q132 75 125 42",k,1.5),fill("M121 52Q91 17 121 14Q151 17 121 52Z",a)+dot(121,28,6,p),"lift");
    case "cursor": return art(frame+rect(30,31,26,40,2,k,.15)+repeat(3,i=>rect(35,37+i*10,15,3,1,k,.56))+rect(64,31,60,8,2,k,.3)+rect(64,46,42,17,4,a)+rect(73,53,24,3,1,p),arrow(94,49),"click");
    case "console": return art(frame+path("M34 36 40 40 34 44M34 54 40 58 34 62M50 40H75M82 40H111M50 58H82",k,2.6),rect(87,51,7,14,1,a),"blink");
    case "tunnel": return art(path("M0 0 160 90M0 90 160 0",k,.9,.45)+[0,1,2,3].map(i=>rect(5+i*20,3+i*11,150-i*40,84-i*22,3,p,1,k)).join(""),path("M46 25H114V65H46ZM68 38H92V52H68Z",a,2.5),"zoom");
    case "orbit": return art(repeat(3,i=>rotate(-20,80,45,'<ellipse cx="80" cy="45" rx="'+(43+10*i)+'" ry="'+(14+4*i)+'" fill="none" stroke="'+k+'" stroke-opacity=".38"/>'))+sun(80,45,18)+fill("M79 27A18 18 0 0 1 79 63Q103 45 79 27",p,.42),dot(130,27,5,k),"orbit");
    case "signal": return art(grid+path("M10 45H150",k,1,.5)+ring(82,45,29,a,1,.24),path("M10 45H34L45 38 52 53 59 45H67L77 14 88 75 99 34 107 45H150",a,2.8),"trace");
    case "block": return art(cube(41,42,k)+cube(81,42,k)+cube(61,53,k),cube(61,26,a),"lift");
    case "news": return art(path("M22 16V73H142",k,1.4,.6)+path("M22 34H140M22 53H140",k,.7,.24),path("M99 14 108 8M104 22H119",a,2),"pulse", [19,36,27,51,33].map((h,i)=>rect(32+i*22,72-h,13,h,1,i===3?a:k,i===3?1:.72)).join(""));
    case "editorial": return art(path("M15 12H145M15 76H145M73 19V70",k,1),path("M87 45H65L57 53",a,2),"scan",
      rect(16,20,42,5,0,k)+repeat(7,i=>rect(16,33+i*5,49-i%3*5,1.8,0,k,.65))+dot(108,45,23,k,.18),
      fill("M108 45V19A26 26 0 1 1 82 45Z",a)+dot(108,45,10,p));
    case "slope": return art(grid+path("M18 12V73H145",k,1.5,.6),point(100,32)+path("M100 40V73",a,1.2),"pulse",path("M22 64 43 46 65 56 100 32 116 38 140 15",k,2.8));
    case "matrix": return art(cross(20,14)+cross(140,76),path("M87 17H138V73H87ZM87 62 77 70",a,2),"trace",repeat(40,i=>dot(31+i%8*14,21+Math.floor(i/8)*12,4,i%8>=5?a:k,i%8>=5?1:.5)));
    case "dial": return art(path("M30 68A50 50 0 0 1 130 68",k,5,.4),dot(80,68,7,a)+dot(80,68,2,p),"dial",
      repeat(13,i=>rotate(i*15-90,80,68,path("M80 23v7",k,1.6,.9))),fill("M75 66 116 39 85 72Z",a)+dot(80,68,7,a)+dot(80,68,2,p));
    case "stream": return art(path("M17 9V81M143 9V81",k,1,.4),point(80,30),"pulse",
      rect(17,24,10,42,2,k)+rect(133,9,10,27,2,k)+rect(133,54,10,15,2,k)+path("M27 58C74 58 74 61 133 61",k,14,.55),
      path("M27 37C74 37 74 22 133 22",a,25,.94));
    case "stick": return art(path("M19 72H141",k,1.3,.5)+person(52,47,k)+person(107,47,a)+path("M68 36Q81 18 94 36",k,1.5,.5),dot(80,27,6,a),"toss");
    case "shadow": return art(sun(93,38,26)+fill("M0 51Q55 76 160 58V90H0Z",k,.76)+path("M18 72 30 12M26 29 7 7M25 40 50 13",k,5,.85),person(85,42,p),"walk");
    case "puppet": return art(path("M53 11H106M57 11V49M102 11V41",k,1.4)+dot(80,27,11,k)+rect(69,40,22,21,5,a)+path("M75 59 65 76M86 59 96 76",k,6)+dot(80,45,2,p),path("M56 51 65 55 72 44M88 44 97 55 103 41",k,5)+dot(65,55,3.4,a)+dot(97,55,3.4,a),"swing");
    case "paper": return art(dot(90,29,17,a)+peaks+fill("M0 60Q21 41 42 73T108 68Q143 43 160 60V90H0Z",k,.7),fill("M0 81Q54 50 87 79Q103 91 160 67V90H0Z",k),"pan");
    case "comic": return art(fill("M0 0H67L37 90H0ZM132 0H160V90H99Z",k)+repeat(6,i=>path("M0 "+(12+i*12)+"l35 "+(20-i*7),p,1.4,.78)),fill("M79 7 87 27 124 15 109 37 139 49 104 57 100 79 79 65 48 78 54 56 23 46 60 34Z",a)+path("M84 28 80 48M78 57 77 59",k,6),"stamp");
    case "mono": return art(rect(0,10,160,70,0,k,.08)+dot(104,36,19,k)+path("M24 78V39L60 25V78M37 78V47H52V78",k,3,.48)+fill("M63 80 96 58 160 44V80Z",k,.35),fill("M13 80 70 10H104L47 80Z",k,.18),"scan");
    case "teardown": return art(grid+path("M80 8V83M42 27V65M118 27V65",k,1,.45)+fill("M42 63 80 46 118 63 80 80Z",k,.58)+fill("M42 46 80 29 118 46 80 63Z",k),fill("M42 28 80 11 118 28 80 45Z",a)+fill("M42 28 80 45V51L42 34ZM118 28 80 45V51L118 34Z",a,.65),"lift");
    case "demo": return art(frame+rect(31,31,32,39,3,k,.12)+path("M38 40H55M38 47H53M38 54H49",k,2)+rect(70,31,58,16,3,k,.14)+rect(70,53,58,17,3,a,.32),dot(100,51,18,a)+path("M92 51 98 57 109 44",p,3.2),"stamp");
    case "glass": return art(path("M34 71H127M44 76H116",a,1,.58)+fill("M48 33 80 12 112 33 101 69H60Z",a,.17)+path("M48 33 80 12 112 33 101 69H60ZM48 33 80 45 112 33M80 45V69M59 69 80 12 101 69",k,1.1,.72),fill("M75 16 80 12 63 68H59Z",a)+fill("M87 19 98 25 78 68H71Z",k,.42),"scan");
    case "tactile": return art(paperLines+repeat(6,i=>translate(0,i*4,path("M30 43Q47 26 78 46T132 43",k,2,.38+i*.1))),rotate(22,90,31,rect(68,17,40,24,12,a)+ring(98,29,9,p,2)+dot(98,29,3,p)),"lift");
    case "studio": return art(path("M28 69H132M38 75H122",k,.9,.5)+rotate(-16,80,45,repeat(7,i=>translate(i*6,0,'<ellipse cx="60" cy="40" rx="19" ry="26" stroke="'+k+'" fill="'+p+'"/>'))),rotate(-16,80,45,ring(97,40,16,a,3)+sun(97,40,6)),"pulse");
    case "peach": return art(dot(60,40,25,k,.13)+dot(107,33,11,a,.5)+rect(44,72,72,5,2,k,.18),dot(80,46,23,a)+dot(72,36,6,p,.7)+path("M76 51Q84 58 91 49",k,2.5),"lift");
    case "ribbon": return art(path("M19 56C24 -7 92 13 81 50S141 90 144 32",k,10,.35),path("M15 55C41 87 54 14 87 21S100 79 140 40",a,8),"trace");
    case "prism": return art(path("M47 68 80 13 113 68ZM10 42H63L98 45",k,2)+fill("M47 68 80 13 113 68Z",k,.12),repeat(5,i=>path("M98 45 152 "+(16+i*13),i===2?k:a,2,.52+i*.1)),"trace");
    case "stamp": return art(ring(80,45,35,k,1)+ticks(80,45,32,18)+cross(17,44)+cross(143,44),dot(80,45,23,a)+fill("M80 27 85 39 98 40 88 49 90 61 80 54 69 61 72 49 62 40 75 39Z",p),"stamp");
    case "soundwave": return art(path("M12 45H148",k,1.4,.45)+ring(80,45,37,a,.7,.4),repeat(21,i=>{const h=4+Math.round(24*Math.abs(Math.sin(i*.64))*(1-Math.abs(i-10)/12));return rect(18+i*6,45-h,4,h*2,2,i%4?k:a);}),"scale");
    case "kinetic": return art(path("M15 18H145M15 72H145",k,.8,.5),rect(24,62,112,4,0,a),"scan",
      fill("M32 35H52V59H32ZM63 35H75V59H63ZM99 35H116V59H99Z",a,.28),
      rotate(-6,80,45,fill("M23 63V28H34L44 44 54 28H65V63H54V44L44 59 34 44V63ZM73 28H84V63H73ZM92 28H106L114 38 122 28H136L121 45 136 63H122L114 53 106 63H92L107 45Z",k)));
    case "print": return art(cross(21,16)+cross(139,74)+dot(73,42,28,k)+fill("M81 26 114 68H49Z",p),dot(89,46,27,a,.82)+fill("M84 29 110 67H56Z",k,.85),"register");
    default: return null;
  }
}
