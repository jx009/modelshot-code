// Data shared by the director, template compiler, picker and mix validator.
// Roles are ordered by function: harmony, melody, answering voice, ornament.
const style=(zh,en,mood,bpm,voices,rhythm,mode,arc)=>({zh,en,mood,bpm,voices,rhythm,mode,arc});
export const scoreStyles={
  guofeng:style("国风长卷","Dynastic scroll","history",84,["cello","zither","flute","harp"],"flow","gong","rise"),
  ink:style("水墨留白","Ink wash","gentle",68,["strings","flute","zither","harp"],"open","gong","breath"),
  chronicle:style("史诗弦乐","Chronicle","history",78,["cello","strings","piano","harp"],"march","minor","rise"),
  archive:style("人文纪实","Documentary","history",76,["cello","piano","strings","pizz"],"open","minor","waves"),
  chamber:style("室内小品","Chamber waltz","clear",98,["cello","piano","flute","pizz"],"waltz","major","waves"),
  intimate:style("独奏钢琴","Solo piano","gentle",72,["piano","piano","piano","piano"],"flow","major","breath"),
  nocturne:style("夜曲","Nocturne","gentle",66,["piano","strings","harp","piano"],"waltz","minor","breath"),
  nature:style("林间晨光","Forest light","gentle",76,["strings","harp","flute","kalimba"],"flow","major","waves"),
  wonder:style("奇妙课堂","Curiosity","clear",104,["piano","kalimba","pizz","flute"],"skip","major","waves"),
  puzzle:style("推理与发现","Investigation","clear",102,["cello","pizz","piano","kalimba"],"sync","minor","rise"),
  clarity:style("轻快科普","Discovery","clear",94,["piano","harp","pizz","electric"],"skip","major","rise"),
  orbit:style("星际漫游","Orbit","gentle",72,["strings","electric","harp","flute"],"open","minor","waves"),
  circuit:style("数字脉络","Circuits","pulse",112,["electric","pizz","electric","kalimba"],"sync","minor","waves"),
  signal:style("未来科技","Signals","pulse",108,["strings","electric","pizz","piano"],"grid","minor","rise"),
  daylight:style("明亮商业","Daylight","pulse",114,["piano","electric","harp","pizz"],"grid","major","rise"),
  velvet:style("质感轻奢","Velvet","gentle",82,["electric","piano","strings","harp"],"swing","major","breath"),
  playful:style("俏皮动画","Playful","clear",118,["pizz","kalimba","flute","piano"],"skip","major","waves"),
  journey:style("旅行叙事","Journey","clear",96,["cello","harp","strings","piano"],"waltz","major","rise"),
  suspense:style("悬念渐强","Suspense","history",88,["cello","piano","pizz","strings"],"march","minor","rise"),
  twilight:style("都市微光","Twilight","pulse",92,["electric","piano","kalimba","electric"],"swing","minor","waves")
};

export const scoreStyleIds=Object.keys(scoreStyles);
export const scoreLabel=(id,zh)=>scoreStyles[id]?.[zh?"zh":"en"] || "";

const subjects=[
  [/中国.*(?:历史|王朝|朝代)|朝代|王朝|秦汉|唐宋|dynast|guofeng|国风|古风/i,["guofeng","ink"]],
  [/水墨|书法|山水|园林|诗词|calligraphy/i,["ink","guofeng"]],
  [/宇宙|星系|行星|月相|太空|星空|astronomy|planet|galaxy|space|orbit|lunar/i,["orbit","nocturne"]],
  [/自然|植物|森林|动物|花园|海洋|生态|forest|ocean|garden|nature/i,["nature","journey"]],
  [/网络|算法|芯片|编程|代码|数据|人工智能|tcp|algorithm|circuit|network|digital/i,["signal","circuit"]],
  [/悬疑|谜案|调查|侦探|mystery|detective/i,["suspense","puzzle"]],
  [/儿童|童话|漫画|卡通|comic|kids|cartoon/i,["playful","wonder"]],
  [/咖啡|可可|香水|珠宝|coffee|luxury|cocoa|perfume/i,["velvet","twilight"]]
];
const genres={
  history:["archive","chronicle","guofeng"],story:["journey","intimate","nocturne","playful"],
  explain:["clarity","puzzle","chamber"],class:["wonder","clarity","chamber"],
  brand:["velvet","daylight","journey"],product:["daylight","velvet","twilight"],
  data:["signal","circuit","puzzle"],motion:["circuit","playful","twilight"]
};
export function chooseStyle(subject,genre,mood,seed) {
  const options=subjects.find(([re])=>re.test(subject))?.[1] || genres[genre] ||
    scoreStyleIds.filter(id=>scoreStyles[id].mood===mood);
  return options[seed%options.length];
}
