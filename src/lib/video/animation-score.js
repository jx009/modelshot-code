import {sampledSound,writeEnsemble} from "./score-sampler.js";
import {TIMELINE_SLOTS,MAX_FILM_SECONDS,SCORE_RATE,scoreRate} from "./film-capacity.mjs";
// The model composes a score, not executable code or URLs. Persist only the
// cues. Both the browser and the offline renderer use the same PCM master.
export const instruments = ["keys", "bell", "pad", "bass", "kick", "tick", "air", "sweep"];
export const MAX_SCORE_CUES=TIMELINE_SLOTS*64;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const bounded = (value, fallback, lo, hi) => Number.isFinite(value) ? clamp(value, lo, hi) : fallback;
const channelsFor = (duration,ensemble) => ensemble && 44+4*Math.round(duration*scoreRate(duration))<=64*1024*1024 ? 2 : 1;
export const scoreBytes = (duration,ensemble=false) => 44 + 2 * channelsFor(duration,ensemble) * Math.round(duration * scoreRate(duration));
const knownSound=name=>instruments.includes(name) || sampledSound(name);

export function cleanScore(cues, duration) {
  if (!Array.isArray(cues) || cues.length > 64) throw new Error("Use an array of at most 64 sound cues");
  let work = 0;
  return cues.map(cue => {
    if (!knownSound(cue?.sound) || !Number.isFinite(cue.start) || cue.start < 0 || cue.start >= duration || !(Number.isFinite(cue.duration) && cue.duration > 0)) {
      throw new Error(`Use a known sound, positive duration and start within ${duration}s`);
    }
    const length = Math.min(duration - cue.start, clamp(cue.duration, 0.025, 12));
    work += length;
    if (work > 4 * duration + 0.001) throw new Error("Reduce sound layers to at most 4x scene duration in total");
    const note = bounded(cue.note, 60, 28, 96);
    return { sound: cue.sound, start: cue.start, duration: length, note,
      endNote: bounded(cue.endNote, note, 28, 96), gain: bounded(cue.gain, 0.5, 0.01, 1) };
  });
}

// Pitched voices use MIDI pitch, percussion/noise have their own envelopes.
// A fixed seed makes a re-export repeatable, including the noise transients.
function voice(samples, cue, seed, rate) {
  const { sound, start, duration, gain, note, endNote } = cue;
  const first=Math.round(start*rate),skip=Math.round((cue.skip || 0)*rate);
  const length=Math.round((cue.original || duration)*rate);
  const stop=Math.min(length,skip+Math.round(duration*rate),skip+samples.length-first);
  seed=cue.seed || seed;
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const tau = 2 * Math.PI, step = hz(note) * tau / rate, slide = (hz(endNote) - hz(note)) * tau / rate;
  const attack = Math.min(length / 3, rate * (sound === "pad" ? .26 : .004));
  const release = Math.min(length / 2, rate * (sound === "pad" ? .45 : .03));
  let phase = 0, noise = 0;
  for (let i = 0; i < stop; i++) {
    const p = i / length, t = i / rate, fade = 1 - p;
    const env = Math.min(1, i / attack, (length - i - 1) / release);
    phase += step + slide * p;
    let wave;
    switch (sound) {
      case "keys":
        wave = (Math.sin(phase) + .3 * fade * Math.sin(phase * 2.002) + .14 * Math.sin(phase * 3)) * fade ** 3;
        break;
      case "bell":
        wave = (Math.sin(phase) + .32 * fade * Math.sin(phase * 2.71) + .14 * Math.sin(phase * 4.13)) * fade ** 2;
        break;
      case "pad":
        wave = .34 * (Math.sin(phase) + .6 * Math.sin(phase * 1.004) + .52 * Math.sin(phase * 1.5));
        break;
      case "bass":
        wave = (Math.sin(phase) + .4 * Math.sin(2 * phase)) * fade;
        break;
      case "kick":
        wave = Math.sin(tau * (52 * t + 3.8 * (1 - Math.exp(-40 * t)))) * fade ** 4;
        break;
      case "tick": case "air": case "sweep": {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = seed / 2147483648 - 1;
        noise += (white - noise) * (sound === "sweep" ? .015 + .28 * p : .085);
        wave = sound === "tick" ? (white - noise) * fade ** 6 : noise * 4 * p * fade;
        if (sound === "sweep") wave += Math.sin(phase) * .35 * p * fade * 4;
        break;
      }
    }
    if (i>=skip) samples[first+i-skip] += .33 * gain * env * wave;
  }
}

// Adjacent pieces of the same generated note share an oscillator. Rejoin
// only exact sample neighbours. Cuts, gain edits and reordered windows stay
// independent, and a long pad is decoded once even with many short shots.
export function scoreWindows(cues,rate=SCORE_RATE) {
  const rows=[],last=new Map();
  const sample=seconds=>Math.round(seconds*rate);
  for (const [i,cue] of cues.entries()) {
    if (!cue.seed || !cue.original) {
      rows.push({...cue,seed:cue.seed || i+1});
      continue;
    }
    const prior=last.get(cue.seed);
    if (prior && prior.original===cue.original && prior.sound===cue.sound && prior.gain===cue.gain &&
        prior.note===cue.note && prior.endNote===cue.endNote &&
        sample(prior.start)+sample(prior.duration)===sample(cue.start) &&
        sample(prior.skip || 0)+sample(prior.duration)===sample(cue.skip)) {
      prior.duration=(sample(prior.duration)+sample(cue.duration))/rate;
    } else {
      const row={...cue};
      rows.push(row);
      last.set(cue.seed,row);
    }
  }
  return rows;
}

// Cut away edit metadata and source selectors before public playback.
export function playbackScore(cues,duration) {
  return {duration,cues:cues.map(({sound,start,duration,note,endNote,gain,skip,original,seed})=>({
    sound,start,duration,note,endNote,gain,...(skip!=null?{skip}:{}),
    ...(original!=null?{original}:{}),...(seed!=null?{seed}:{})
  }))};
}

export function renderScore(cues, duration) {
  if (!cues?.length) return null;
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_FILM_SECONDS || cues.length > MAX_SCORE_CUES) throw new Error("Invalid score duration or size");
  for (const cue of cues) {
    if (!knownSound(cue?.sound) || (sampledSound(cue.sound) && !(Number.isFinite(cue.note) && cue.note>=28 && cue.note<=96)) || ![cue.start, cue.duration, cue.gain, cue.skip ?? 0, cue.original ?? cue.duration].every(Number.isFinite) ||
        cue.start<0 || cue.start+cue.duration>duration+.002 || cue.duration<=0 || (cue.skip ?? 0)<0 ||
        (cue.original ?? cue.duration)<=0 || (cue.original ?? cue.duration)>MAX_FILM_SECONDS+.002) {
      throw new Error("Invalid score event");
    }
  }
  const rate=scoreRate(duration);
  const frames=Math.round(duration*rate);
  const windows=scoreWindows(cues,rate);
  const ensemble=windows.some(c=>sampledSound(c.sound));
  const channels=channelsFor(duration,ensemble);
  const samples=windows.some(c=>!sampledSound(c.sound)) ? new Float32Array(frames) : null;
  let work = 0,decode=0;
  for (const [i, cue] of windows.entries()) {
    decode+=cue.duration+(cue.skip || 0);
    if (!Number.isFinite(decode) || decode>Math.max(960,8*duration)) throw new Error("Invalid score windows");
    work += cue.duration;
    if (!Number.isFinite(work) || work > 4 * duration + .02) throw new Error("Invalid sound layers");
    if (!sampledSound(cue.sound)) voice(samples, cue, i + 1, rate);
  }
  const bytes = new Uint8Array(scoreBytes(duration,ensemble)), view = new DataView(bytes.buffer);
  const tag = (at, text) => { for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i); };
  const u32 = (at, n) => view.setUint32(at, n, true), u16 = (at, n) => view.setUint16(at, n, true);
  tag(0, "RIFF"); u32(4, bytes.length - 8); tag(8, "WAVEfmt "); u32(16, 16);
  u16(20, 1); u16(22, channels); u32(24, rate); u32(28, rate * channels * 2); u16(32, channels * 2); u16(34, 16);
  tag(36, "data"); u32(40, bytes.length - 44);
  if (ensemble) {
    writeEnsemble(view,frames,channels,windows,samples,rate);
    return bytes;
  }
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    view.setInt16(44 + i * 2, Math.round(32767 * x / (1 + Math.abs(x))), true);
  }
  return bytes;
}

// Estimate local PCM memory only. No generated WAV is billed against the
// project's uploaded media and voice budget.
export function plannedScoreBytes(sound,duration) {
  if (!sound) return scoreBytes(duration); // legacy single, pre-ducked master
  return scoreBytes(duration,true)*Number(sound.music==='original')+scoreBytes(duration)*Number(!!sound.effects);
}
