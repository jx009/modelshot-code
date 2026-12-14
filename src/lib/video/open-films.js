import {creatorFilms} from './creator-films.js';
// Pinned upstream designs, not executable imports. See public/video/open-films/*.txt.
// Paths are defined here, never by a listing, uploaded file or remix request.
const sources = {
  cinema: ['nexu-io/html-video','ae9a8cd3a7ec07daaf36d91e5f8ae020f971b631','nexu-io','Apache-2.0'],
  story: ['2boysfromtown/hyperframes-motion','9cafc71ceb82db7d2c669ca02f14fb5ade254ac8','2 Boys From Town (2BFT)','MIT'],
  chart: ['reactvideoeditor/hyperframes-templates','089f6757fba78a9f816869d8b7ed8ef7989a81ba','React Video Editor','MIT'],
  space: ['kmikeym/motion-backgrounds','3692b3b3635837b2f865cd8d7b5d1d7f13fe6232','kmikeym','CC0-1.0'],
  vector: ['itsrajverma/animora','5866ed2193ef19b53986ecfb46164df88134cdbe','Animora contributors','MIT'],
  recipe: ['WaterTian/svg-motion-cookbook','c6e80da87bfcca69653fec66e1365f23f0e7e215','Water (WaterTian)','MIT'],
};
function credit(key, name) {
  const [repo,sha,author,license]=sources[key];
  const path={cinema:`templates/frame-${name}/source/index.html`,story:`skills/hyperframes-motion/templates/${name}.html`,
    chart:`templates/${name}.html`,space:`examples/${name}.html`,vector:'src/model/templates.ts',recipe:`examples/${name}.svg`}[key];
  return {repo,author,license,name,source:`https://github.com/${repo}/blob/${sha}/${path}`,
    licensePath:`/video/open-films/${repo.split('/')[1]}.txt`,attribution:`${repo} · ${name} · Adapted by 来塔绘梦`};
}

// Each row has its own artwork in open-scenes.js / open-loops.js. The motion
// instruction is deliberately subject-free for the editor's “style only” action.
const stories = [
  ['reel','cinema','light-leak-cinema','story','archive','16:9',18,'开往海边的慢车','The coastal train',
    '车票上的夏天|穿过最后一座山|海就在窗外','A summer ticket|One last ridge|The sea beyond',
    '暖色漏光、胶片齿孔与列车剪影','Amber light leaks, film perforations and a passing train',
    'Pan layered silhouettes at different speeds behind a warm film gate. Drift soft amber flares over the edges.',
    '那张旧车票，还留着夏天的温度。|列车慢慢穿过最后一座山。|窗外忽然亮了，原来是海。',
    'The ticket still holds the warmth of summer.|We pass the last ridge.|Light floods in. There is the sea.'],
  ['glitch','cinema','glitch-title','brand','signal','16:9',12,'信号重启','Signal reset',
    '接入现场|打破常规|现在开场','Go live|Break the pattern|Showtime',
    '双色错版、扫描线与断续字幕','Split ink, scan lines and title locks',
    'Offset contrasting type layers on a fine grid, then snap them together. Alternate a narrow scan and an oversized lockup.',
    '把信号接到现场。|打破习惯的节奏。|准备好，现在开场。','Connect to the live feed.|Break the familiar rhythm.|Ready? Showtime.'],
  ['liquid','cinema','liquid-bg-hero','brand','kinetic','9:16',15,'流光设计周','Liquid design week',
    '让色彩流动|让形状相遇|设计周见','Colour flows|Shapes meet|Design week',
    '液态光斑、等高线与展览大字','Fluid light, contour ribbons and exhibition titles',
    'Float four luminous colour fields behind a heavy typographic grid. Turn a fine contour bundle into an open aperture.',
    '让色彩流动起来。|看不同的形状在光里相遇。|我们在设计周见。','Set colour in motion.|Watch shapes meet in the light.|See you at design week.'],
  ['soda','story','social-ad','product','kinetic','9:16',12,'桃气开罐','Peach pop',
    '桃气开罐|气泡起舞|冰一下再喝','Peach pop|Bubbles up|Serve chilled',
    '果色广告、罐身转入与结尾贴纸','Candy-colour hook, can reveal and a sticker finish',
    'Open with a tilted pop in, pivot a shaded product on a contrasting ground, then land a punchy callout inside a pill.',
    '听，桃子的夏天开罐了。|一颗颗气泡跳起来。|冰一下再喝。','Hear summer crack open.|Tiny bubbles dance.|Serve it chilled.'],
  ['lens','story','cinematic-product','product','studio','1:1',15,'镜头发布会','Lens premiere',
    '靠近一点|看见每层光|定格这一刻','Closer still|Layers of light|Hold this moment',
    '镀膜反光、光圈叶片与镜组分解','Glass reflections, aperture blades and an exploded lens',
    'Sculpt a macro silhouette in rim light. Pull concentric parts apart, sweep their highlights and resolve to a hero view.',
    '再靠近一点。|光穿过一层又一层镜片。|轻按快门，留下这一刻。','Come a little closer.|Light passes through layers of glass.|Press once. Keep the moment.'],
  ['tempo','story','kinetic-typo','brand','kinetic','9:16',12,'节拍海报','Type in tempo',
    '别停下|跟上节拍|放大想象','Keep moving|Catch the beat|Think bigger',
    '撞色粗字、倾斜条幅与放射节奏','Heavy type, tilted strips and a radial beat',
    'Bounce heavy type across contrasting diagonal strips, build a radial burst and pull back to a single typographic stamp.',
    '灵感来了，别停下。|跟上自己的节拍。|让想象再大一点。','Keep that idea moving.|Find your own rhythm.|Think a little bigger.'],
  ['voyage','story','brand-story','brand','editorial','16:9',18,'折纸远行','Paper voyage',
    '一个念头|折出方向|一起远行','An idea|Find a direction|Travel together',
    '薄金分隔线、渐变暮色与纸飞机','Fine rules, twilight gradients and a folded glider',
    'Fade a light serif lockup above a thin rule. Fold geometric planes into a symbol, glide through a colour change and hold.',
    '最初，只是一个念头。|沿着折痕，慢慢找到方向。|下一程，一起出发。','It starts as an idea.|A fold gives it direction.|Let’s go together.'],
  ['rings','chart','activity-rings','data','signal','1:1',15,'我的运动周报','Activity recap',
    '今天动起来|找到节奏|记录每一步','Get moving|Find a rhythm|Every step counts',
    '三环依次绘制，分层查看目标进度','Three staggered progress rings with sequential focus',
    'Draw rounded gradient arcs with a short stagger. Isolate one layer at a time and finish on a complete summary.',
    '三个圆环，记下今天的运动。|每一圈，都有自己的节奏。|回看今天，记住每一步。','Three rings track the day.|Each one has its own pace.|Look back at every step.'],
  ['compare','chart','dual-area','class','news','16:9',18,'看懂双折线','Reading two lines',
    '先看走势|再找交点|最后看差距','Trace the trend|Find the crossing|Compare the gap',
    '双线面积图、交点光标与区间示意','Two area traces, a crossing marker and a gap guide',
    'Trace two lines across a grid with translucent area fills. Bring in a moving guide and bracket the final separation.',
    '先沿着两条线，看整体的方向。|两条线在这里相交。|同一时刻，竖向距离就是差距。','Start with the direction of each line.|Here the two lines cross.|At the same time, compare the vertical gap.'],
  ['inbox','chart','notification-stack','story','peach','9:16',15,'周末的约定','Weekend plans',
    '收到一条消息|又来了两条|走吧，去露营','One message|Two more arrive|Let’s go camping',
    '玻璃通知卡堆叠，消息逐条弹入','Frosted notification cards spring into a stack',
    'Stagger translucent cards over a soft coloured field. Offset the stack in depth and lift each incoming message.',
    '周五傍晚，手机亮了。|朋友们一个接一个回复。|周末的计划就这么定了。','The phone lights up on Friday.|Friends reply one after another.|The weekend is settled.'],
  ['gauge','chart','radial-gauge','data','ocean','4:3',15,'项目里程碑','Project checkpoints',
    '从计划开始|推进到中段|回看进度','Planning|In motion|Progress review',
    '仪表盘描边、端点与阶段百分比','Radial dial, moving endpoint and stage percentages',
    'Start arcs at twelve o’clock. Sweep a luminous gauge past graduated ticks and settle on a centred readout.',
    '先设定一个目标。|每个阶段，记录一次进度。|回头看看，离目标还有多远。','Start with a target.|Log progress at each stage.|See how far there is to go.'],
  ['ranked','chart','ranked-bars','data','news','16:9',15,'人气榜揭晓','The leaderboard',
    '本周人气榜|从高到低排列|看看前三名','This week’s chart|Rank by score|The top three',
    '横条按得分重排，逐行突出名次','Sorted horizontal bars with stepwise highlights',
    'Sort horizontal bars by magnitude. Stagger their growth from a common baseline, then accent the leading row.',
    '这一周，大家喜欢哪一项？|把得分从高到低排列。|前三名，一眼就看清。','What stood out this week?|Order the scores from high to low.|Here are the top three.'],
];
const loops = [
  ['sunset','space','05-synthwave-sunset','kinetic','16:9',9,'霓虹落日','Neon sunset','条纹落日与前进的透视网格','A banded sunset over a moving perspective grid','#ff2bd6','Advance a perspective grid to a striped horizon with a slow vertical drift.'],
  ['aurora','space','03-aurora-mesh','peach','9:16',12,'极光丝带','Aurora silk','四色光场与流动曲面','Four moving pools of colour under flowing ribbons','#00d6c2','Breathe soft radial colour fields at different phases under fine flowing contours.'],
  ['scanner','space','04-blueprint-grid','ocean','1:1',8,'蓝图扫描','Blueprint sweep','双层坐标网与光带扫描','A two-scale blueprint grid and scanning light','#37e0ff','Sweep a narrow light band across nested technical grids and a precise wireframe.'],
  ['starscape','space','06-starfield','orbit','16:9',12,'星河之下','Under the stars','三层星野与山间月牙','Three parallax star layers above a mountain crescent','#a3bcff','Slide three tiled layers at distinct speeds. Keep a still silhouette against the luminous depth.'],
  ['heartbeat','vector','heartbeat','peach','1:1',5,'心跳来信','Heartbeat','双拍心形与心电描边','Double-beat pulse and a traced heartbeat','#f43f5e','Pair a strong and a soft scale accent, then draw a line and let it fade.'],
  ['chime','vector','bell','block','1:1',4,'叮咚提醒','A little chime','铃铛衰减摆动与角标弹出','Damped swing with a popping badge','#ffb628','Swing from an upper pivot with progressively smaller angles. Pop a small contrasting badge at the apex.'],
  ['dial','vector','clock','editorial','4:3',10,'一圈时光','Around the clock','跳秒、刻度与机械表盘','Stepped seconds on a mechanical dial','#f04d35','Step a slim pointer around radial graduations while a second hand sweeps smoothly.'],
  ['daynight','vector','toggle','paper','16:9',6,'昼夜开关','Day to night','滑块切换昼夜，山色随之渐变','Sliding daylight switch with a changing landscape','#ffc750','Stretch a sliding knob mid-travel and crossfade the surrounding palette as it settles.'],
  ['seal','vector','strokeDraw','ink','1:1',5,'完成印章','Done stamp','描圆、勾线与环绕虚线','A drawn ring, check mark and orbiting dashes','#008263','Draw an outer contour first, complete the centre stroke next, keep the dashed frame moving.'],
  ['morph','vector','morph','peach','1:1',8,'变形糖果','Candy morph','圆形、圆角方块与星形连续变换','A circle, soft square and star morph into each other','#8b5cf6','Interpolate matching contour points and fills, turning the silhouette above a breathing shadow.'],
  ['ribbons','recipe','02-staggered-bars','kinetic','9:16',6,'彩带接力','Ribbon relay','斜向色带错峰伸缩','Diagonal bands expand in staggered waves','#ff7048','Stagger several parallel width reveals on a common cycle, hold, then draw them back.'],
  ['reveal','recipe','03-clip-reveal-text','mono','16:9',6,'光栅字标','Light type','遮罩扫过可替换标题','A moving clip reveals your editable title','#c4fb68','Sweep a rectangular clip across solid type backed by an outline, hold the wordmark, then retract.'],
];
const palettes={
  reel:['#3d1420','#fffaf0','#ffce83'],glitch:['#0d0e10','#fffaf0','#1bffcd'],liquid:['#1e1b4b','#fffaf0','#ec4899'],
  soda:['#ff4583','#fffaf0','#ffdf8a'],lens:['#0b0b13','#fffaf0','#88ecdf'],tempo:['#fee239','#231633','#fb447c'],
  voyage:['#16213e','#fffaf0','#ffc894'],inbox:['#5d49bc','#402359','#ffcb86'],
  sunset:['#160b3b','#ffdae6'],aurora:['#181244','#ffffff'],scanner:['#06122a','#fffaf0'],starscape:['#101739','#fff0b8'],
  heartbeat:['#fff1f2','#35192a'],chime:['#e4e6ff','#392657'],dial:['#fbdf9b','#222732'],daynight:['#bcebf1','#242052'],
  seal:['#e9f8dc','#154535'],morph:['#ffe4ed','#271842'],ribbons:['#25223c','#fffaf0'],reveal:['#151422','#fffaf0'],
};
export const openFilms = [
  ...creatorFilms,
  ...stories.map(([id,key,name,genre,style,ratio,duration,title,titleEn,cn,en,motif,motifEn,motion,script,scriptEn])=>({
    id,kind:'html',genre,style,ratio,duration,title,titleEn,beats:cn.split('|'),beatsEn:en.split('|'),motif,motifEn,motion,
    palette:palettes[id] || ['#0a1029','#fffaf0','#50e5ff'],narration:script.split('|'),narrationEn:scriptEn.split('|'),adaptation:credit(key,name),
  })),
  ...loops.map(([id,key,name,style,ratio,duration,title,titleEn,motif,motifEn,color,motion])=>({
    id,kind:'svg',genre:'motion',style,ratio,duration,title,titleEn,beats:[motif],beatsEn:[motifEn],motif,motifEn,motion,color,palette:[...palettes[id],color],adaptation:credit(key,name),
  })),
].map(item=>({...item,art:null,icon:null,version:1,tone:item.tone || ({class:'teacher',story:'warm',product:'energy'})[item.genre] || 'auto'}));
export const openFilmById = new Map(openFilms.map(item=>[item.id,item]));
