import {auditionLines} from "./speech-timing.js";

// The approved price limits unique paid illustrations, never the number of cuts.
export const illustrationStyles = [
  ["ink", "写实手绘漫画", "Ink & watercolor", "Observational graphic novel, fine crosshatched ink, restrained watercolor on warm paper, believable anatomy, expressive faces and lived-in details."],
  ["wash", "国风水墨", "Ink wash", "Chinese ink wash on rice paper, dry brush contours, mineral pigments, atmospheric depth and negative space."],
  ["gouache", "治愈绘本", "Storybook", "Hand-painted gouache, soft grain, expressive silhouettes, natural sunlight, muted botanical colors."],
  ["cinema", "电影写实", "Cinematic", "Cinematic photographic realism, natural practical lighting, coherent perspective, shallow depth where motivated, subtle film grain."],
  ["noir", "黑白漫画", "Monochrome", "Black and white brush comics, fine screentones, expressive shadow shapes, dramatic but clear staging."],
  ["retro", "复古报刊", "Vintage print", "Mid-century editorial print illustration, coarse halftone, flat ochre and teal inks on warm stock."],
  ["oil", "厚涂油画", "Oil paint", "Figurative oil painting, visible impasto, unified natural lighting, textured edges and restrained complementary colors."],
  ["pastel", "粉彩插画", "Soft pastel", "Layered soft pastel and colored pencil, delicate paper grain, airy atmospheric perspective."],
];
export const densities = [["economy","经济","Economy",10],["standard","标准","Standard",6],["rich","精致","Detailed",4]];
export const moves = [["still","固定","Still"],["in","推近","Push in"],["out","拉远","Pull out"],["left","向左","Pan left"],["right","向右","Pan right"],["up","向上","Tilt up"],["down","向下","Tilt down"]];
export const artName=(id,zh)=>illustrationStyles.find(s=>s[0]===id)?.[zh?1:2];
export const defaultArt={style:"ink",density:"standard"};
export function artLimit(rows,density) {
  const period=densities.find(d=>d[0]===density)?.[3] || 6;
  const seconds=rows.reduce((sum,r)=>sum+(Number(r.duration)||0),0);
  return Math.max(1,Math.min(450,Math.ceil(seconds/period)));
}
export function artEstimate(rows,choice,offer,referenceRole) {
  const count=artLimit(rows,choice.density);
  const references=offer.references && count>1 ? (referenceRole==="subject"?1:2) : 0;
  const guided=offer.references && (references || referenceRole);
  return {count,references,max:references*offer.generate+count*(guided?Math.max(offer.edit,offer.generate):offer.generate)};
}
export function illustrationAssets(scenes) {
  return new Set(scenes.flatMap(s=>(s.panels || []).filter(p=>p.illustration && p.imageId).map(p=>p.imageId)));
}

export const plateBox={layer:"overlay",fit:"cover",x:0,y:0,w:100,h:100};

// Keep camera motion within overscan. CSS transform origin is also the focus
// for a push or pull. Only numerical values reach the authored stylesheet.
export function platePiece({move,x=50,y=50,amount=12},length,width,height,transition="cut") {
  const strength=Math.min(32,Math.max(1,amount))/100;
  const pan=["left","right","up","down"].includes(move);
  const frame=t=>{
    const scale=move==="in"?1+strength*t:move==="out"?1+strength*(1-t):pan?1+strength:1;
    const dx=move==="left"?1:move==="right"?-1:0;
    const dy=move==="up"?1:move==="down"?-1:0;
    return {scale,x:dx*(t-.5)*strength*width*.98,y:dy*(t-.5)*strength*height*.98};
  };
  const focus=n=>Math.max(0,Math.min(100,Number.isFinite(n)?n:50));
  return {html:'<div class="film-plate"></div>',
    css:".film-plate{position:absolute;inset:0;overflow:hidden;transform-origin:"+(pan?50:focus(x))+"% "+(pan?50:focus(y))+"%}",
    tracks:[{target:".film-plate",start:0,duration:length,from:frame(0),to:frame(1),ease:"linear"}],
    from:0,rate:1,original:length,length,transition};
}

// Allocate cuts after speech has settled. Never split a narration asset.
// If the final script has more rows than the budget, group nearby rows.
export function cutSlots(scenes,count) {
  const sizes=scenes.map(s=>s.duration);
  const parts=sizes.map(()=>1);
  for(let n=sizes.length;n<count;n++) {
    let best=-1;
    for(let i=0;i<sizes.length;i++) {
      if(parts[i]>=24 || sizes[i]/(parts[i]+1)<1.2) continue;
      if(best<0 || sizes[i]/parts[i]>sizes[best]/parts[best]) best=i;
    }
    if(best<0) break;
    parts[best]++;
  }
  let elapsed=0;
  const total=sizes.reduce((a,b)=>a+b,0);
  let last=-1;
  return scenes.flatMap((scene,i)=>{
    const period=scene.duration/parts[i];
    const words=Array.from(scene.narration?.trim() || "");
    const lines=auditionLines(scene);
    let start=0,from=0;
    const boundaries=lines.slice(0,-1).map((line,k)=>{
      // Prefer the synthesizer's exact character index, keeping punctuation.
      const until=scene.voiceTiming?.marks?.at(-1)?.[0]===words.length ? scene.voiceTiming.marks[k]?.[0]
        : from+Array.from(line.text).length;
      from=until;
      return {time:line.end,until};
    });
    from=0;
    return Array.from({length:parts[i]},(_,n)=>{
      const final=n===parts[i]-1;
      const target=period*(n+1);
      const nearest=!final && boundaries.filter(b=>b.time-start>=1.2 && scene.duration-b.time>=(parts[i]-n-1)*1.2 &&
        b.until>from && Math.abs(b.time-target)<=Math.min(1.4,period*.3))
        .sort((a,b)=>Math.abs(a.time-target)-Math.abs(b.time-target))[0];
      const end=final?scene.duration:nearest?.time ?? target;
      const length=end-start;
      const until=final?words.length:nearest?.until ?? Math.round((words.length-from)*length/(scene.duration-start))+from;
      const group=count<scenes.length?Math.min(last+1,Math.floor((elapsed+length/2)*count/total)):last+1;
      const narration=words.slice(from,until).join("");
      start=end;
      from=until;
      elapsed+=length;
      last=group;
      return {group,row:i,length,part:n,narration};
    });
  });
}
