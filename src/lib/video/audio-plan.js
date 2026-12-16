import {MAX_FILM_SECONDS} from "./film-capacity.mjs";
import {validLoop} from "./music-region.js";
import {speechSlices} from "./clip-sources.js";
import {bundledMusic,bundledEffect} from "./audio-library.js";
import {duckProfile,musicDuck,effectDuck} from "./ducking.mjs";
// One declarative mix plan for browser playback, offline HTML, shared versions
// and the isolated renderer. All offsets are seconds, relative to the clip.
export const isEffect = cue => ["air","sweep","tick"].includes(cue.sound);
export const defaultBed = Object.freeze({start:0,offset:0,end:null,fadeIn:0,fadeOut:0,loop:true,duck:true});
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const ms=v=>Math.round(v*1000)/1000;

// Keep voice edge fades short. They smooth an edit, not a substitute for
// trimming or muting a line the author expected to hear.
export function voiceFadeAllowed(take) {
  const fadeIn=take?.fadeIn || 0,fadeOut=take?.fadeOut || 0;
  return fadeIn>=0 && fadeOut>=0 && Math.max(fadeIn,fadeOut)<=1 && fadeIn+fadeOut<=take.duration*.5+.000001;
}
export function mixProblem(plan,duration) {
  const bed=plan.bed || defaultBed;
  const end=bed.end ?? duration;
  if (bed.region && (!bed.loop || !validLoop(bed.region,plan.musicAsset?plan.musicDuration:bundledMusic(plan.music)?.duration) ||
      bed.offset<bed.region.from || bed.offset>=bed.region.to)) return "ANIMATION_MUSIC_RANGE";
  if ((plan.music || plan.musicAsset) && (bed.start>=end || end>duration+.001 || bed.fadeIn+bed.fadeOut>end-bed.start+.001)) return "ANIMATION_MUSIC_RANGE";
  if (plan.music && bundledMusic(plan.music) && bed.offset>=bundledMusic(plan.music).duration) return "ANIMATION_MUSIC_RANGE";
  if (plan.musicAsset && plan.musicDuration && bed.offset>=plan.musicDuration) return "ANIMATION_MUSIC_RANGE";
  if (plan.speechAsset && ((plan.speechStart || 0)<0 || (plan.speechDuration ?? duration)<.025 ||
      (plan.speechStart || 0)+(plan.speechDuration ?? duration)>duration+.001)) return "ANIMATION_VOICE_LONG";
  if (plan.speechAsset && plan.speechFade && !voiceFadeAllowed({...plan.speechFade,duration:plan.speechDuration ?? duration})) return "ANIMATION_VOICE_FADE";
  let effects=0;
  for (const shot of plan.scenes || []) {
    if (speechSlices(shot).some(t=>!voiceFadeAllowed(t))) return "ANIMATION_VOICE_FADE";
    if (speechSlices(shot).some(t=>t.duration<.0001 || t.start+t.duration+(shot.voiceOffset||0)>shot.duration+.001)) return "ANIMATION_VOICE_LONG";
    if (shot.voiceId && ((shot.voiceOffset || 0)>=shot.duration || (shot.voiceOffset || 0)+(shot.voiceDuration || shot.duration)>shot.duration+.001)) return "ANIMATION_VOICE_LONG";
    for (const cue of shot.fx || []) {
      const sample=cue.sample && bundledEffect(cue.sample);
      if (cue.sample && (!sample || cue.offset+cue.duration>sample.duration+.001)) return "ANIMATION_EFFECT_RANGE";
      if (cue.start+cue.duration>shot.duration+.001 || ++effects>24) return "ANIMATION_EFFECT_RANGE";
    }
  }
  return null;
}

// Merge on the film clock before trimming: a song can begin in a pause
// between two takes, or a loop can wrap in the middle of the same sentence.
function speechPhrases(voices,profile) {
  const spans=[];
  for (const voice of voices.filter(v=>v.volume!==0).sort((a,b)=>a.start-b.start)) {
    const from=ms(voice.start),to=ms(voice.start+voice.duration);
    if (from>=to) continue;
    const last=spans.at(-1);
    if (last && ms(from-last[1])<=profile.bridge) last[1]=Math.max(to,last[1]);
    else spans.push([from,to]);
  }
  return spans;
}

function localWindows(spans,start,duration) {
  return spans.flatMap(([from,to])=>{
    const a=ms(Math.max(0,from-start)),b=ms(Math.min(duration,to-start));
    return a<b?[[a,b]]:[];
  });
}

export function speechWindows(voices,start,duration) {
  return localWindows(speechPhrases(voices,musicDuck),start,duration);
}

export function mixGain(track,time) {
  const local=time-track.start;
  if (local<0 || local>=track.duration) return 0;
  let gain=track.volume;
  if (track.fadeIn) gain*=clamp(local/track.fadeIn,0,1);
  if (track.fadeOut) gain*=clamp((track.duration-local)/track.fadeOut,0,1);
  const {attack,hold,release,depth}=duckProfile(track.kind);
  for (const [start,end] of track.ducking || []) {
    const phase=clamp(Math.min((local-start+attack)/attack,(end+hold+release-local)/release),0,1);
    gain*=1-depth*(1-Math.cos(Math.PI*phase))/2;
  }
  return gain;
}

// No browser-specific audio graph details in this function. `asset`, `library`
// and `cues` are private source selectors, stripped before a track is published.
export function mixPlan(plan,scenes,score,duration) {
  const voiceLevel=plan.voiceVolume ?? 1;
  const voices=plan.speechAsset ? [{kind:"speech",asset:plan.speechAsset,start:plan.speechStart || 0,offset:plan.speechSourceOffset || 0,tempo:plan.speechTempo || 1,duration:Math.min(duration,plan.speechDuration || duration),volume:voiceLevel,loop:false,...(plan.speechFade || {})}]
    : scenes.flatMap(s=>speechSlices(s).map((take,event)=>({kind:"voice",event,asset:take.asset,shot:s.index,tempo:take.tempo,offset:take.offset,
      start:s.start+(s.voiceOffset || 0)+take.start,duration:take.duration,...(take.fadeIn?{fadeIn:take.fadeIn}:{}),...(take.fadeOut?{fadeOut:take.fadeOut}:{}),volume:voiceLevel*(s.voiceGain ?? 1)*take.gain,loop:false})));
  const tracks=voices.slice(),bed=plan.bed || defaultBed;
  const phrases=plan.bed && bed.duck?speechPhrases(voices,musicDuck):[];
  const dialogue=plan.bed && bed.duck?speechPhrases(voices,effectDuck):[];
  if ((plan.musicAsset || plan.music) && plan.volume!==0) {
    const builtin=bundledMusic(plan.music);
    const length=(bed.end ?? duration)-bed.start;
    tracks.push({kind:"music",...(plan.musicAsset?{asset:plan.musicAsset}:builtin?{builtin}:{library:plan.music}),start:bed.start,duration:length,offset:bed.offset,
      loop:bed.loop,...(bed.loop && bed.region?{region:bed.region}:{}),volume:plan.volume ?? .18,fadeIn:bed.fadeIn,fadeOut:bed.fadeOut,ducking:localWindows(phrases,bed.start,length)});
  }
  // Legacy snapshots used one pre-ducked master. Keep their byte budget and
  // gain staging unchanged until an explicit mix edit separates the stems.
  const separate=!!plan.bed;
  const notes=separate?score.filter(c=>!isEffect(c)):score;
  if (notes.length && plan.scoreVolume!==0) tracks.push({kind:"score",cues:notes,start:0,duration,volume:plan.scoreVolume ?? 1,loop:false,
    ducking:localWindows(phrases,0,duration)});
  if (separate && plan.effects!==false && plan.fxVolume!==0) {
    const effects=score.filter(isEffect);
    for (const scene of scenes) for (const [n,fx] of (scene.fx || []).entries()) {
      const start=scene.start+fx.start;
      if (!fx.sample && !fx.asset && !fx.library) { effects.push({...fx,start}); continue; }
      const source=fx.library?{library:fx.library}:fx.sample?{builtin:bundledEffect(fx.sample)}:{asset:fx.asset};
      tracks.push({kind:"effects",shot:scene.index,event:n,start,...source,offset:fx.offset,duration:fx.duration,
        volume:fx.gain*(plan.fxVolume ?? 1),loop:false,fadeIn:fx.fadeIn||0,fadeOut:fx.fadeOut||0,
        ducking:localWindows(dialogue,start,fx.duration)});
    }
    if (effects.length) {
      const start=Math.min(...effects.map(c=>c.start));
      const end=Math.min(duration,Math.max(...effects.map(c=>c.start+c.duration)));
      const work=effects.reduce((n,c)=>n+c.duration,0);
      const origin=Math.max(0,Math.min(start,end-work/4));
      const length=Math.min(duration-origin,Math.max(end-origin,work/4));
      // Short Foley events should not allocate an extra two minutes of PCM.
      if (end>origin) tracks.push({kind:"effects",start:origin,duration:length,loop:false,volume:plan.fxVolume ?? 1,
        cues:effects.map(c=>({...c,start:c.start-origin})),ducking:localWindows(dialogue,origin,length)});
    }
  }
  return tracks;
}

export function publicTrack(spec) {
  const {kind,shot,event,start,duration,volume,loop,tempo=1,offset=0,fadeIn=0,fadeOut=0,ducking=[]}=spec;
  return {kind,...(spec.region?{region:spec.region}:{}),...(shot?{shot}:{}),...(event!=null?{event}:{}),start,duration,volume,loop,tempo,offset,fadeIn,fadeOut,ducking};
}

// Offline and Web Audio both use the same gain definition. Keep the embedded
// implementation independent of compiled identifier names and of server code.
export const offlineGain=`function gainAt(track,local) {
  let gain=track.volume;
  if(track.fadeIn)gain*=Math.min(1,local/track.fadeIn);
  if(track.fadeOut)gain*=Math.min(1,(track.duration-local)/track.fadeOut);
  const {attack,hold,release,depth}=track.kind==='music'||track.kind==='score'?${JSON.stringify(musicDuck)}:${JSON.stringify(effectDuck)};
  for(const [from,to] of track.ducking||[]){
    const phase=Math.max(0,Math.min(1,(local-from+attack)/attack,(to+hold+release-local)/release));
    gain*=1-depth*(1-Math.cos(Math.PI*phase))/2;
  }
  return Math.max(0,Math.min(1,gain));
}`;
// Duration decisions are made from measured samples, not estimated character
// counts. No second synthesis is needed when the user accepts a timing change.
export function speechFit(shot,seconds,total,flexible=false) {
  const needed=seconds-shot.duration;
  const extension=Math.max(0,Math.ceil(needed));
  const tempo=Math.ceil(seconds/shot.duration*1000)/1000;
  if (needed<=0) return {tempo:1,extend:0};
  if (flexible && total+extension<=MAX_FILM_SECONDS) return {tempo:1,extend:extension};
  if (tempo<=1.08) return {tempo,extend:0};
  return {conflict:true,tempo:tempo<=1.25?tempo:null,extend:total+extension<=MAX_FILM_SECONDS?extension:null};
}

// Keep editable cells separate. For playback a cut through the same recording
// must not restart its decoder, introduce an encoder delay or lose a syllable.
export function playbackTracks(tracks) {
  const out=[];
  for (const track of tracks) {
    const prev=out.at(-1);
    if (track.kind==='voice' && prev?.kind==='voice' && (track.src || track.asset) &&
        !prev.fadeOut && !track.fadeIn && prev.src===track.src && prev.asset===track.asset && prev.tempo===track.tempo && prev.volume===track.volume &&
        Math.abs(track.start-prev.start-prev.duration)<.00001 &&
        Math.abs((track.offset||0)-(prev.offset||0)-prev.duration*(prev.tempo||1))<.00001) {
      out[out.length-1]={...prev,duration:prev.duration+track.duration,...(track.fadeOut?{fadeOut:track.fadeOut}:{})};
    } else out.push(track);
  }
  return out;
}
export function sourceKey(spec) {
  if (spec.cues) return null;
  return spec.builtin ? `builtin:${spec.builtin.src}` : spec.library ? `library:${spec.library}` : `asset:${spec.asset}`;
}

// A fit decision is not a duration proof. Both callers recompute the window;
// the writer uses decoded seconds and the immutable, pre-edit scene clock.
export function recordingWindow(seconds,slot,choice) {
  if (![seconds,slot].every(v=>Number.isFinite(v) && v>0)) return null;
  if (seconds<=slot) return {tempo:1,offset:0,duration:seconds,extend:0};
  if (choice?.mode==='tempo') {
    const tempo=Math.ceil(1000*seconds/slot)/1000;
    return tempo<=1.25 ? {tempo,offset:0,duration:seconds/tempo,extend:0}:null;
  }
  if (choice?.mode==='extend') return {tempo:1,offset:0,duration:seconds,extend:Math.ceil(seconds-slot)};
  if (choice?.mode==='trim' && Number.isFinite(choice.offset) && choice.offset>=0 && choice.offset+slot<=seconds+.000001) {
    return {tempo:1,offset:choice.offset,duration:slot,extend:0};
  }
  return null;
}
// Before any artwork has been committed a fixed-length script can borrow
// confirmed silence. Never borrow speculative time from unrecorded dialogue,
// never move a lock, or retime a finished shot in a voice-only operation.
export function borrowSilence(plan,scene,seconds) {
  const index=plan.scenes.indexOf(scene);
  if (index<0 || plan.locks?.length || plan.speechAsset || scene.locked || scene.captionsLocked ||
      !Number.isFinite(seconds) || seconds<=scene.duration || scene.voiceOffset) return null;
  const candidates=[];
  for (const direction of [-1,1]) {
    for (let i=index+direction;i>=0 && i<plan.scenes.length;i+=direction) {
      const s=plan.scenes[i];
      if (s.locked || s.captionsLocked) break;
      if (s.narration?.trim() && !s.voiceId || s.voiceId && !(s.voiceDuration>0)) continue;
      const keep=Math.max(.5,s.duration*.75,(s.voiceOffset || 0)+(s.voiceDuration || 0)+.18,
        ...(s.subtitles || []).map(c=>c.end),...(s.fx || []).map(c=>c.start+c.duration),...(s.layers || []).map(l=>l.end));
      const available=Math.floor((s.duration-keep)*1000);
      if (available>0) candidates.push({i,available});
    }
  }
  candidates.sort((a,b)=>Math.abs(index-a.i)-Math.abs(index-b.i));
  const capacity=candidates.reduce((n,c)=>n+c.available,0);
  const wanted=Math.ceil((seconds-scene.duration)*1000-1e-7);
  const needed=Math.min(wanted,capacity);
  if (!needed || seconds>(scene.duration+needed/1000)*1.08) return null;
  const durations=plan.scenes.map(s=>s.duration);
  let remaining=needed;
  for (const {i,available} of candidates) {
    if (!remaining) break;
    const take=Math.min(remaining,available);
    durations[i]-=take/1000;remaining-=take;
  }
  durations[index]+=needed/1000;
  return {durations:durations.map(n=>Number(n.toFixed(6))),borrowed:needed/1000};
}
