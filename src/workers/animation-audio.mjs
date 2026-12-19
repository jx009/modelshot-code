import {duckProfile} from "../lib/video/ducking.mjs";

// Build filter chains exclusively from bounded numbers. Source scripts, labels,
// text, URLs and provider responses never enter the FFmpeg filter grammar.
const finite=(v,lo,hi)=>Number.isFinite(v) && v>=lo && v<=hi;
const fmt=n=>Number(n.toFixed(6));
export function audioFilter(track,index,total,firstInput=1) {
  const {start,length,volume,loop,tempo=1,offset=0,fadeIn=0,fadeOut=0,ducking=[]}=track;
  if (!finite(start,0,total) || !finite(length,.0001,total-start+.001) || !finite(volume,0,1) ||
      !finite(tempo,1,1.25) || !finite(offset,0,1800) || !finite(fadeIn,0,length) || !finite(fadeOut,0,length) ||
      fadeIn+fadeOut>length+.001 || typeof loop!=="boolean" || !Array.isArray(ducking) || ducking.length>64) throw new Error("Invalid track");
  const filters=[];
  if (track.region) {
    const {from,to}=track.region;
    if (!loop || track.kind!=="music" || tempo!==1 || !finite(from,0,1800) || !finite(to,0,1800) ||
        !finite(to-from,.499999,30.000001) || offset<from || offset>=to) throw new Error("Invalid loop region");
    const rate=48000,samples=Math.round((to-from)*rate),phase=Math.round((offset-from)*rate);
    // Repeat only this bounded source window. Trim the repeated PCM once,
    // then apply the film-wide ducking and fades rather than per repetition.
    filters.push(`aresample=${rate}`,`atrim=start_sample=${Math.round(from*rate)}:end_sample=${Math.round(from*rate)+samples}`,
      "asetpts=PTS-STARTPTS",`aloop=loop=-1:size=${samples}:start=0`,`atrim=start_sample=${phase}:end_sample=${phase+Math.round(length*rate)}`,"asetpts=PTS-STARTPTS");
  } else filters.push(`atrim=start=${fmt(offset)}:duration=${fmt(length*tempo)}`,"asetpts=PTS-STARTPTS");
  if (tempo!==1) filters.push(`atempo=${fmt(tempo)}`,`atrim=duration=${fmt(length)}`);
  if (fadeIn) filters.push(`afade=t=in:st=0:d=${fmt(fadeIn)}`);
  if (fadeOut) filters.push(`afade=t=out:st=${fmt(length-fadeOut)}:d=${fmt(fadeOut)}`);
  let gain=String(fmt(volume)),previous=0;
  const {attack,hold,release,depth}=duckProfile(track.kind);
  for (const span of ducking) {
    if (!Array.isArray(span) || span.length!==2 || !finite(span[0],previous,length) || !finite(span[1],span[0],length+.001)) throw new Error("Invalid ducking");
    const [a,b]=span.map(fmt);
    const phase=`clip(min((t-${a}+${attack})/${attack},(${fmt(b+hold+release)}-t)/${release}),0,1)`;
    gain+=`*(1-${depth}*(1-cos(PI*${phase}))/2)`;
    previous=span[1];
  }
  filters.push(`volume='${gain}':eval=frame`,`adelay=${Math.round(start*1000)}:all=1`);
  return `[${index+firstInput}:a]${filters.join(",")}[a${index}]`;
}

export function verifyOutput(info,{width,height,duration,tracks},fps) {
  const video=info.streams?.find(s=>s.codec_type==="video");
  const audio=info.streams?.find(s=>s.codec_type==="audio");
  if (!video || video.width!==width || video.height!==height || !finite(Number(video.duration),duration-.09,duration+.09)) throw new Error("Incomplete frames");
  if (!!tracks.length!==!!audio) throw new Error("Track mismatch");
  if (fps) {
    const [num,den]=String(video.avg_frame_rate).split('/').map(Number);
    if (info.streams.length!==1+Number(!!audio) || video.codec_name!=="h264" || !Number.isFinite(num/den) ||
        Math.abs(num/den-fps)>.001 || Number(video.nb_frames)!==Math.round(duration*fps)) throw new Error("Invalid output streams");
    if (audio && (audio.codec_name!=="aac" || !finite(Number(audio.duration),duration-.1,duration+.12))) throw new Error("Incomplete audio bus");
  }
  for (const track of tracks) {
    if (!["voice","speech"].includes(track.kind)) continue;
    if (!finite(Number(audio.duration),track.start+track.length-.1,duration+.12)) throw new Error("Incomplete narration");
  }
}

const speech=track=>track.kind==='voice' || track.kind==='speech';
export function mixGraph(tracks,total,stereo=false,firstInput=1) {
  if (!tracks.length) return {filter:'',check:false};
  const lines=[],dry=[];
  for (const [i,track] of tracks.entries()) {
    let chain=audioFilter(track,i,total,firstInput);
    // A mono voice is usually input 1. Explicitly negotiate stereo before
    // amix so that it cannot collapse a later stereo orchestral stem.
    if (stereo) chain=chain.replace(/\[a\d+\]$/,`,aformat=channel_layouts=stereo[a${i}]`);
    if (!speech(track)) {lines.push(chain);continue;}
    // Branch *after* trim, tempo, gain and timeline delay. Neither the reference
    // nor any other extra stream is ever muxed into the public MP4.
    lines.push(chain.replace(/\[a\d+\]$/,`,asplit=2[a${i}][dry${i}]`));
    dry.push(`[dry${i}]`);
  }
  const mix=tracks.map((_,i)=>`[a${i}]`).join('');
  lines.push(`${mix}amix=inputs=${tracks.length}:normalize=0,alimiter=limit=0.95:latency=1,apad=whole_dur=${total}[mix]`);
  if (dry.length) lines.push(`${dry.join('')}amix=inputs=${dry.length}:normalize=0,apad=whole_dur=${total}[reference]`);
  return {filter:lines.join(';'),check:dry.length>0};
}

// Compare actual decoded AAC with the edit's dry narration. Merely seeing an
// audio stream cannot distinguish dialogue from a music-only render. This is
// signal verification, not an intelligibility or factual accuracy judgement.
export function verifyNarration(reference,decoded,tracks,rate=8000) {
  const reject=(reason,at=0,shot)=>{throw Object.assign(new Error('Narration did not survive mix'),{
    code:'ANIMATION_MIX_MISMATCH',reason,shot,at:Math.round(at*1000/rate)
  });};
  const windows=[];
  for (const track of tracks.filter(speech).sort((a,b)=>a.start-b.start)) {
    const start=Math.round(track.start*rate),end=Math.round((track.start+track.length)*rate);
    if (start<0 || end>decoded.length+rate*.08 || end>reference.length+rate*.08) reject('truncated',start,track.shot);
    windows.push([start,Math.min(end,reference.length,decoded.length),track.shot]);
  }
  const block=Math.round(rate*.16),drift=Math.ceil(rate*.001);
  let checked=0;
  for (const [start,end,shot] of windows) {
    let audible=0,matched=0,first=false,last=false,missed=0;
    // A quiet lead-in, breath or tail can exceed the fixed noise floor
    // while being masked by the score. Measure each take independently.
    const spans=[];
    let peakRms=0;
    for (let from=start;from<end;from+=block) {
      const to=Math.min(end,from+block);
      if (to-from<rate*.015) continue;
      let power=0;
      for (let i=from;i<to;i++) power+=reference[i]*reference[i];
      const rms=Math.sqrt(power/(to-from));
      peakRms=Math.max(peakRms,rms);
      spans.push({from,to,power,rms});
    }
    // Clamp the relative floor so a louder syllable cannot mask the rest
    // of a line. Still verify quiet takes and both ends of audible speech.
    const floor=Math.max(16,Math.min(128,peakRms*.03));
    for (const {from,to,power,rms} of spans) {
      if (rms<floor) continue;
      let best=0;
      // Encoder delay is removed by the MP4 decoder. Allow one millisecond
      // for sample-rate conversion without searching elsewhere in the film.
      for (let shift=-drift;shift<=drift;shift++) {
        let cross=0,finalPower=0;
        for (let i=Math.max(from,-shift);i<Math.min(to,decoded.length-shift);i++) {
          const y=decoded[i+shift];
          cross+=reference[i]*y;finalPower+=y*y;
        }
        if (finalPower>0 && cross>power*.08) best=Math.max(best,cross/Math.sqrt(power*finalPower));
      }
      const ok=best>.09;
      if (!audible) first=ok;
      last=ok;audible++;
      if (ok) {matched++;missed=0;}
      else if (++missed>=2) reject('gap',from,shot);
    }
    // A cut in an existing pause can be shorter than a phoneme. Never waive
    // an entirely empty soundtrack, even if every clip is a short slice.
    if (!audible && end-start<rate*.25) continue;
    if (!audible) reject('silent-source',start,shot);
    if (!first || !last) reject('edge',first?end:start,shot);
    if (matched/audible<.8) reject('coverage',start,shot);
    checked++;
  }
  if (windows.length && !checked) reject('silent-source');
  return checked;
}
