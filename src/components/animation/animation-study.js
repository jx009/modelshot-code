import { cleanScore } from "../../lib/video/animation-score.js";
import {arrangement,filmMusic} from "../../lib/video/film-score.js";
import { canvasSize, previewDocument, sceneDocument } from "../../lib/domain/studio/animation-templates.js";

// Only original, local artwork. Never interpolate the user's brief or uploaded SVG here.
const repeat = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join("");
const stars = repeat(158, i => `<circle cx="${(i * 431 + i * i * 23) % 1280}" cy="${(i * 59 + i * i * 17) % 1280}" r="${i % 13 === 0 ? 2 : 1}" opacity="${0.15 + (i % 7) / 10}"/>`);
const terrain = repeat(28, i => `<path d="M-240 ${i*16-224}q80 ${25-i} 190 0t298 -6" fill="none" stroke="${i%3 ? '#350c31' : '#ffdfad'}" stroke-width="${i%5+2}" opacity=".15"/>`);
const art = `<defs>
  <radialGradient id="sun" cx="22%" cy="12%" r="86%"><stop stop-color="#fffac6"/><stop offset=".33" stop-color="#ffb367"/><stop offset=".68" stop-color="#dc5337"/><stop offset=".94" stop-color="#371938"/><stop offset="1" stop-color="#15132b"/></radialGradient>
  <radialGradient id="halo"><stop stop-color="#ff721f" stop-opacity=".55"/><stop offset="1" stop-color="#f34b29" stop-opacity="0"/></radialGradient>
  <clipPath id="surface"><circle r="204"/></clipPath>
</defs>
<circle r="348" fill="url(#halo)"/><g transform="rotate(-22)" fill="none" stroke="#ffd39d">
${repeat(6,i=>`<ellipse rx="${282+i*17}" ry="${75+i*5}" opacity="${i===3 ? .75 : .3}" stroke-width="${i===3 ? 10 : 1.4}"/>`)}
<circle r="204" fill="url(#sun)" stroke-width="2"/><g clip-path="url(#surface)">${terrain}</g>
${repeat(6,i=>`<path d="M-${282+i*17} 0a${282+i*17} ${75+i*5} 0 1 0 ${564+i*34} 0" opacity="${i===3 ? .95 : .6}" stroke-width="${i===3 ? 10 : 1.4}"/>`)}
</g>`;
const satellite = `<g fill="#ffedcf" stroke="#111429" stroke-width="2"><path d="M-60 -14H60V14H-60Z" fill="#60bdd3"/><path d="M-48 -14V14M-36 -14V14M-24 -14V14M24 -14V14M36 -14V14M48 -14V14M-60 0H60"/><rect x="-15" y="-21" width="30" height="42" rx="5"/><path d="M-14 -28Q0 -12 14 -28ZM0 -28V-40"/><circle cy="-40" r="4"/></g>`;

// Use the same palette as the generation brief. Only six-digit colors are
// accepted from the channel catalog. The actual artwork and layout stay local.
function finishStudy(base, scenes, style) {
  const { width, height, duration } = base;
  if (style && [style.paper, style.ink, style.accent].every(color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))) {
    const { paper, ink, accent } = style;
    const colors = {
      "#081019": paper, "#081328": paper, "#214556": paper,
      "#f4f7f6": ink, "#cae2e8": ink, "#fff8e9": ink, "#a3c2cf": ink, "#9dd6ef": ink,
      "#c3ddff": ink, "#88baca": ink, "#cceeff": ink, "#f0fffc": ink, "#fff": ink,
      "#ff995d": accent, "#ffad70": accent, "#ff975e": accent, "#ff9156": accent,
      "#64e5d1": accent, "#4ce1cc": ink, "#92deff": ink,
    };
    const tint = text => text.replace(/#[a-f0-9]{3,6}\b/gi, color => colors[color] ?? color);
    scenes = scenes.map(scene => ({ ...scene, html: tint(scene.html), css: tint(scene.css) }));
  }
  const sources = Object.fromEntries(scenes.map(({index, html, css, tracks}) => [
    `scenes/${index}.json`, JSON.stringify({ html, css, tracks }),
  ]));
  return { ...base, sources, scenes, preview: previewDocument("html", sceneDocument(scenes,width,height,duration)) };
}

// Keep the audible cancellation experiment in the sound lesson. Other
// examples and explicit choices audition the film sampler before creation.
function studyAudio(duration,subject,scoreStyle) {
  if (scoreStyle || subject!=="sound") {
    const style=scoreStyle || (subject==="history"?"guofeng":"orbit");
    const settings=arrangement({style},"explain",1,{identity:"study",subject});
    return [{kind:"score",cues:filmMusic([{duration}],settings),start:0,duration,loop:false,volume:1}];
  }
  const cues = [];
  const add = (sound, fraction, span, note, gain, endNote) => cues.push({ sound, start: fraction * duration, duration: span * duration, note, gain, endNote });
  for (let i = 0; i < 6; i++) {
    add("pad", i / 8, .126, 41, .48 - .035 * i);
    add("air", i / 8, .125, 60, .72 - .065 * i);
  }
  add("sweep", .44, .18, 50, .52, 66);
  add("bass", .68, .17, 41, .35);
  add("keys", .88, .12, 65, .21);
  add("bell", .92, .08, 72, .12);
  return [{ kind: "score", cues: cleanScore(cues, duration), start: 0, duration, loop: false, volume: 1 }];
}

export function animationStudy(kind, ratio, duration, zh, subject = "orbit", style,scoreStyle) {
  const [width, height] = canvasSize(ratio);
  const portrait = height >= width, k = Math.min(width/1280, height/720);
  const base = { width, height, duration, zh, demo: true, tracks: studyAudio(duration,kind==="html"?subject:"orbit",scoreStyle) };
  if (kind === "html" && subject === "history") return historyStudy(base,style);
  if (kind === "html" && subject === "sound") return soundStudy(base, style);
  const root = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#081328"/><g fill="#c3ddff">${stars}</g>`;
  if (kind === "svg") {
    const svg = `${root}<g transform="translate(${width/2} ${height/2}) scale(${Math.min(width,height)/900})">${art}
      <circle r="386" fill="none" stroke="#9cdde9" stroke-width="2" stroke-dasharray="3 12"/>
      <g><animateTransform attributeName="transform" type="rotate" from="-35" to="325" dur="${duration}s" repeatCount="indefinite"/>
      <g transform="translate(386 0) rotate(90)">${satellite}</g></g></g></svg>`;
    return { ...base, svg: true, preview: previewDocument("svg", svg, false, "", duration) };
  }
  const titles = zh ? [["卫星为什么", "不会掉下来？"], ["引力让它", "不断下落"], ["向前，也向下", "于是绕行"]] : [["Why stay", "in orbit?"],["Gravity", "pulls in"],["Free fall", "in orbit"]];
  const labels = zh ? ["轨道之谜", "引力", "环绕运动"] : ["Orbit", "Gravity", "Revolution"];
  const scenes = [];
  titles.forEach(([top, bottom], i) => {
    const length = duration / 3, x = portrait ? width/2 : width*.69, y = portrait ? height*.64 : height*.52;
    const size = portrait ? Math.min(width/920, height/1080) : k*.91;
    const diagram = i === 2 ? `<circle id="trail" r="315" transform="rotate(-90)" pathLength="1" stroke-dasharray="1" stroke="#92deff" stroke-width="3" fill="none"/><path d="M0 -315H172l-22 -14m22 14-22 14" fill="none" stroke="#ffad70" stroke-width="5"/>` : i === 1 ? `<path id="vector" d="M0 -330V-135m-18 -24 18 24 18 -24" stroke="#fff" fill="none" stroke-width="5" pathLength="1" stroke-dasharray="1"/>` : `<circle r="315" stroke="#92deff" stroke-dasharray="3 10" stroke-width="2" fill="none"/>`;
    const html = `${root}<g transform="translate(${x} ${y}) scale(${size})"><g id="planet">${art}</g>${diagram}<g id="craft"><g transform="translate(0 -315)">${satellite}</g></g></g></svg>
      <div class="caption"><div class="tag">${zh ? "天文手记" : "Orbital notes"} &nbsp; / &nbsp; 0${i+1}</div><div>${top}</div><div id="line">${bottom}</div></div>`;
    const css = `#planet,#craft{transform-box:view-box;transform-origin:0 0}.caption{position:absolute;top:${portrait ? 7 : 31}%;left:7%;font:750 ${Math.round(72*k)}px/1.23 system-ui;letter-spacing:-.035em;color:#fff8e9}.tag{font-size:${Math.round(21*k)}px;letter-spacing:.12em;color:#9dd6ef;margin-bottom:1.1em}#line{color:#ffad70}`;
    const tracks = [
      { target:"#planet", start:0, duration:length, from:{scale:i === 1 ? .48 : .9}, to:{scale:i === 1 ? .52 : 1}, ease:"inOut" },
      { target:"#craft", start:0, duration:length, from:{rotate:i === 0 ? -62 : 0}, to:i === 1 ? {y:115} : {rotate:i === 0 ? 0 : 360}, ease:"linear" },
      { target:"#line", start:length*.06, duration:length*.24, from:{y:22,opacity:.35}, to:{y:0,opacity:1} },
    ];
    if (i === 1) tracks.push({ target:"#vector", start:0, duration:length*.6, from:{strokeDashoffset:1}, to:{strokeDashoffset:0} });
    if (i === 2) tracks.push({ target:"#trail", start:0, duration:length, ease:"linear", from:{strokeDashoffset:1}, to:{strokeDashoffset:0} });
    scenes.push({ index:i+1, title:labels[i], start:i*length, duration:length, ready:true, html, css, tracks });
  });
  return finishStudy(base, scenes, style);
}

// Product illustration in a local coordinate space shared by all three shots.
const metal = `<defs>
  <radialGradient id="light" cx="50%" cy="50%"><stop stop-color="#214556"/><stop offset="1" stop-color="#081019"/></radialGradient>
  <linearGradient id="steel" x1="0" y1="0" x2=".9" y2=".6"><stop stop-color="#0a1721"/><stop offset=".24" stop-color="#839bae"/><stop offset=".38" stop-color="#d8e9ed"/><stop offset=".48" stop-color="#6b8b9b"/><stop offset=".81" stop-color="#263945"/><stop offset="1" stop-color="#547585"/></linearGradient>
  <linearGradient id="shell" x1=".2" x2=".8" y2="1"><stop stop-color="#c7d9dc"/><stop offset=".2" stop-color="#728d9f"/><stop offset=".65" stop-color="#233d50"/><stop offset="1" stop-color="#08101b"/></linearGradient>
  <radialGradient id="pad"><stop offset=".43" stop-color="#04060c"/><stop offset=".67" stop-color="#1d2e39"/><stop offset=".83" stop-color="#344857"/><stop offset="1" stop-color="#07101c"/></radialGradient>
  <radialGradient id="sensor"><stop stop-color="#fff6a9"/><stop offset=".24" stop-color="#ff994e"/><stop offset="1" stop-color="#ff7e3c" stop-opacity="0"/></radialGradient>
</defs>`;
const headset = `<g transform="rotate(18)">
  <path d="M-181 79C-244 -390 243 -392 185 74" fill="none" stroke="#060b11" stroke-width="56"/>
  <path d="M-181 62C-243 -390 242 -390 185 62" fill="none" stroke="url(#steel)" stroke-width="48"/>
  <path d="M-174 -85C-126 -312 137 -315 179 -85" fill="none" stroke="#0a1924" stroke-width="31"/>
  <path d="M-189 -85C-131 -328 145 -325 193 -85" fill="none" stroke="#c2f2ff" stroke-opacity=".62" stroke-width="2"/>
  <g transform="translate(-160 112) rotate(-10)"><rect x="-102" y="-121" width="150" height="240" rx="72" fill="url(#shell)"/>
    <ellipse rx="92" ry="139" fill="url(#pad)"/><ellipse rx="42" ry="79" fill="#050c14" stroke="#14212b" stroke-width="6"/>
    <ellipse rx="80" ry="125" fill="none" stroke="#738a97" stroke-dasharray="1 5" opacity=".4"/>
  </g>
  <g transform="translate(153 96) rotate(8)">
    <ellipse cx="-55" rx="106" ry="151" fill="url(#pad)"/>
    <ellipse cx="-25" rx="111" ry="148" fill="url(#steel)"/>
    <ellipse rx="111" ry="146" fill="url(#shell)" stroke="#adcbd2" stroke-width="2"/>
    <ellipse cx="8" cy="-5" rx="90" ry="123" fill="none" stroke="#a9ccdc" stroke-opacity=".22"/>
    <path d="M-17 19V-12M-7 30V-29M3 18V-22M13 6V-11M23 3V-1" stroke="#c7ecf5" stroke-linecap="round" stroke-width="5"/>
    ${repeat(9, j => `<circle cx="${j*5-16}" cy="-98" r="1.5" fill="#081421"/>`)}
    <rect x="-11" y="93" width="29" height="5" rx="2.5" fill="#060b11"/>
    <circle id="mic" cx="-30" cy="93" r="26" fill="url(#sensor)"/>
  </g>
</g>`;
const wave = `M-300 0${repeat(4, () => "q37.5 -130 75 0t75 0")}`;
function soundStudy(base, style) {
  const {width, height, duration, zh} = base;
  const portrait = width <= height;
  const k = Math.min(width/1280, height/720);
  const x = portrait ? width/2 : width*.695, y = portrait ? height*.65 : height*.49;
  const scale = portrait ? Math.min(width/700,height/1030) : k;
  const titles = zh ? [["听见", "低频轰鸣"], ["发出", "反相声波"], ["声波叠加", "轰鸣变弱"]] : [["Detect", "the noise"], ["Invert", "the wave"], ["Less noise", "at the ear"]];
  const notes = zh ? ["麦克风采集持续的低频噪声。", "让波峰与波谷对齐。", "稳定的低频更易抵消，仍会有残余。"] : ["Microphones pick up a steady rumble.", "Peaks align with troughs.", "Steady bass is easier to reduce."];
  const scenes = titles.map(([top,bottom], i) => {
    const length = duration/3;
    const graph = `<g fill="none" stroke-width="5" stroke-linecap="round">
      <path d="M-315 0H315" stroke="#cceeff" opacity=".4" stroke-dasharray="1 8" stroke-width="2"/>
      <path id="original" d="${wave}" stroke="#ff9156" pathLength="1" stroke-dasharray="1"/>
      <g transform="scale(1 -1)"><path id="inverse" d="${wave}" stroke="#4ce1cc" pathLength="1" stroke-dasharray="1"/></g>
      ${i === 2 ? `<g transform="scale(1 .09)"><path id="residual" d="${wave}" stroke="#f0fffc" stroke-width="4" vector-effect="non-scaling-stroke"/></g>` : ""}
    </g>`;
    const html = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${metal}
      <rect width="100%" height="100%" fill="#081019"/>
      <g transform="translate(${x} ${y}) scale(${scale})"><circle r="450" fill="url(#light)"/>
      <g opacity=".25" fill="none" stroke="#88baca"><circle r="301" stroke-dasharray="1 6"/><circle r="278"/>
      ${repeat(36,j=>`<path transform="rotate(${j*10})" d="M0 -290v${j%3 ? 4 : 10}"/>`)}</g>
      ${i === 0 ? `<g id="product">${headset}</g><g fill="none" stroke="#ff975e" stroke-width="3">${repeat(4, j=>`<path class="pulse" d="M${-312+j*32} 40 q45 85 0 170"/>`)}</g>` : graph}</g></svg>
      <div class="copy"><small>ACOUSTICS &nbsp; / &nbsp; 0${i+1}</small>${top}<br/><b>${bottom}</b><p>${notes[i]}</p></div>`;
    const css = `#product{transform-box:view-box;transform-origin:0 0}.copy{position:absolute;top:${portrait ? 6 : 27}%;left:7%;font:700 ${Math.round(k*(portrait ? 63 : 76))}px/1.1 system-ui;color:#f4f7f6;letter-spacing:-.04em}.copy b{color:${i ? "#64e5d1" : "#ff995d"}}small{display:block;font:600 ${Math.round(k*18)}px system-ui;letter-spacing:.16em;margin-bottom:1.6em;color:#a3c2cf}p{font:400 ${Math.round(k*22)}px/1.5 system-ui;letter-spacing:0;color:#cae2e8;margin:1.5em 0 0}`;
    const move = (target, from, to, start, span, extra) => ({target, from, to, start:start*length, duration:span*length, ease:"inOut", ...extra});
    const tracks = i === 0 ? [
      move("#product", {y:10,rotate:-5}, {y:-8,rotate:3}, 0,.99),
      move(".pulse", {x:-36,opacity:.12}, {x:62,opacity:1}, 0,.56,{stagger:length*.1}),
      move("#mic", {opacity:.12}, {opacity:1}, .5,.35),
    ] : i === 1 ? [
      move("#original", {y:-93,strokeDashoffset:.72}, {y:-93,strokeDashoffset:0}, 0,.42),
      move("#inverse", {y:-93,strokeDashoffset:1}, {y:-93,strokeDashoffset:0}, .32,.54),
    ] : [
      ...["#original", "#inverse"].map(target => move(target, {y:-93,opacity:1}, {y:0,opacity:.12}, .04,.64)),
      move("#residual", {opacity:0}, {opacity:1}, .48,.26),
    ];
    return {index:i+1, title:top+ (zh ? "" : " ")+bottom, duration:length, start:i*length, transition:i === 1 ? "fade" : "cut", ready:true, html, css, tracks};
  });
  return finishStudy(base, scenes, style);
}

// A hand-drawn, three-shot example. No model calls, credentials or user input.
function historyStudy(base, style) {
  const { width:w, height:h, duration, zh } = base;
  const portrait = w <= h, length = duration / 3;
  const k = Math.min(w / 1280, h / 720), cx = w * (portrait ? .5 : .71), cy = h * (portrait ? .68 : .56);
  const copy = zh ? [
    ["公元前 221 年", "秦并六国", "六国归一，秦朝建立。"],
    ["秦末汉初", "楚汉相争", "秦亡后，刘邦与项羽争夺天下。"],
    ["公元前 202 年", "汉朝建立", "刘邦称帝，定国号为汉。"],
  ] : [
    ["221 BCE", "Unification", "Qin unites the six states."],
    ["AFTER QIN", "Two rivals", "Liu Bang and Xiang Yu vie for power."],
    ["202 BCE", "A new era", "Liu Bang founds the Han dynasty."],
  ];
  const pavilion = `<path d="M-182 125H182L216 165H-216Z M-132 20H132V124H-132Z"/>
    <path d="M-205 3Q-85 14 -44 -65H44Q85 14 205 3L165 28H-165Z M-121 -83Q-45 -80 -5 -137H5Q45 -80 121 -83L84 -65H-84Z"/>
    <path d="M-78 -78H78V-28H-78Z"/>${repeat(9,i => `<rect x="${i*29-118}" y="35" width="8" height="71" fill="#081019"/>`)}
    <path d="M-30 164V89A30 30 0 0 1 30 89V164Z" fill="#081019"/>`;
  const banner = (x, label, color) => `<g transform="translate(${x} 0)"><g class="banner" fill="${color}"><path d="M-78 168V-185H-71V168Z M-72 -160Q-9 -180 80 -145L64 -68L85 19Q20 2 -72 24Z"/>
    <text font-size="${zh ? 68 : 42}" fill="#081019" x="0" y="-47" text-anchor="middle">${label}</text></g></g>`;
  const scenes = copy.map(([date,title,note],i) => {
    const ridges = repeat(3,layer => {
      const ridge = repeat(120,j => {
        const y = h * (.67 + layer * .13) - k * (125*Math.sin(j/7+i+layer) + 42*Math.cos(j/3) + 18*Math.sin(j*51));
        return `L${Math.round((j-9)*w/100)} ${Math.round(y)}`;
      });
      return `<path class="ridge" opacity="${.12 + layer*.14}" d="M-130 ${h}${ridge}V${h+50}H-130Z"/>`;
    });
    const motif = i === 1 ? banner(-130,zh ? "楚" : "Chu","#fff8e9") + banner(125,zh ? "汉" : "Han","#ffad70") : pavilion;
    const html = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="#fff8e9">
      <rect width="100%" height="100%" fill="#081019"/>
      <g transform="translate(${cx} ${cy}) scale(${k})"><circle id="sun" cy="-103" r="${i === 2 ? 170 : 132}" fill="#ffad70"/></g>
      ${ridges}<g transform="translate(${cx} ${cy}) scale(${k * (i === 2 ? 1.24 : 1)})"><g id="court">${motif}</g></g>
      <g id="flock" fill="none" stroke="#fff8e9" stroke-width="2">${repeat(5,j=>`<path d="M${w*.55+j*26} ${h*.2+Math.sin(j*2)*19}q7 0 11 7q6 -9 14 -10"/>`)}</g>
      <path d="M0 ${h*.94}Q${w*.45} ${h*.73} ${w} ${h*.81}V${h}H0Z"/>
      <path id="thread" d="M0 ${h*.96}Q${w*.45} ${h*.79} ${w} ${h*.88}" stroke="#ffad70" fill="none" stroke-width="3" pathLength="1" stroke-dasharray="1"/>
      </svg><div class="copy"><div class="date">${date}</div><h1>${title}</h1><p>${note}</p></div>`;
    const css = `.copy{position:absolute;left:7%;top:${portrait?9:24}%;color:#fff8e9;font:500 ${Math.round(k*30)}px/1.6 serif}.date{font:600 ${Math.round(k*22)}px system-ui;letter-spacing:.16em;border-left:4px solid #ffad70;padding-left:.65em}h1{font:600 ${Math.round(k*(zh?94:74))}px/1.35 serif;margin:.12em 0}p{margin:0}.banner,#court{transform-origin:50% 100%;transform-box:fill-box}`;
    const tracks = [
      {target:"#sun",start:0,duration:length,from:{y:85},to:{y:-24},ease:"inOut"},
      {target:".ridge",start:0,duration:length*.84,stagger:length*.08,from:{x:48},to:{x:-48},ease:"linear"},
      {target:"#court",start:0,duration:length,from:{scale:.82,y:25},to:{scale:1,y:0}},
      {target:"#flock",start:0,duration:length,from:{x:-70,y:60},to:{x:126,y:-38},ease:"linear"},
      {target:"#thread",start:0,duration:length*.95,from:{strokeDashoffset:1},to:{strokeDashoffset:0}},
      {target:".copy",start:0,duration:length*.32,from:{y:28,opacity:.34},to:{y:0,opacity:1}},
    ];
    if (i === 1) tracks.push({target:".banner",start:0,duration:length*.8,stagger:length*.15,from:{rotate:-9},to:{rotate:6},ease:"inOut"});
    return { index:i+1, title, start:i*length, duration:length, ready:true, transition:"fade", html, css, tracks };
  });
  return finishStudy(base,scenes,style || { paper:"#f1e6ce",ink:"#213d37",accent:"#b84728" });
}
