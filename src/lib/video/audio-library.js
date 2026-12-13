// Files and provenance live together under public/video. Only these identifiers
// may resolve to local assets; no user-provided paths enter the renderer.
export const musicBeds=[
  ["calm-loop","清晨 · 舒缓循环","Calm loop","wipics",19.38,314222],
  ["jrpg-piano","旅途 · 叙事钢琴","JRPG Piano","Joth",24.89,501990],
  ["mystical-piano","秘境 · 氛围钢琴","Mystical Piano","IndieTeur",98.22,3929995],
].map(([id,zh,en,author,duration,bytes])=>({id:`cc0-${id}`,zh,en,author,duration,bytes,src:`/video/music/${id}.mp3`}));
export const accents=[
  ["air-whoosh","掠过","Air whoosh",757,71,12330],
  ["book-page-flip","书页翻转","Page turn",1215,499,18096],
  ["deep-sub-drop","低频落点","Sub drop",1000,0,17180],
  ["waterdrop-ui-click","水滴","Water drop",581,0,10418],
  ["crisp-block-click","落印","Block click",758,0,13422],
  ["mechanical-keyboard-click","键盘敲击","Mechanical keys",1280,0,4665],
  ["typewriter-ding","打字机回车","Typewriter",1056,0,17711],
  ["bright-notification-chime","提示铃","Notification",689,0,8415],
  ["reverse-bell-sweep","回旋铃声","Reverse bell",846,577,13497],
  ["olympus-camera-shutter-click","相机快门","Shutter",1562,503,20121],
  ["paper-3","纸张摩擦","Paper",550,0,9639],
  ["bubble-pop-ui-tap","气泡","Bubble pop",309,0,5063],
].map(([id,zh,en,length,sync,bytes])=>({id,zh,en,duration:length/1000,sync:sync/1000,bytes,src:`/video/soundkit/${id}.mp3`}));
export const bundledMusic=id=>musicBeds.find(track=>track.id===id);
export const bundledEffect=id=>accents.find(track=>track.id===id);
export const musicURL=id=>bundledMusic(id)?.src || `/api/video/music/${encodeURIComponent(id)}/audio`;
const tags={
  'cc0-calm-loop':['轻柔 · 温暖','生活 · 自然','Gentle · warm','Life · nature'],
  'cc0-jrpg-piano':['轻快 · 探索','旅行 · 故事','Bright · adventure','Travel · stories'],
  'cc0-mystical-piano':['神秘 · 沉静','历史 · 科普','Mystical · calm','History · science'],
};
export const musicChoices=(zh,tracks)=>[...musicBeds.map(({id,zh:cn,en,author,src,duration})=>({id,author,mood:tags[id][zh?0:2],scene:tags[id][zh?1:3],name:`${zh?cn:en} · ${author} · CC0`,previewUrl:src,duration})),...tracks];
