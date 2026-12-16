import {directSpec,filmSpec,SPEC_FILE} from "./film-spec.js";
import {templateOutline,templateLayout} from "./template-story.js";
import {syncTemplateAction} from "./template-motion.js";
import {lessonScene,syncLessonLabels} from "./lesson-scenes.js";
import {chapterTimes} from "./film-pacing.js";
import {templateArrangement,filmMusic,chapterMusic} from "./film-score.js";
import {timedGuide} from "./film-guide.js";
import {openFilmById} from "./open-films.js";
import {openLoop} from "./open-loops.js";
import {openScene} from "./open-scenes.js";
import {variableDescription,validVariables} from "./film-variables.js";
import {chapterArt} from "./film-chapters.js";
import {remixDefaults,chartSummary} from "./film-remix.js";
import {defaultBed,mixPlan} from "./audio-plan.js";
import { canvasSize, previewDocument, sceneDocument } from "../domain/studio/animation-templates.js";
import { cleanScore } from "./animation-score.js";
import { recipeText, templateDirection } from "./film-templates.js";

const many = (n, make) => Array.from({ length:n }, (_, i) => make(i)).join("");
const circle = (x,y,r,color,extra="") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${extra}/>`;
const line = (d, color, width=3, attrs="") => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" ${attrs}/>`;
const escape = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const starField = many(85,i=>circle(i*i*31%1220-610,i*239%1220-610,i%3+1,"#ccdfff",`opacity="${.2+(i%7)/10}"`));
const glow = `<radialGradient id="glow"><stop stop-color="#ffca89"/><stop offset=".48" stop-color="#fc7240" stop-opacity=".55"/><stop offset="1" stop-color="#6f224e" stop-opacity="0"/></radialGradient>`;

// True standalone SVG loops. Every period divides the project duration, including phase offsets.
export function loopArtwork(id, width, height, duration,variant,title) {
  if (variant && !validVariables(id,variant)) throw new Error("Invalid artwork parameters");
  const open=openFilmById.get(id);
  if(open?.kind==='svg') return openLoop(open,width,height,duration,variant,title);
  const turn = (from=0,delta=360) => `<animateTransform attributeName="transform" type="rotate" from="${from}" to="${from+delta}" dur="${duration}s" repeatCount="indefinite"/>`;
  const ping = (key,values,phase=0,count=1) => `<animate attributeName="${key}" values="${values}" dur="${duration/count}s" begin="-${(phase*duration/count).toFixed(3)}s" repeatCount="indefinite"/>`;
  const bob = (phase, dy) => `<animateTransform attributeName="transform" type="translate" values="0 0;0 ${dy};0 0" dur="${duration/2}s" begin="-${(phase*duration/2).toFixed(3)}s" repeatCount="indefinite"/>`;
  let content, paper;
  if (id === "orbit") {
    paper="#081125";
    // The same ellipse is drawn behind and in front of the limb. Its twin
    // switches depth only at the far tips, where neither image is occluded.
    const radius=variant?.radius ?? 112,period=duration/(variant?.turns || 1);
    const probe=variant?.satellite==="probe"?`${circle(0,0,31,"#c9ffff")}${circle(0,-6,16,"#295b81")}${line('M-34 0H34','#518cca',5)}`:
      variant?.satellite==="star"?'<path d="M0 -44L12 -12L44 0L12 12L0 44L-12 12L-44 0L-12 -12Z" fill="#fff8ae" stroke="#fff" stroke-width="3"/>':null;
    const satellite=front=>`<g><animateMotion path="M-354 0A354 ${radius} 0 1 1 354 0A354 ${radius} 0 1 1 -354 0Z" dur="${period}s" rotate="auto" repeatCount="indefinite"/>
      <animate attributeName="opacity" calcMode="discrete" values="${front?"0;1;0":"1;0;1"}" keyTimes="0;0.5;1" dur="${period}s" repeatCount="indefinite"/>
      ${probe || `<g transform="rotate(90)">${circle(0,0,17,"#effcff")}<path d="M-53 -13h34v26h-34zM19 -13h34v26h-34z" fill="#70cce9" stroke="#e2f9ff" stroke-width="3"/>
      ${line("M-35 -12V12M35 -12V12M-53 0H-18M18 0H53","#287291",2)}${circle(0,0,6,"#ff864f")}</g>`}</g>`;
    content=`<defs>${glow}<radialGradient id="sun" cx="18%" cy="7%" r="95%"><stop stop-color="#fffac6"/><stop offset=".35" stop-color="${variant?.color || "#ffb367"}"/><stop offset=".66" stop-color="#ce4532"/><stop offset=".91" stop-color="#45153e"/><stop offset="1" stop-color="#120e25"/></radialGradient><clipPath id="limb">${circle(0,0,208,"white")}</clipPath></defs>
      ${starField}${circle(0,0,440,"url(#glow)")}<g transform="rotate(${variant?.tilt ?? -25})">${many(8,i=>`<ellipse rx="${272+i*16}" ry="${radius-27+i*5}" fill="none" stroke="#ffcd90" stroke-width="${i===5?8:2}" opacity=".55"/>`)}
      <ellipse rx="354" ry="${radius}" fill="none" pathLength="100" stroke="#f1ecda" stroke-width="3" stroke-dasharray="1.5 1.625">${ping("stroke-dashoffset","0;-100")}</ellipse>
      ${satellite(false)}${circle(0,0,208,"url(#sun)")}<g clip-path="url(#limb)"><g>${turn()}${many(40,i=>line(`M-230 ${i*13-265}q110 31 180 -5t300 10`,i%3?"#742653":"#ffe89e",i%7+1,'opacity=".14"'))}</g></g>
      ${many(8,i=>line(`M-${272+i*16} 0a${272+i*16} ${radius-27+i*5} 0 1 0 ${544+i*32} 0`,"#ffdca5",i===5?8:2,'opacity=".8"'))}
      ${satellite(true)}</g>`;
  } else if (id==="echo") {
    paper="#17112a";
    content=`<defs><linearGradient id="sound" x2="0" y2="1"><stop stop-color="#feab7e"/><stop offset=".52" stop-color="#fe5da9"/><stop offset="1" stop-color="#6254dc"/></linearGradient></defs>
      ${many(45,i=>`<g transform="translate(${(i-22)*27} 0)"><g>${bob(i/45,30)}<rect x="-9" y="-32" width="18" height="64" rx="9" fill="url(#sound)">${ping("height",`64;${150+i%7*61};64`,i/45,4)}${ping("y",`-32;-${75+i%7*30.5};-32`,i/45,4)}</rect></g></g>`)}${line('M-690 0H690','#fff',1,'opacity=".7"')}`;
  } else if (id==="stairs") {
    paper="#ede9fa";
    content=many(6,j=>many(6,i=>`<g transform="translate(${(i-j)*70} ${(i+j-5)*36})"><g>${bob((i+j)/10,-116)}<path d="M-69 0v85l69 36V36Z" fill="#765dd9"/><path d="M69 0v85l-69 36V36Z" fill="#453693"/><path d="M-69 0 0 -36 69 0 0 36Z" fill="${i===j?'#ff9051':'#c3b6ff'}" stroke="#f9f4ff" stroke-width="3"/></g></g>`));
  } else if (id==="eclipse") {
    paper="#110f1e";
    content=`<defs>${glow}</defs>${starField}${circle(0,0,510,"url(#glow)")}<g>${turn()}${many(108,i=>line(`M0 -204V-${216+(i*421)%114}`,'#ffb668',i%3+1,`opacity=".4" transform="rotate(${i*360/108})"`))}</g>${circle(0,0,214,'#fff5db')}<circle r="214" fill="#130f20">${ping('cx','-490;0;490;0;-490')}</circle>`;
  } else if (id==="wind") {
    paper="#f6f1e2";
    content=many(8,i=>`<path transform="translate(0 ${i*19-67})" d="M-385 63C-200 -212 9 356 124 14S-258 -55 -74 37Q134 147 380 -116" fill="none" stroke="${i===0?'#df532e':'#163f42'}" stroke-width="${i===0?15:3}" stroke-linecap="round" pathLength="100" stroke-dasharray="64 36">${ping('stroke-dashoffset','0;-100',i*.012)}</path>`);
  } else if (id==="petal") {
    paper="#451729";
    content=`${circle(0,0,381,"none",'stroke="#ffbe90" stroke-width="2"')}<g>${turn()}${many(12,i=>`<g transform="rotate(${30*i})"><ellipse rx="57" ry="158" cy="-138" fill="${i%2?'#f78c78':'#ffe0a9'}" opacity=".83">${ping('cy','-138;-190;-138',i/12,2)}${ping('rx','57;98;57',i/12,2)}</ellipse></g>`)}</g>${circle(0,0,70,'#ff993a')}${circle(0,0,45,'#892438')}`;
  } else throw new Error("Unknown loop");
  const scale = Math.min(width,height)/900;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${paper}"/><g transform="translate(${width/2} ${height/2}) scale(${scale})">${content}</g></svg>`;
}

// A motif is animated in its own coordinate space. Outer groups own static rotations;
// nested nodes receive exactly one track per property from the shared timeline.
function motif(id, chapter, zh,chart,variant) {
  const sand="#ffdd99", snow="#fff9ed", sea="#70ece0", red="#ff815c";
  const reveal = 'pathLength="1" stroke-dasharray="1" class="trace"';
  const label = (x,y,s,color=snow,n=32) => `<text x="${x}" y="${y}" fill="${color}" font-size="${n}" font-weight="700" text-anchor="middle">${s}</text>`;
  const chapterVisual=chapterArt(id,chapter,zh,{many,line,circle,label,reveal,snow,sand,sea,red,escape},variant);
  if (chapterVisual) return chapterVisual;
  switch(id) {
    case "pulse": {
      const {values,unit,source}=chart;
      const {high,low,spread,ties}=chartSummary(values);
      const x=i=>i*51-280,y=value=>138-300*value/(high || 1);
      const scale=many(6,i=>line(`M-307 ${138-i*60}H307`,snow,1,'opacity=".26"'));
      const sourceText=`${unit}  /  ${source}`;
      const credit=label(0,236,escape(sourceText),snow,Math.max(11,Math.min(23,Math.floor(630/sourceText.length))));
      if(chapter===1) {
        const curve=values.map((v,i)=>`${i?'L':'M'}${x(i)} ${y(v)}`).join('');
        const maxima=values.map((v,i)=>v===high?circle(x(i),y(v),13,red,'class="step"'):'').join('');
        return scale+line(curve,sea,6,reveal)+maxima+`<g class="detail">${label(0,-208,`${ties>1?(zh?'并列最高':'TIED HIGH'):(zh?'峰值':'PEAK')}  ${high}`,red,34)}</g>`+credit;
      }
      if(chapter===2) {
        if (spread===0) return line("M-281 0H281",sea,7,reveal)+label(0,-39,String(high),snow,36)+
          `<g class="detail">${label(0,113,zh?"极差  0":"RANGE  0",sand,38)}</g>`+credit;
        const ends=[low,high].map((v,i)=>line(`M-281 ${i? -94:94}H148`,i?red:sea,6,reveal)+
          label(-127,i?-126:69,String(v),snow,36)).join('');
        return ends+line('M159 -94H207V94H159',sand,7,reveal)+
          `<g class="detail">${label(0,188,`${zh?'极差':'RANGE'}  ${spread}`,sand,38)}</g>`+credit;
      }
      const bars=values.map((v,i)=>{
        const height=138-y(v);
        return `<g transform="translate(${x(i)} 138)"><rect class="column" x="-15" y="${-height}" width="30" height="${height}" rx="3" fill="${sea}"/></g>`+
          label(x(i),171,String(i+1),snow,18);
      }).join('');
      const empty=high===0?many(12,i=>circle(x(i),138,5,sea)):'';
      return scale+bars+empty+credit;
    }
    case "loom":return `<g class="spin">${many(21,i=>`<ellipse rx="62" ry="152" cy="-111" fill="none" stroke="${i%3?snow:red}" stroke-width="3" transform="rotate(${360/21*i})" ${reveal}/>`)} </g>`;
    case "garden":return `<g class="spin">${circle(0,0,123,"#235e56")}${many(14,i=>`<g transform="rotate(${i*360/14})"><g class="step"><path d="M0 -115Q-92 -198 8 -236Q55 -181 0 -115Z" fill="${i%2?sea:sand}"/>${line('M0 -115L2 -215','#215451',3)}</g></g>`)}</g>`;
    default:throw new Error("Unknown motion study");
  }
}

// The gallery and the editable copy are compiled from exactly the same timeline.
function shot(item, chapter, width, height, seconds, title, zh,chart,variant) {
  const tall=height>=width, type=Math.round(Math.min(width/(zh?12:16),height/9,83));
  const tool=item.icon && chapter!==1 && !["song","lunar","pulse","waves"].includes(item.id);
  const art=motif(item.id,chapter,zh,chart,variant);
  const tracks=[];
  function motion(target,from,to,start=0,length=1,ease="inOut",spread=0) {
    const matches=art.split(`class="${target}"`).length-1;
    if(!matches && !["plate","copy","badge","mark"].includes(target)) return;
    tracks.push({target:`.${target}`,start:start*seconds,duration:length*seconds,from,to,ease,
      ...(spread && matches>1 ? {stagger:seconds*spread/(matches-1)} : {})});
  }
  motion("blast",{y:54},{y:-129},.06,.87,"in");
  motion("revolve",{rotate:-51},{rotate:216},0,1,"linear");
  motion("door",{x:0},{x:-109},.14,.63,"inOut");
  motion("cupLeft",{x:0},{x:-83},.08,.57,"inOut");
  motion("cupRight",{x:0},{x:83},.08,.57,"inOut");
  motion("mesh",{x:0,rotate:0},{x:32,rotate:50},.08,.65,"inOut");
  motion("opposite",{y:131,opacity:.1},{y:0,opacity:1},.08,.58,"inOut");
  motion("noise",{y:-131,opacity:.3},{y:0,opacity:1},.08,.58,"inOut");
  motion("opening",{scale:1,rotate:0},{scale:5.7,rotate:8},.53,.47,"in");
  motion("branch",{scale:.04,opacity:.36},{scale:1,opacity:1},.14,.55,"out",.25);
  motion("chalk",{strokeDashoffset:1},{strokeDashoffset:0},.02,.38,"linear",.42);
  motion("look",{x:-4},{x:6},.28,.32,"inOut");
  motion("reply",{x:184,opacity:.1},{x:0,opacity:1},.1,.55,"out");
  motion("column",{scale:0},{scale:1},.03,.45,"out",.38);
  // Adjacent edits share a continuous camera path over the same plate.
  const platePose=n=>({scale:1.08+n*.05,x:n*8});
  motion("plate",platePose(chapter),platePose(chapter+1),0,1,"linear");
  motion("copy",{opacity:.12,y:36},{opacity:1,y:0},0,.27,"out");
  motion("mark",{opacity:chapter?.86:.36,scale:chapter?.97:.83},{opacity:1,scale:1},0,.43,"out");
  if(tool) motion("badge",{y:45,rotate:-16,opacity:0},{y:-12,rotate:7,opacity:1},.12,.7);
  motion("burst",{y:0},{y:-107},.08,.59,"out",.18);
  motion("fizz",{y:0,opacity:.45},{y:-190,opacity:1},.15,.58,"out",.24);
  motion("ping",{scale:.12,opacity:1},{scale:1.35,opacity:.12},.03,.52,"out",.44);
  motion("sail",{x:368,rotate:14},{x:0,rotate:-5},0,.62,"out");
  motion("drift",{x:58,y:-28,rotate:-4},{x:-51,y:20,rotate:6},0,1);
  motion("seed",{y:0,scale:.56},{y:item.id==="focus"?176:105,scale:1},.08,.68,"in");
  motion("spin",{rotate:item.id==="exposure"?-42:-12},{rotate:item.id==="loom"?80:18});
  motion("trace",{strokeDashoffset:1},{strokeDashoffset:0},.04,.57,"inOut",.29);
  motion("step",{scale:.12,opacity:0,y:22},{scale:1,opacity:1,y:0},item.id==="focus"?.38:.05,.26,"out",.28);
  motion("rain",{y:-130,opacity:.2},{y:item.id==="focus"?205:255,opacity:1},0,item.id==="focus"?.52:.77,"in",.2);
  motion("float",{y:119,opacity:.1},{y:-116,opacity:1},0,.75,"inOut",.23);
  motion("cursor",{x:-230,opacity:.2},{x:0,opacity:1},.32,.43,"inOut");
  motion("impact",{opacity:0,scale:.6},{opacity:1,scale:1},.7,.2,"out",.06);
  motion("detail",{opacity:0,y:32},{opacity:1,y:0},.42,.3,"out",.17);
  motion("aperture",{scale:chapter===0?.2:.45},{scale:chapter===0?.45:1},.05,.77);
  motion("moon",{x:68},{x:-68},0,1,"linear");
  const panel = chapter===1, reverse = chapter===2 && !tall;
  const style = ["history","story"].includes(item.genre)?'Georgia,"Noto Serif CJK SC",serif':'system-ui,sans-serif';
  const centered=["product","brand"].includes(item.genre);
  const headline=Math.round(Math.min(type,width*.76/Math.max(4,zh?title.length:Array.from(title).length*.56)));
  const layout=centered ? `
    .number{display:none}.copy{text-align:center;width:88%;left:6%;top:${chapter===2?73:9}%;letter-spacing:.04em}
    .mark{left:7%;width:86%;height:58%;top:${chapter===2?11:23}%}
    .shade{background:linear-gradient(${chapter===2?0:180}deg,#21131aba,transparent 90%),#29150e44}
    h1{font-size:${headline}px;font-weight:${item.genre==="brand"?400:800}}
    .badge{left:69%;top:${chapter===2?46:61}%;width:22%}` : item.id==="rain" ? `
    .plate{inset:4%;border:9px solid #17172b}.shade{background:linear-gradient(168deg,#040c2944,#071a35ba)}
    .copy{left:7%;width:86%;top:9%;background:#fff8e9;color:#212033;border:6px solid #17172b;box-shadow:10px 10px #f5b341;padding:3%;text-shadow:none}
    .number{display:none}h1{font-size:${headline}px;text-align:center}.mark{top:29%;height:55%}` :
    chapter===1 && !tall ? `
    .number{display:none}.copy{left:5%;top:6%;width:90%;text-align:center}
    h1{font-size:${headline*.78}px}.mark{top:17%;height:66%;width:94%;left:3%}
    .shade{background:${item.genre==="history"?"#2f211bc9":"#09152bdd"}}` :
    item.genre==="data" ? `.number{border-color:#82fbef;font-family:monospace}.mark{border:2px solid #8fe5ff44;background:#08203092;border-radius:22px}` :
    item.genre==="history" && !tall ? `.number{border-color:#da5641;color:#ffdd99}.copy{border-top:2px solid #ffd89e77;padding-top:3%}` : "";
  const html=`<div class="plate"${item.builtin?'':' data-film="art"'}></div><div class="shade"></div>
    <div class="mark"><svg width="100%" height="100%" viewBox="-400 -310 800 620">${art}</svg></div>
    ${tool?'<div class="badge" data-film="icon"></div>':''}
    <div class="copy"><div class="number">0${chapter+1}　/　03</div><h1>${escape(title)}</h1></div>`;
  const css=`.plate,.shade{position:absolute;inset:0;background:${item.builtin?vectorPaper(item):'#0e1622'}}.plate img,.badge img{width:100%;height:100%;object-fit:cover}.badge img{object-fit:contain}
    .shade{background:linear-gradient(${tall?'180':reverse?'270':'90'}deg,#080c14dc,#080f1840 90%),rgba(9,14,21,${panel?.64:.16})}
    .copy{position:absolute;left:${reverse?56:7}%;top:${tall?9:panel?23:29}%;width:${tall?86:38}%;color:#fff9ef;font-family:${style};text-shadow:0 2px 28px #080d1a9c}
    .number{font:700 ${Math.round(type*.34)}px system-ui;letter-spacing:.11em;border-left:5px solid #ff985e;padding-left:.6em;margin-bottom:.75em}
    h1{margin:0;font-size:${Math.min(type,Math.floor(width*(tall?.83:.37)/Math.max(4,(zh?title.length:title.length*.55)/(tall?2:3))))}px;line-height:1.2;overflow-wrap:anywhere;text-wrap:balance}
    .mark{position:absolute;left:${tall?4:reverse?2:43}%;width:${tall?92:55}%;height:${tall?56:82}%;top:${tall?30:7}%}
    .mesh,.opening{transform-origin:center;transform-box:fill-box}.branch{transform-origin:0% 50%;transform-box:fill-box}
    .column{transform-origin:50% 100%;transform-box:fill-box}
    .spin,.step,.impact,.aperture,.ping,.seed,.sail,.drift{transform-origin:center;transform-box:fill-box}
    .badge{position:absolute;left:${tall?68:reverse?4:77}%;width:${tall?24:16}%;aspect-ratio:1;top:${tall?66:61}%;filter:drop-shadow(0 18px 24px #0006)}${layout}`;
  return {html,css,tracks};
}

function music(item,length,index) {
  const chords={history:[45,41,48],explain:[50,45,43],class:[48,53,55],data:[38,45,41],product:[43,47,48],motion:[45,48,50],story:[53,48,50],brand:[50,48,46]};
  const root=chords[item.genre][index], count=item.genre==="data"?8:6;
  const cues=[{sound:"pad",note:root,start:0,duration:length,gain:.31},{sound:"air",start:0,duration:.55,gain:.22}];
  for(let j=0;j<count;j++) {
    cues.push({sound:j%4===3?"bell":"keys",note:root+[12,19,22,24,26,19,15,19][j],start:j*length/count,duration:Math.min(1.6,2*length/count),gain:j%4===3?.17:.32});
    if(j%2===0 && ["brand","product","motion","data"].includes(item.genre)) cues.push({sound:"kick",start:j*length/count,duration:.31,gain:.33});
  }
  return cleanScore(cues,length);
}
export function compileFilm(item,zh=true,options=remixDefaults(item,zh)) {
  const [width,height]=options.ratio==="4:5" ? [768,960] : canvasSize(options.ratio);
  const {duration:seconds,score,chart,captions,variant}=options;
  if (variant && !validVariables(item.id,variant)) throw new Error("Invalid motif");
  const title=options.title.trim();
  const brief=options.shots?.map(s=>s.title.trim()).join(" → ");
  const subject=variant?variableDescription(variant,zh):chart?(zh?`十二组数据柱形图，单位：${chart.unit}，来源：${chart.source}`:`Twelve bars in ${chart.unit}. Source: ${chart.source}`):(zh?item.motif:item.motifEn);
  const base={title,style:templateDirection(item),prompt:brief?`${title} · ${subject} · ${brief}`:variant?`${title} · ${subject}`:recipeText({...item,[zh?"title":"titleEn"]:title},zh),width,height,duration:seconds};
  if(item.kind==="svg")return {...base,svg:loopArtwork(item.id,width,height,seconds,variant,title),cues:score?music(item,seconds,0):[]};
  const windows=chapterTimes(options.shots,seconds);
  const settings=templateArrangement(item,windows.length);
  const guide=item.id==="dynasty-river"?{ink:"#f9edd3",accent:"#f4be6e",paper:"#101b22"}:null;
  const chapters=zh?["序","秦","汉","隋","宋","元明清","合卷"]:["Prologue","Qin","Han","Sui","Song","Yuan–Qing","Coda"];
  const rows=options.shots.map((s,i)=>({
    title:s.title.trim(),narration:s.narration.trim(),description:s.title.trim()+" · "+subject,
    duration:windows[i].duration,phraseCaptions:true,...(item.builtin || !item.art?{}:{film:item.id}),
    ...(guide?{waypoints:[{label:chapters[i],phrase:""}]}:{}),
    transition:!i || item.lesson || item.topic==="comic" || item.id==="match-cut"?"cut":"fade"
  }));
  const motion=item.motion || base.style.split("Motion: ")[1] || subject;
  const layout=item.id==="tcp-handshake"?(zh?"两端设备保持可见，消息沿中线传递":"Keep both endpoints visible around the message path"):
    item.id==="dynasty-river"?(zh?"山河长卷横向延展，时间线分合":"Branch and join the timeline across a continuous scroll"):subject;
  const outline=templateOutline(item,rows,zh,options);
  const story=outline?.story;
  if (story) rows.forEach((row,i)=>{
    const beat=story.beats[i],next=story.beats[i+1];
    row.description=beat.proof;
    row.intent=beat.point.slice(0,120);
    if (next) row.handoff=next.proof.length<=100?next.proof:rows[i+1].title+" · "+outline.phrases[i+1];
  });
  const plan=directSpec({
    ...(story?{story,templateStory:item.id}:{}),
    title,style:base.style,scenes:rows,arrangement:settings,...(item.lesson?{lesson:item.id}:{}),...(guide?{guide}:{}),
    bed:{...defaultBed},captions,originalMusic:score,effects:score,
    ...(chart?{chart}:{}),...(variant?{variant}:{}),directionTone:item.tone
  },{
    summary:story?story.question+" "+story.takeaway:subject,purpose:story?.takeaway || brief,
    visualDirection:{styleName:item.style,layout,motion,background:subject},
    scenes:rows.map((row,i)=>{
      const readability=zh?`「${row.title}」与插画、字幕同时可读`:`Keep “${row.title}” clear of artwork and subtitles`;
      const focusPhrase=outline?.phrases[i];
      return {layout:templateLayout(item,i,height>=width,zh,layout),
        ...(story?{beat:i+1,focusPhrase}:{}),
        animation:story?(zh?`说到「${focusPhrase}」时，${row.description}`:`On “${focusPhrase}” — ${row.description}`):row.title+" · "+motion,
        imagePlan:{subject:row.title},acceptance:story?[row.description,readability]:[readability]};
    })
  },{ratio:options.ratio,genre:item.genre,styleId:item.style,language:zh?"zh-CN":"en"});
  const {scenes}=plan;
  const musicBed=score?filmMusic(scenes,settings):[];
  const parts=scenes.map(({title,duration},i)=>{
    const part=item.lesson?lessonScene(item,i,width,height,windows[i],seconds,title,zh).part:
      item.adaptation?openScene(item,i,width,height,duration,title,zh,scenes,variant).part:
      shot(item,i,width,height,duration,title,zh,chart,variant);
    if (item.lesson) syncLessonLabels(item.id,i,scenes[i],part);
    else if (story) syncTemplateAction(item.id,scenes[i],part);
    const notes=chapterMusic(musicBed,windows[i].start,duration);
    if (score && (i===0 || item.genre==="product")) notes.push(...cleanScore([{sound:"air",start:0,duration:.55,gain:.18}],duration));
    return {...part,score:notes};
  });
  return {...base,plan,scenes,parts,windows,cues:parts.flatMap((part,i)=>part.score.map(c=>({...c,start:c.start+windows[i].start})))};
}

export function filmPreview(item,zh,pictures={},options) {
  const {width,height,duration,svg,scenes,parts,windows,cues,plan}=compileFilm(item,zh,options);
  const shots=scenes?.map((scene,i)=>({...scene,...parts[i],index:i+1,start:windows[i].start,ready:true}));
  const guide=timedGuide(shots,plan?.guide);
  if (guide) for (const scene of shots) Object.assign(scene,{guide,guideStart:scene.start});
  const captions=plan?.captions || "off";
  const content=svg || sceneDocument(shots,width,height,duration,captions,pictures);
  const tracks=mixPlan(plan || {},shots || [],cues,duration);
  return {width,height,duration,zh,svg:!!svg,demo:true,scenes:shots || [],pictures,captions,story:plan?.story,
    sources:parts && {[SPEC_FILE]:JSON.stringify(filmSpec(plan)),...Object.fromEntries(parts.map((p,i)=>[`scenes/${i+1}.json`,JSON.stringify(p)]))},
    preview:previewDocument(item.kind,content,false,"",duration),tracks};
}

const papers={history:'#8e5130',explain:'#165b75',product:'#a34724',story:'#7a4671',data:'#236682',class:'#276554',brand:'#7a3953'};
function vectorPaper(item) {
  return `radial-gradient(ellipse at 67% 38%,${papers[item.genre] || '#344566'},#101624 86%)`;
}
// A lightweight cover made from the same vector shapes as the first shot.
// Keep offscreen/reduced-motion tiles free of players and external images.
export function baseCover(item,zh) {
  const [width,height]=item.ratio==='4:5'?[768,960]:canvasSize(item.ratio);
  if(item.kind==='svg') return loopArtwork(item.id,width,height,item.duration,undefined,zh?item.title:item.titleEn).replace(/<animate(?:Transform|Motion)?\b[^>]*\/>/g,'');
  if(item.lesson) {
    const {shots}=remixDefaults(item,zh);
    return lessonScene(item,0,width,height,chapterTimes(shots,item.duration)[0],item.duration,shots[0].title,zh).svg;
  }
  if(item.adaptation) {
    const {shots}=remixDefaults(item,zh);
    return openScene(item,0,width,height,chapterTimes(shots,item.duration)[0].duration,shots[0].title,zh,shots).svg;
  }
  const tall=height>=width;
  const scale=Math.min(width*(tall?.88:.53)/800,height*.7/620);
  const artwork=motif(item.id,0,zh,remixDefaults(item,zh).chart);
  const title=escape(zh?item.title:item.titleEn);
  const size=Math.min(width*(tall?.82:.43)/Math.max(6,title.length*(zh?1:.6)),height*.083);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <defs><radialGradient id="paper" cx="67%" cy="38%" r="86%"><stop stop-color="${papers[item.genre] || '#344566'}"/><stop offset="1" stop-color="#101624"/></radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#paper)"/>
    <g transform="translate(${width*(tall?.5:.71)} ${height*(tall?.57:.5)}) scale(${scale})">${artwork}</g>
    <text x="7%" y="${tall?13:43}%" font-family="system-ui,sans-serif" font-size="${size*.45}" fill="#ffbb85" letter-spacing="3">01　/　03</text>
    <text x="7%" y="${tall?21:55}%" font-family="system-ui,sans-serif" font-size="${size}" font-weight="700" fill="#fffbf5">${title}</text></svg>`;
}
