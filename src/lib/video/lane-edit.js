import {bundledEffect} from "./audio-library.js";
import {trimMusic} from "./music-region.js";
import {shotCaptions,validCaptions} from './animation-director.js';
import {defaultBed,mixProblem} from './audio-plan.js';
import {speechSlices} from './clip-sources.js';

const ms=n=>Math.round(n*1000)/1000;
const invalid='ANIMATION_EDIT_CONFLICT';
// An accent is measured in source time, so shortening its head moves the
// visible marker without changing the stored source point. If trimmed away,
// fall back to snapping the clip edge instead of aiming at invisible sound.
export function effectAnchor(cue) {
  if (!cue) return 0;
  const point=cue.sync ?? (cue.sample?bundledEffect(cue.sample)?.sync:0);
  const delta=point-(cue.offset || 0);
  return delta>=0 && delta<cue.duration?ms(delta):0;
}
export function snapAudio(value,scenes,playhead,tolerance,actions=[]) {
  const points=[...actions,0,playhead];
  for (const s of scenes) {
    points.push(s.start,s.start+s.duration);
    for (const c of s.subtitles || []) points.push(s.start+c.start,s.start+c.end);
    for (const t of speechSlices(s)) points.push(s.start+(s.voiceOffset || 0)+t.start,s.start+(s.voiceOffset || 0)+t.start+t.duration);
  }
  const nearest=points.filter(Number.isFinite).sort((a,b)=>Math.abs(value-a)-Math.abs(value-b))[0];
  return ms(Math.abs(nearest-value)<=tolerance ? nearest : value);
}

// All edits are evaluated against the canonical plan twice (preview and apply).
// Source selectors, waveform data and clip ownership never come from the client.
export function shiftLane(plan,scenes,duration,width,edit) {
  const {lane,edge,delta,shotId,slot}=edit;
  const locked=plan.locks || [];
  if (edge==='lock') return {plan:{...plan,locks:locked.includes(lane)?locked.filter(k=>k!==lane):[...locked,lane]}};
  if (locked.includes(lane) || !Number.isFinite(delta) || !delta) return {error:invalid};
  const index=scenes.findIndex(s=>s.shotId===shotId);
  const shot=scenes[index];
  const next={...plan,scenes:plan.scenes.slice()};
  const left=edge==='end'?0:delta, right=edge==='start'?0:delta;
  if (lane==='voice' && plan.speechAsset) {
    if (shotId || slot!=null || !plan.speechDuration) return {error:'ANIMATION_WHOLE_TRACK'};
    if (edge!=='move' && !edit.confirmSpeech) return {error:'ANIMATION_CUT_SPEECH'};
    if (edge==='start' && delta<0 || edge==='end' && delta>0) return {error:invalid};
    next.speechStart=ms((plan.speechStart || 0)+left);
    next.speechDuration=ms(plan.speechDuration+right-left);
    next.speechSourceOffset=ms((plan.speechSourceOffset || 0)+(edge==='start'?delta*(plan.speechTempo || 1):0));
    if (next.speechDuration<.1 || next.speechSourceOffset<0) return {error:'ANIMATION_VOICE_LONG'};
  } else if (lane==='music') {
    if (!plan.musicAsset && !plan.music) return {error:invalid};
    const bed=plan.bed || defaultBed;
    next.bed={...bed,start:ms(bed.start+left),end:ms((bed.end??duration)+right),offset:edge==='start'?trimMusic(bed,delta):bed.offset};
    if (next.bed.start<0 || next.bed.offset<0 || next.bed.offset>1800 || next.bed.end-next.bed.start<.05) return {error:'ANIMATION_MUSIC_RANGE'};
  } else {
    if (!shot || shot.locked) return {error:invalid};
    const copy={...plan.scenes[index]};next.scenes[index]=copy;
    if (lane==='text') {
      if (shot.captionsLocked) return {error:invalid};
      const cues=shotCaptions(shot,width).slice(),cue=cues[slot];
      if (!cue) return {error:invalid};
      cues[slot]={...cue,start:ms(cue.start+left),end:ms(cue.end+right)};
      if (!validCaptions(cues,shot.duration)) return {error:'ANIMATION_CAPTION_RANGE'};
      copy.subtitles=cues;copy.autoCuts=false;
    } else if (lane==='effects') {
      const fx=shot.fx?.[slot];
      if (!fx || !(fx.asset || fx.sample || fx.library)) return {error:invalid};
      const edited={...fx,start:ms(fx.start+left),duration:ms(fx.duration+right-left),offset:ms(fx.offset+(edge==='start'?delta:0))};
      if (edited.start<0 || edited.offset<0 || edited.duration<.025 || edited.fadeIn+edited.fadeOut>edited.duration+.001 ||
          (edge==='end' && delta>0) || edited.offset>1800) return {error:'ANIMATION_EFFECT_RANGE'};
      copy.fx=shot.fx.map((entry,i)=>i===slot?edited:entry);
    } else if (lane==='voice') {
      if (plan.speechAsset || !shot.voiceId) return {error:'ANIMATION_WHOLE_TRACK'};
      const takes=speechSlices(shot).map(t=>({...t,start:t.start+(shot.voiceOffset||0)}));
      const take=takes[slot];
      if (!take) return {error:invalid};
      const item={...take,start:ms(take.start+left),duration:ms(take.duration+right-left),offset:ms(take.offset+(edge==='start'?delta*take.tempo:0))};
      if (edge!=='move' && !edit.confirmSpeech) return {error:'ANIMATION_CUT_SPEECH'};
      if (item.start<0 || item.offset<0 || item.duration<.1 || item.start+item.duration>shot.duration+.001 ||
          (edge==='end' && delta>0) || (edge==='start' && delta<0) || takes[slot+1]?.start<item.start+item.duration-.001 ||
          (slot && takes[slot-1].start+takes[slot-1].duration>item.start+.001)) return {error:'ANIMATION_VOICE_LONG'};
      if (locked.includes('text') && !Array.isArray(copy.subtitles)) {
        copy.subtitles=shotCaptions(shot,width);copy.autoCuts=false;
      }
      if (edge!=="move") delete copy.voiceTiming;
      takes[slot]=item;
      if (takes.length===1 && !shot.takes) {
        copy.voiceOffset=item.start;copy.voiceDuration=item.duration;copy.voiceSourceOffset=item.offset;
      } else {
        copy.takes=takes;copy.voiceOffset=0;copy.voiceDuration=ms(Math.max(...takes.map(t=>t.start+t.duration)));
      }
    } else return {error:invalid};
  }
  const issue=mixProblem(next,duration);
  return issue?{error:issue}:{plan:next};
}
