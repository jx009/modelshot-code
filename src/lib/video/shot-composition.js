// This is a layout vocabulary, not a set of canned storyboards. The same
// approved action and composition guide the sketch, pacing and director.
export const compositions=[
  ['macro','主体特写','Close detail'],['timeline','时间演进','Chronology'],['compare','并列对照','Compare'],
  ['route','路径与空间','Spatial path'],['process','分步推演','Process'],['cutaway','结构拆解','Cutaway'],
  ['data','数据变化','Data'],['character','人物叙事','Character'],['panorama','全景收束','Wide view'],
];
export function compositionFor(scene) {
  if (compositions.some(([id])=>id===scene?.composition)) return scene.composition;
  const cue=`${scene?.title || ''} ${scene?.description || ''}`;
  for (const [id,re] of [
    ['compare',/对比|对照|并行|并列|并存|分屏|分岔|compare|parallel|split.screen/i],
    ['cutaway',/剖面|拆解|爆炸图|结构|内层|cutaway|exploded|inside/i],
    ['macro',/特写|推近|微距|局部|放大|macro|close.up|zoom in/i],
    ['data',/折线|柱状|柱形|图表|增长|统计|chart|graph|plot|histogram/i],
    ['route',/路径|迁徙|版图|路线|地图|舆图|空间|map|route|migration/i],
    ['timeline',/年表|时间带|时间线|时间轴|年代|演进|演变|更替|timeline|chronolog/i],
    ['character',/人物|角色|男孩|女孩|主角|对话|行人|character|person|dialogue/i],
    ['process',/步骤|阶段|顺序|流程|过程|箭头|step|process|sequence/i],
    ['panorama',/拉远|鸟瞰|全景|全貌|收束|wide|panoram|zoom out/i],
  ]) if (re.test(cue)) return id;
  return 'auto';
}

// Keep authors' explicit static or typographic directions. Otherwise a long
// illustrated explainer should not be accepted as a series of opacity-only
// titles. Inspect only newly generated footage, never legacy user projects.
export function illustrationRequired(prompt,intent,styled=false) {
  return (styled || intent.lesson) && !/纯文字|字排|文字动效|字幕片|静态|幻灯片|极简文字|typograph|text.only|static|slide.?show/i.test(prompt || '');
}
export function movesGeometry(track) {
  return ['x','y','rotate','scale','strokeDashoffset'].some(k=>{
    const initial=k==='scale'?1:0;
    return Math.abs((track.to[k]??initial)-(track.from[k]??initial))>(['x','y','rotate'].includes(k)?1:.01);
  });
}
export function sceneMotionIssue(shot,seconds,targets) {
  const movement=shot.tracks.filter(movesGeometry);
  if (!movement.length) return 'Animate the illustration itself: trace, rotate, translate or scale a meaningful element, not only opacity.';
  const geometry=/<(?:path|polygon|polyline|line|ellipse|circle|rect|use)\b/i.test(shot.html) || /(?:border-radius|clip-path|conic-gradient|skew|polygon\()/i.test(shot.css);
  if (!geometry && !/<(?:div|figure|section|article)\b/i.test(shot.html)) return 'Add an original illustration or a diagram demonstrating the subject, not a moving title alone.';
  const actors=targets?movement.filter(track=>targets.has(track)):movement;
  if (!actors.length) return 'The movement targets only text or hidden nodes. Animate the diagram, its enclosing group or an illustrated element directly.';
  if (seconds>=4 && actors.every(t=>targets ? targets.get(t)<seconds*.32 : t.start+t.duration<seconds*.32 && !t.stagger)) return 'Stage a second action or continuous motion after the entrance. Keep the final pose readable.';
  return null;
}

// Detect a duplicated scene whose author only swapped display text, palette
// or cue times. Distinct geometry, transforms or animation paths remain valid.
export function graphicSignature(part) {
  if (!part?.html || !Array.isArray(part.tracks)) return null;
  const normalize=s=>s.replace(/#[a-f0-9]{6,8}\b/gi,'#color').replace(/\s+/g,' ').trim();
  const html=normalize(part.html.replace(/>[^<>]*</g,'><'));
  const motion=part.tracks.map(({target,from,to})=>[target,...[from,to].map(frame=>Object.entries(frame || {}).sort(([a],[b])=>a.localeCompare(b)))]);
  return JSON.stringify([html,normalize(part.css || ''),motion]);
}
