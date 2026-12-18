import {shotCaptions} from "./animation-director.js";
import {focusWindow} from "./film-story.js";
import {millis,planSeconds} from "./shot-plan.js";
import {scoreStyles} from "./score-styles.js";

const rhythms={
  open:[[0,2.5],[1],[0,1.5,3],[.5,2]],
  flow:[[0,1.5,2.5],[.5,2,3],[0,1,2.5,3.5],[0,2]],
  march:[[0,1,3],[0,2,2.75],[0,1.5,2],[1,3]],
  waltz:[[0,1,2],[0,1.5],[0,.5,1,2],[0]],
  skip:[[0,.75,2,3],[.5,1.5,3],[0,1,2.5],[.5,2]],
  sync:[[.5,1.5,2.75],[0,1.75,3.5],[.5,1,2.5,3],[0,2.5]],
  grid:[[0,1,1.5,3],[0,1.5,2.5],[.5,1,2,3.5],[0,1,2]],
  swing:[[0,1.667,2.667],[.667,2,3.667],[0,.667,2,3],[.667,2.667]]
};
// Triads relative to tonic. Strong beats belong to the harmony, while
// pickups and passing notes are drawn from the director's five-note motif.
const modes={
  gong:{scale:[0,2,4,7,9],chords:[[0,4,7],[-3,0,4],[-8,-3,0],[-5,0,2],[-10,-5,-3]]},
  major:{scale:[0,2,4,7,9],chords:[[0,4,7],[-3,0,4],[-7,-3,0],[-5,-1,2],[-10,-7,-3]]},
  minor:{scale:[0,3,5,7,10],chords:[[0,3,7],[-4,0,3],[-7,-4,0],[-2,2,5],[-9,-5,-2]]}
};
const progressions=[[0,1,2,3,0,4,2,3],[0,2,1,3,1,2,3,0],[0,3,1,2,4,1,3,0],[0,1,4,3,2,0,1,3]];
const fit=(note,lo,hi)=>note<lo?fit(note+12,lo,hi):note>hi?fit(note-12,lo,hi):note;
const near=(chord,note)=>chord.map(n=>n+12*Math.round((note-n)/12)).reduce((a,b)=>Math.abs(a-note)<=Math.abs(b-note)?a:b);
const sustained=sound=>["strings","cello","flute"].includes(sound);

export function scorePeak(scenes,settings) {
  let i=settings.peakShotId?scenes.findIndex(s=>s.shotId===settings.peakShotId):-1;
  if (i<0) i=Math.max(0,Math.min(settings.climax,scenes.length)-1);
  if (settings.peakPhrase && !scenes[i].narration?.includes(settings.peakPhrase)) {
    const match=scenes.findIndex(s=>s.narration?.includes(settings.peakPhrase));
    if (match>=0) i=match;
  }
  const scene=scenes[i];
  const phrase=settings.peakPhrase && scene.narration?.includes(settings.peakPhrase)?settings.peakPhrase:scene.focusPhrase;
  const window=phrase && scene.narration?focusWindow({focusPhrase:phrase},shotCaptions(scene,1280),true):null;
  return millis(planSeconds(scenes.slice(0,i))+(window?.start ?? scene.duration*.63));
}

function energy(arc,at,total,peak,bar) {
  const lift=Math.max(0,1-Math.abs(at-peak)/Math.max(2*bar,Math.min(8*bar,total*.33)));
  const opening=Math.min(1,at/(2*bar));
  const cycle=.5-.5*Math.cos(Math.PI*at/(4*bar));
  const body=arc==="rise" ? .22+.30*Math.min(1,at/Math.max(bar,peak)):
    arc==="breath" ? .15+.18*cycle:.24+.34*cycle;
  return Math.min(1,.12+opening*body+.62*lift);
}

export function ensembleMusic(scenes,settings) {
  const {bpm,motif,seed,style}=settings;
  const {voices,mode,rhythm,arc}=scoreStyles[style];
  const {scale,chords}=modes[mode];
  const total=planSeconds(scenes),beat=60/bpm,bar=beat*(rhythm==="waltz"?3:4);
  const peak=Math.min(total-.08,scorePeak(scenes,settings));
  const coda=millis(total-Math.min(total*.32,beat*2.8));
  const tonic=[48,50,53,55,51,52][seed%6];
  function harmony(barIndex) {
    const sequence=progressions[((seed>>>4)+Math.floor(barIndex/8))%progressions.length];
    return chords[sequence[barIndex%sequence.length]];
  }
  const tune=motif.map((_,i)=>motif[(i+(seed>>>6)%motif.length)%motif.length]);
  const lanes=[[],[],[],[]];
  let state=seed;
  function random() {
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return state/4294967296;
  }
  function put(lane,note,at,seconds,gain,sound=voices[lane]) {
    const start=millis(at);
    if (start<0 || start>=total) return;
    const low=sound==="kalimba"?69:sound==="flute"?61:sound==="pizz"?54:sound==="strings"?50:39;
    const pitch=fit(note,low,sound==="cello"?60:83);
    lanes[lane].push({sound,note:pitch,endNote:pitch,start,duration:millis(seconds),gain:millis(gain)});
  }
  let cursor=0;
  for (let i=0;i*bar<coda;i++) {
    const at=i*bar,phrase=Math.floor(i/4),turn=i%4;
    const chord=harmony(i);
    const power=energy(arc,at,total,peak,bar);
    const strength=.58+.42*power;
    const space=turn===3 && Math.abs(peak-at)>bar;
    // Let the bass breathe across the turnaround. Short instruments play
    // broken chords instead of reiterating a drum hit on each downbeat.
    if (!space || power>.55) {
      const sustain=sustained(voices[0]);
      put(0,tonic+chord[0],at,sustain?bar:beat*2.1,.32*strength);
      if (!sustain && power>.36) put(0,tonic+chord[2],at+beat*1.55,beat*1.7,.22*strength);
    }
    const patterns=rhythms[rhythm];
    const pattern=patterns[(turn+(seed>>>11)+Math.floor(phrase/2))%patterns.length];
    const lead=phrase%3===1 && turn!==3?voices[2]:voices[1];
    for (const [j,offset] of pattern.entries()) {
      const degree=tune[cursor++%tune.length];
      if ((power<.38 && j%2) || (space && j>0) || (j>0 && random()<.12)) continue;
      const note=scale[phrase%4===2?4-degree:degree];
      const pitch=tonic+12+(j===0 || offset===2?near(chord,note):note);
      const start=at+offset*beat+(j?random()*.028:0);
      if (start>coda-.17 || Math.abs(start-peak)<beat*.42) continue;
      if (lead==="zither" && j===0 && turn===2 && power>.36) {
        const grace=scale.filter(n=>n<pitch-tonic-12).at(-1) ?? -3;
        put(3,tonic+12+grace,start-beat*.19,beat*.26,.23*strength,"zither");
      }
      put(1,pitch,start,beat*(sustained(lead)?1.65:1.95),(.33+.08*random())*strength,lead);
    }
    if ((turn%2 || power>.53) && !space) {
      const answer=lead===voices[2]?voices[1]:voices[2];
      const offset=rhythm==="waltz"?1:1.5+random()*.5;
      put(2,tonic+12+chord[1],at+beat*offset,beat*1.82,.26*strength,answer);
      if (power>.68 && (rhythm==="grid" || rhythm==="sync")) {
        for (const [j,pitch] of chord.entries()) {
          put(3,tonic+12+pitch,at+bar-(1.25-j*.375)*beat,beat*.42,.19*strength);
        }
      } else if (power>.68) put(3,tonic+12+chord[2],at+bar-.65*beat,beat*.9,.25*strength);
    }
  }
  // Resolve even when the narration ends between beats. The accent has its
  // own lane and follows the spoken phrase rather than a quantized bar.
  for (const lane of lanes) {
    while (lane.length && lane.at(-1).start>=coda-.08) lane.pop();
    for (const cue of lane) cue.duration=millis(Math.min(cue.duration,coda-cue.start));
  }
  put(0,tonic,coda,total-coda,.25);
  put(1,tonic+12,coda+(total-coda)*.07,total-coda,.32);
  if (total>4) put(2,tonic+7,coda+(total-coda)*.29,total-coda,.20);
  if (total>1.5) {
    lanes[3]=lanes[3].filter(c=>Math.abs(c.start-peak)>beat);
    const chord=peak>=coda?chords[0]:harmony(Math.floor(peak/bar));
    put(3,tonic+12+chord[2],peak,beat*2.3,.52,voices[3]);
  }
  // Four monophonic lanes bound work to 4x duration, even for arbitrary cuts.
  return lanes.flatMap(lane=>{
    lane.sort((a,b)=>a.start-b.start);
    for (const [i,cue] of lane.entries()) {
      cue.duration=millis(Math.min(cue.duration,(lane[i+1]?.start ?? total)-cue.start));
    }
    return lane.filter(c=>c.duration>=.045);
  }).sort((a,b)=>a.start-b.start);
}
