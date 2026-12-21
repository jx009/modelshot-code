// Public, authored template recipes. Paths and motion primitives are never taken from the prompt.
import {directBrief} from "./animation-director.js";
import {templateOutline} from "./template-story.js";
import {templateStructure} from "./template-structure.js";
import {metricIds,variableDefaults,variableDescription} from "./film-variables.js";
import {lessonFilms} from "./lesson-films.js";
import {openFilms} from "./open-films.js";
import {animationStyles} from "./animation-styles.js";

export const filmGenres = [
  ["history", "历史人文", "History"], ["explain", "知识讲解", "Explainers"],
  ["product", "产品宣传", "Product"], ["story", "漫画故事", "Stories"],
  ["data", "科技数据", "Data & tech"], ["motion", "矢量动效", "Motion"],
  ["class", "课堂教学", "Lessons"], ["brand", "品牌设计", "Branding"],
];
const list = [
  ["song", "history", "archive", "16:9", 24, "mist-river-scroll.2b68224dcd66", "compass", "同一年，几个王朝？", "One year, three states", "公元一〇五〇年|北宋、辽、西夏|时间也有并行线", "The year 1050|Song, Liao, Western Xia|Parallel timelines", "铜钱推近、并行年代带、游标对齐", "A coin, staggered eras and a linking cursor"],
  ["waves", "explain", "signal", "9:16", 18, "soft-sound.11d715efd90b", "headphone", "降噪的秘密", "The quiet inside", "噪声也是波|遇上反相声波|叠加后更安静", "Noise is a wave|Invert its phase|A quieter sum", "耳机拆解、反相信号叠合、回到产品特写", "Explode the earcups, compare opposite phases and return to a product close-up"],
  ["citrus", "product", "studio", "9:16", 12, "citrus-burst.ac2987b684fe", "", "一口夏天", "A sip of summer", "切开阳光|气泡上升|鲜橙正当时", "Slice up the sun|Sparkle rising|Fresh citrus", "果肉剖面旋转、气泡升腾、水滴定格", "Spin citrus, lift bubbles, freeze a splash"],
  ["rain", "story", "comic", "9:16", 15, "rainy-comic.646316969015", "", "放学后的雨", "After the bell", "铃响，雨落|屋檐下等一等|一起回家吧", "The bell. Then rain.|Under the eaves|Walk home together", "斜格切入、雨线、气泡对白", "Diagonal panels, rain streaks and speech balloons"],
  ["pulse", "data", "news", "4:3", 15, "architecture-night.a7aad7385356", "light_bulb", "城市用电曲线", "City after dark", "十二组用电量|找到峰值|最高和最低差多少", "Twelve readings|Find the peak|Measure the gap", "同一组示例数据，从柱形图到峰值和极差", "Follow one example from bars to the peak and spread"],
  ["orbit", "motion", "orbit", "1:1", 8, null, null, "行星环游", "Orbital ballet", "沿星环飞行", "Round the rings", "倾斜轨道、卫星掩星和连续公转", "Tilted rings, occlusion and smooth revolution"],
  ["reef", "explain", "paper", "9:16", 21, "paper-coral-reef.3c23030138cd", "microscope", "珊瑚是动物吗？", "Is coral an animal?", "海底的花园|珊瑚虫是动物|小小个体组成群落", "A garden below|Polyps are animals|A living colony", "多层剪纸海底、放大镜揭示触手", "Layer paper reefs, magnify a polyp's tentacles"],
  ["exposure", "class", "mono", "16:9", 18, "noir-portrait.e8e926ff7fe9", "camera", "镜头里的光", "Inside a lens", "光圈控制进光|开口越大|相同时间进光越多", "The aperture|A wider opening|More light in equal time", "快门叶片围合，光斑和人像交叠", "Close iris blades and dissolve into a portrait"],
  ["loom", "brand", "kinetic", "9:16", 12, "silk-bloom.07d771788c2f", "", "一缕成花", "Woven in silk", "丝线|交织|盛放", "Thread|Interlace|In bloom", "细线编织成花瓣，贴着字形滑动", "Interlace fine filaments into a flower beside the type"],
  ["echo", "motion", "kinetic", "16:9", 6, null, null, "回声刻度", "Echo meter", "声音的轮廓", "Sound in motion", "音柱分相弹跳、镜像反射", "A mirrored equalizer with rippling beats"],
  ["route", "history", "atlas", "16:9", 21, "woven-desert-lounge.5876032c6de7", "hourglass_done", "丝路不止一条路", "Many silk roads", "从长安出发|绿洲连接商旅|东西往来成网", "Leaving Chang’an|Oasis crossings|A network of trade", "沙丘等高线、商路分叉、节点依次点亮，非疆域图", "Trace branching paths between oases on schematic contours"],
  ["coffee", "product", "editorial", "9:16", 15, "cocoa-lux.0721fd6f8d88", "hot_beverage", "可可的温度", "A cup of cocoa", "深焙可可|热气漫开|留一刻给自己", "Dark roast|Steam rising|A moment to yourself", "暖色雕版特写、热气曲线、同心液面", "Engraved close-ups, curls of steam and ripples"],
  ["lunar", "class", "orbit", "1:1", 24, "little-astronaut.9e7403880999", "telescope", "月亮为什么变形？", "Phases of the Moon", "月球反射阳光|我们看到的亮面改变|月相周而复始", "Reflected sunlight|The lit portion changes|A cycle of phases", "光源高亮、月面遮罩、月相排列", "Reveal lunar discs with moving terminators"],
  ["garden", "story", "peach", "1:1", 15, "clay-planet-garden.bc20fa88aa45", "seedling", "种一颗小星球", "The tiny planet", "一粒种子|等一场雨|星球长出森林", "One seed|Waiting for rain|A forest sprouts", "黏土星球、嫩芽弹出、枝叶逐层舒展", "Sprout leaves around a clay miniature planet"],
  ["stairs", "motion", "block", "1:1", 8, null, null, "无尽阶梯", "Infinite stairs", "方块的节奏", "Cubic cadence", "等轴立方体逐级起伏，首尾连贯", "Isometric cubes rising in a seamless cascade"],
  ["launch", "data", "ocean", "9:16", 18, "architecture-blueprint.052952081a77", "rocket", "从发射到入轨", "Launch to orbit", "起飞|逐渐转向|沿地球弧线飞行", "Liftoff|Pitch over|Follow Earth's curve", "蓝图网格、推力线、抛物弧展开", "Blueprint grid, thrust trails and a curving trajectory"],
  ["whale", "story", "print", "16:9", 18, "linocut-whale.876908979ba9", "musical_notes", "鲸歌寄给远方", "A song at sea", "深海来信|声音穿过海水|远方传回和声", "From the depths|Sound travels|A distant reply", "木刻波浪、声呐向外扩展、远处回应", "Rolling woodcut waves and answering sonar rings"],
  ["market", "history", "scroll", "16:9", 18, "film-morning-market.4ce00a57e01e", "", "清晨的市集", "Morning market", "天还没亮|一盏盏灯亮起|第一声叫卖", "Before sunrise|Lanterns wake|The first call", "巷道透视、灯笼沿街点亮、烟火晨雾", "Lanterns illuminate a street in perspective"],
  ["focus", "product", "studio", "1:1", 12, "botanical-lab-glass.935d9eb0af97", "magnifying_glass_tilted_left", "一滴的旅程", "One perfect drop", "凝聚|坠落|涟漪散开", "Collect|Release|Radiate", "玻璃水滴下落，三道椭圆涟漪扩展", "A glass droplet falls into expanding ripples"],
  ["eclipse", "motion", "mono", "4:3", 10, null, null, "日食光环", "Eclipse", "光从边缘溢出", "A corona of light", "掩星遮罩、放射光芒、循环位移", "A lunar occluder traverses a glowing corona"],
  ["signal", "explain", "signal", "16:9", 21, "midnight-train.6fb4b8359f5b", "satellite", "位置从哪里来？", "Finding your position", "卫星发来时间|信号延迟给出距离|多颗卫星共同定位", "Time signals|Delay gives distance|Combine satellites", "测距圆逐个落下，指出交叠定位区，标明示意", "Triangulate with expanding ranging circles in a schematic"],
  ["fraction", "class", "chalk", "4:3", 18, "cloud-cafe.d40868d92a64", "", "分数的大小", "Part of a whole", "把圆平均分成四份|取其中两份|四分之二等于一半", "Four equal slices|Take two|Two quarters equal half", "粉笔扇形分割、扇区拼合、分数等式", "Separate and regroup chalk sectors into a fraction"],
  ["wind", "brand", "ink", "1:1", 6, null, null, "风的签名", "Wind signature", "一笔成形", "A single line", "钢笔连线展开再收回，线头带动描边", "A traveling pen nib writes and retracts one line"],
  ["petal", "brand", "paper", "9:16", 8, null, null, "花序实验室", "Petal study", "几何花朵绽放", "A geometric bloom", "十二瓣纸花展开、旋转、合拢", "A twelve-petal paper rosette opens, rotates and folds"],
];

export const filmTemplates = list.map(([id, genre, style, ratio, duration, art, icon, title, titleEn, copy, copyEn, motif, motifEn]) => ({
  id, genre, style, ratio, duration, art, icon, title, titleEn, motif, motifEn, version: (art ? 3 : 2) + Number(["song","waves","rain","fraction","pulse","orbit"].includes(id)),
  kind: art ? "html" : "svg", beats: copy.split("|"), beatsEn: copyEn.split("|"),
  tone: ({ history:"documentary", explain:"curious", class:"teacher", story:"warm", product:"energy" })[genre] || "auto",
})).concat(openFilms,lessonFilms);
export function recipeText(item, zh) {
  if(item.adaptation && item.kind==='svg') return zh?`《${item.title}》：${item.motif}。无缝循环。`:`${item.titleEn}: ${item.motifEn}. Seamless loop.`;
  const beats = zh ? item.beats : item.beatsEn;
  return zh ? `《${item.title}》：${item.motif}。${beats.join(" → ")}。${item.kind === "svg" ? "无缝循环。" : ""}` : `${item.titleEn}: ${item.motifEn}. ${beats.join(" → ")}.${item.kind === "svg" ? " Seamless loop." : ""}`;
}
// Style-only use must not insert the reference film's subject, claims, title,
// numbers, or sound selection into a private script, even as an art direction.
const motionGrammar={
  song:"Push through a small aperture, fan a single stroke into parallel ribbons, then align related details with a moving guide.",
  waves:"Alternate a close-up with a cutaway; counter-phase two moving contours, then let the amplitude settle.",
  citrus:"Rotate a macro cross-section, separate radial layers with spring easing, then hold a clean centered silhouette.",
  rain:"Progress through slanted comic panels. Carry one silhouette and eye line across gutters, with stepped reactions and angled speed lines.",
  pulse:"Reveal proportions from a common baseline. Stagger a sweep, then isolate the key difference with one accent.",
  orbit:"Use tilted elliptical motion with foreground and background passes, occlusion and an exact seamless return.",
  reef:"Stack tactile paper planes; enter a magnified detail, then pull back to reveal a repeated structure.",
  exposure:"Rotate and retract overlapping blades, letting a widening pool of light explain the change.",
  loom:"Weave crossing paths into a radial silhouette, building detail one strand at a time.",
  echo:"Mirror an offset pulse across the middle of the composition, using staggered oscillations and soft gradients.",
  route:"Trace several branching paths over fine contour lines. Light up waypoints in reading order.",
  coffee:"Build an engraved close-up with concentric reflections, warm edge light and slow upward strokes.",
  lunar:"Move a curved shadow across a lit silhouette and resolve it into a sequence of changing phases.",
  garden:"Use rounded clay forms, a slow falling gesture and staggered organic growth around a central shape.",
  stairs:"Use a repeating isometric grid, a traveling vertical wave and a single contrasting diagonal.",
  launch:"Draw construction lines on a fine grid. Bend vertical movement into a long horizontal arc.",
  whale:"Carve a drifting silhouette against parallel engraved lines. Echo concentric contours from opposite edges.",
  market:"Build one-point perspective with repeated forms that light up in sequence from distance to foreground.",
  focus:"Follow a single luminous detail downward and dissolve its impact into expanding elliptical reflections.",
  eclipse:"Alternate a bright radial halo with a passing dark mask. Match the initial and final velocities.",
  signal:"Pulse distance rings from separated anchors. Highlight their intersection with a single timed accent.",
  fraction:"Trace hand-drawn outlines, divide the diagram into parts, regroup and annotate with a curved arrow.",
  wind:"Animate an ink stroke with a traveling dash and closely spaced trailing contours. Join the end back to the beginning.",
  petal:"Repeat a soft geometric form with radial symmetry, opening and folding back with offset phases.",
};
export function templateDirection(item) {
  const style=animationStyles.find(s=>s.id===item.style);
  const motion=item.motion || motionGrammar[item.id];
  if (!style || !motion) throw new Error("Unknown style recipe");
  const [paper,ink,accent]=item.palette || [style.paper,style.ink,style.accent];
  const base=`${style.en}. Palette ${paper} background, ${ink} text, ${accent} accent. Motion: ${motion}`;
  if(item.adaptation) return base;
  return base.length+style.brief.length<358?`${base} ${style.brief}`:base;
}
export function filmStyleId(item) {
  return `film:${item.id}:${item.version}`;
}
export function styleRecipe(key) {
  const match=/^film:([\w-]+):(\d+)$/.exec(key);
  return match ? filmRecipe(match[1],Number(match[2])) : null;
}
export function recipeDraft(item, zh, styleOnly = false) {
  const appearance = { style:filmStyleId(item), direction: templateDirection(item) };
  return styleOnly ? appearance : { ...appearance, prompt:recipeText(item,zh), ratio:item.ratio, duration:item.duration,
    manualDuration:item.kind==="svg", template:item.id, upload:null, autoSound:true, audio:{ tone:item.tone, music:"original", effects:true, captions:"outline", voice:{mode:"auto"} } };
}
// Re-directing is a local draft transfer. The old cut list and illustration
// IDs never reach the new director. Keep the source text editable until consent.
export function redraftFilm(item,zh,options) {
  const name=options.title.trim();
  // A title such as “Two minutes to start” is source material, not a timing
  // request. Keep ambiguous titles outside the director's control parser.
  const hint=directBrief(name);
  const separate=hint.requested!=null || hint.requestedShots || hint.noVoice || hint.noCaptions || hint.noText;
  const title=separate?(zh?"以参考资料首行为片名。":"Use the first line as the title."):
    (zh?`制作《${name}》。`:`Create “${name}”.`);
  const lines=options.shots.map(s=>s.narration.trim() || (zh?"无旁白画面 · ":"Silent visual · ")+s.title.trim());
  if (separate) lines.unshift(name);
  const story=templateOutline(item,options.shots,zh,options)?.story;
  if (story) lines.push((zh?"编排参考 · ":"Story reference · ")+story.question+" "+story.takeaway);
  const chart=options.chart;
  if (chart) lines.push(chart.values.join(", ")+" "+chart.unit+" · "+chart.source);
  const variant=options.variant || (metricIds.includes(item.id)?variableDefaults(item.id,zh):null);
  if (variant) lines.push((zh?"画面资料 · ":"Visual reference · ")+variableDescription(variant,zh));
  const {direction}=templateStructure(item,zh);
  return {...recipeDraft(item,zh,true),ratio:options.ratio,manualDuration:false,duration:options.duration,
    prompt:zh?`${title}根据文稿重新编排，保留关键信息。${direction}按内容和配音决定分镜与时长。`:
      `${title} Reorganize the supplied text and preserve key facts. ${direction} Let the story and delivery determine shots and length.`,
    material:{name:name+".txt",text:lines.join("\n")},template:null,filmRemix:null};
}

export function filmImage(id, layer, thumb = false) {
  const film = filmTemplates.find(f => f.id === id);
  if (layer === "art" && film?.art) return thumb ? `/inspiration/thumbs/${film.art}-480.webp` : `/inspiration/generated/${film.art}.webp`;
  if (layer === "icon" && film?.icon) return `/video/fluent/${film.icon}.png`;
  return null;
}

export function posterUrl(item,zh,admin=false) {
  const lang=zh?"zh":"en",hash=item.posters?.[lang];
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  const query=new URLSearchParams({poster:item.id,lang,hash,v:String(item.version)});
  return `${admin?"/api/admin/film-templates":"/api/animation/templates"}?${query}`;
}

// Code-only editions have separate version identities and no image dependencies.
// Never infer this edition from a missing poster on an editorial listing.
export function baseEdition(item) {
  return {...item,version:1000+item.version,builtin:true,art:null,icon:null};
}
export function filmRecipe(id,version) {
  const item=filmTemplates.find(f=>f.id===id);
  if(!item) return null;
  if(item.version===version) return item;
  const base=baseEdition(item);
  return base.version===version?base:null;
}
