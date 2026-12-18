import {chooseStyle,scoreStyles} from "./score-styles.js";
import {ensembleMusic} from "./ensemble.js";
import {sliceNotes} from "./film-splice.js";
import {planSeconds,millis} from "./shot-plan.js";

// One arrangement for the whole film. Store the resulting windows with the
// editable scenes, including the oscillator offset of notes crossing a cut.
const palettes={
  history:{bpm:78,root:50,scale:[0,2,4,7,9],bass:[0,-5,-3,0],theme:[0,2,3,4,3,1,2,0]},
  gentle:{bpm:72,root:48,scale:[0,3,5,7,10],bass:[0,-4,-2,-5],theme:[3,1,2,0,1,4,3,0]},
  clear:{bpm:94,root:53,scale:[0,2,4,7,9],bass:[0,-3,-5,0],theme:[0,3,2,1,4,3,1,2]},
  pulse:{bpm:114,root:50,scale:[0,3,5,7,10],bass:[0,-2,-5,-2],theme:[0,0,3,1,4,2,3,1]},
};

// Store only a stable 32-bit variation, never a project or user identifier.
function variation(value) {
  let hash=2166136261;
  for (const c of String(value)) hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return hash>>>0;
}

export function arrangement(input,genre,count,{identity="",subject="",scenes=[]}={}) {
  const fallback=genre==="history"?"history":genre==="story"?"gentle":
    ["brand","product","data","motion"].includes(genre)?"pulse":"clear";
  const moodHint=typeof input?.mood==="string" && Object.hasOwn(palettes,input.mood)?input.mood:null;
  const seed=variation([identity,subject,genre].join("|"));
  const style=typeof input?.style==="string" && Object.hasOwn(scoreStyles,input.style)?input.style:
    chooseStyle(subject,genre,moodHint || fallback,seed);
  const preset=scoreStyles[style],mood=moodHint || preset.mood;
  const bpm=Number.isFinite(input?.bpm)?Math.max(60,Math.min(132,Math.round(input.bpm))):preset.bpm+2*((seed>>>8)%5-2);
  const motif=Array.isArray(input?.motif) && input.motif.length>=4 && input.motif.length<=8 &&
    input.motif.every(n=>Number.isInteger(n) && n>=0 && n<=4)?input.motif:palettes[mood].theme;
  const climax=Number.isInteger(input?.climax) && input.climax>0 && input.climax<=count?input.climax:Math.max(1,count-1);
  const scene=scenes[climax-1];
  const phrase=typeof input?.peakPhrase==="string"?input.peakPhrase.trim().slice(0,80):"";
  const peakPhrase=phrase && scene?.narration?.includes(phrase)?phrase:scene?.focusPhrase;
  return {version:2,style,seed,mood,bpm,motif,climax,...(peakPhrase?{peakPhrase}:{})};
}

// A template copy starts with the music heard in its preview. Remixes based
// on a new title or script get another variation, stable across TTS passes.
export function templateArrangement(item,count,scenes=[],title=item.title) {
  const input=item.id==="dynasty-river"?{style:"guofeng",bpm:82,motif:[0,2,3,2,0,1,3,4],climax:5}:
    item.id==="tcp-handshake"?{style:"circuit",bpm:96,motif:[0,2,4,3,2,1],climax:5}:null;
  return arrangement(input,item.genre,count,{
    identity:[item.id,title,...scenes.map(s=>s.narration)].join("|"),
    subject:[item.id,item.title,item.titleEn].join(" "),scenes
  });
}

export function remixArrangement(plan,style,take) {
  const current=plan.arrangement;
  const same=style===current.style;
  const settings=arrangement({style,climax:current.climax,peakPhrase:current.peakPhrase,
    ...(same?{bpm:current.bpm,motif:current.motif,mood:current.mood}:{})},plan.genre,plan.scenes.length,
    {identity:[current.seed,style,take].join("|"),subject:plan.title,scenes:plan.scenes});
  if (current.peakShotId) settings.peakShotId=current.peakShotId;
  return settings;
}

export function filmMusic(scenes,settings) {
  if (!scenes.length) return [];
  if (settings.version===2 && Object.hasOwn(scoreStyles,settings.style)) return ensembleMusic(scenes,settings);
  // Existing unversioned arrangements retain their old sound when retimed.
  const {mood,bpm,motif,climax}=settings;
  const {root,scale,bass}=palettes[mood];
  const total=planSeconds(scenes), beat=60/bpm, bar=beat*4;
  const peakIndex=Math.min(climax,scenes.length)-1;
  const peak=planSeconds(scenes.slice(0,peakIndex))+scenes[peakIndex].duration*.73;
  const final=Math.max(0,total-Math.min(total*.35,beat*2.4));
  const cues=[];
  function add(sound,note,start,length,gain) {
    start=millis(start);
    const duration=millis(Math.min(total-start,length));
    if (duration>=.025) cues.push({sound,note,endNote:note,start,duration,gain});
  }
  for(let i=0;i*bar<final;i++) {
    const at=i*bar, chord=root+bass[i%bass.length];
    const strength=Math.max(0,1-Math.abs(at-peak)/Math.max(bar,total*.4));
    const intensity=.74+.26*strength;
    add("pad",chord,at,Math.min(bar+.38,final-at+.35),.30*intensity);
    add("bass",chord-12,at,Math.min(beat*1.65,final-at),.19*intensity);
    // Offset the answering phrase every other bar.
    const pattern=mood==="gentle"?[0,2.5]:i%2?[0,1.5,3]:[0,1,2.5];
    for(const [j,offset] of pattern.entries()) {
      const start=at+offset*beat;
      if (start>=final-.2) break;
      const degree=motif[(i*3+j)%motif.length];
      const accent=Math.abs(start-peak)<beat;
      add(accent?"bell":"keys",root+12+scale[degree]+(accent?12:0),start,beat*1.72,(accent ? .23 : .31)*intensity);
      if (mood==="pulse" && j!==1) add("kick",36,start,.26,.24*intensity);
    }
  }
  add("pad",root,final,total-final,.25);
  add("keys",root+12,final,total-final,.32);
  return cues;
}

export function chapterMusic(cues,start,duration) {
  return sliceNotes(cues,start,start+duration);
}
