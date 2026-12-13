// Source loop boundaries are copied into the project. Editing the catalog
// later must not move the loop point of a completed version.
export function validLoop(loop,duration) {
  if (!loop) return true;
  const {from,to}=loop;
  return Number.isFinite(from) && Number.isFinite(to) && from>=0 && to<=1800 &&
    to-from>=.5-1e-6 && to-from<=30.000001 && (!Number.isFinite(duration) || to<=duration+.001);
}
export function musicPosition(track,elapsed,sourceDuration) {
  const offset=track.offset || 0;
  const at=offset+elapsed;
  if (!track.loop) return at;
  if (!track.region) return sourceDuration?at%sourceDuration:at;
  const {from,to}=track.region,period=to-from;
  return from+((at-from)%period+period)%period;
}
export function trimMusic(bed,delta) {
  const value=bed.loop && bed.region?musicPosition(bed,delta):bed.offset+delta;
  const rounded=Math.round(value*1000)/1000;
  return bed.loop && bed.region && rounded>=bed.region.to?bed.region.from:rounded;
}
export function matchedMusic(songs,{prompt='',tone='',duration=0,spoken=false}={}) {
  const themes=[
    [/历史|朝代|纪录|王朝|history|dynast|documentary/i,/历史|史诗|纪录|沉静|庄重|history|epic|documentary|mystical/i],
    [/科学|科普|原理|讲解|教学|科技|science|explain|lesson|teacher|curious/i,/科普|课堂|教学|科技|沉静|science|education|lesson|ambient/i],
    [/故事|动画|冒险|旅行|漫画|story|stories|adventure|playful/i,/故事|冒险|轻快|旅行|story|stories|adventure|travel|bright/i],
    [/产品|新品|发布|宣传|品牌|product|launch|brand|energy/i,/产品|发布|宣传|轻快|律动|广告|product|launch|bright|upbeat|brand/i],
    [/温暖|舒缓|自然|生活|安静|calm|life|nature|warm/i,/生活|温暖|舒缓|轻柔|自然|gentle|warm|life|nature/i],
  ];
  const context=`${prompt} ${tone}`;
  const active=themes.filter(([test])=>test.test(context));
  return songs.filter(song=>song.category!=='effect' && Number.isFinite(song.duration) && song.duration>0).map(song=>{
    const tags=`${song.name} ${song.scene || ''} ${song.mood || ''}`;
    const theme=active.some(([,test])=>test.test(tags));
    const pace=spoken && song.bpm && song.bpm<=105;
    const full=duration>0 && song.duration>=duration;
    const region=!!song.region && validLoop(song.region,song.duration);
    const points=(theme?8:0)+(pace?2:0)+(full?3:region?2:0);
    return {song,points,theme,pace:!!pace,full,region};
  }).sort((a,b)=>b.points-a.points).slice(0,3);
}
