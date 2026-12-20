import { musicPosition } from "./music-region.js";
import { mixGain, playbackTracks } from "./audio-plan.js";
import { audioLane } from "./track-volume.js";
import { renderScore } from "./animation-score.js";

// Having the bytes (usually a data URL) doesn't mean the element has decoded
// them. Seek once, after metadata, and wait for playable data at *that* point.
// The recorder uses this step alone: preroll would pollute played ranges.
function cueTrack(node,time,speed,signal) {
  const {audio,start,tempo=1}=node;
  node.cued=undefined;
  return new Promise((resolve,reject)=>{
    let positioned=false;
    function check() {
      if (audio.error) return reject(audio.error);
      if (audio.readyState<1) return;
      if (!positioned) {
        positioned=true;
        const target=musicPosition(node,Math.max(0,time-start)*tempo,audio.duration);
        if (!node.loop && target>=audio.duration) return resolve();
        try {
          if (audio.playbackRate!==speed*tempo) audio.playbackRate=speed*tempo;
          if (Math.abs(audio.currentTime-target)>.001) audio.currentTime=target;
        } catch (error) { reject(error);return; }
      }
      if (!audio.seeking && audio.readyState>=3) {
        node.cued=audio.currentTime;
        resolve();
      }
    }
    for (const name of ["loadedmetadata","seeked","canplay","error"]) audio.addEventListener(name,check,{signal});
    audio.preload="auto";
    check();
  });
}

// resume() can resolve before the first block reaches the device. Wait on
// the output clock once, without consuming any of the opening voice clip.
async function waitForOutput(context, signal) {
  if (!context.getOutputTimestamp) return;
  const fallback = (context.baseLatency || 0) + (context.outputLatency || 0) + .1;
  while (!signal.aborted && !context.getOutputTimestamp().contextTime && context.currentTime < fallback) {
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
}

function setMixGain(node, time, speed, now) {
  const param = node.gain.gain;
  param.cancelScheduledValues(now);
  param.setValueAtTime(mixGain(node, time), now);
  const lookAhead = Math.min(.025 * speed, node.start + node.duration - time);
  param.linearRampToValueAtTime(mixGain(node, time + lookAhead - .00001), now + lookAhead / speed);
}

// Cold media elements can start hundreds of milliseconds apart. Warm only
// the opening mix, including clips with a short intentional lead-in. A lone
// clip at the playhead can start directly. The recording bus skips this.
async function startPreview(clips, time, speed, context, signal) {
  const due = clips.filter(node => node.start <= time);
  const cold = clips.filter(node => !node.warm && (due.length > 1 || node.start > time));
  if (cold.length) {
    await Promise.all(cold.map(async node => {
      const param = node.gain.gain;
      param.cancelScheduledValues(context.currentTime);
      param.setValueAtTime(0, context.currentTime);
      await node.audio.play();
      signal.throwIfAborted();
      node.audio.pause();
      node.warm = true;
      await cueTrack(node, time, speed, signal);
    }));
  }
  signal.throwIfAborted();
  const now = context.currentTime;
  await Promise.all(due.map(node => {
    node.cued = undefined;
    setMixGain(node, time, speed, now);
    return node.audio.play();
  }));
  for (const node of due) node.warm = true;
}

// A private Web Audio bus records only project audio, never tab or microphone audio.
export function soundtrack(tracks, onFailure) {
  const context = new AudioContext(), output = context.createMediaStreamDestination();
  // Muting the monitor must never strip the recorded soundtrack.
  const monitor = context.createGain();
  monitor.connect(context.destination);
  const nodes = playbackTracks(tracks).map(track => {
    const local = track.cues ? URL.createObjectURL(new Blob([renderScore(track.cues, track.duration)], { type: "audio/wav" })) : null;
    const audio = new Audio(local || track.src);
    audio.loop = track.loop && !track.region;
    const source = context.createMediaElementSource(audio), gain = context.createGain();
    gain.gain.value = track.volume;
    const listening=context.createGain();
    source.connect(gain); gain.connect(output); gain.connect(listening); listening.connect(monitor);
    return { ...track, lane:audioLane(track), audio, local, gain, listening, listenLevel:1 };
  });
  return {
    stream: output.stream,
    recorded() {
      if (context.state!=="running" || !output.stream.getAudioTracks().some(t=>t.readyState==="live" && !t.muted)) return false;
      return nodes.every(track=>!track.volume || playedWindow(track,track.audio.played));
    },
    unlock() { return context.resume(); },
    async prepare(time,speed,{signal,end=Infinity,recording=false}) {
      signal.throwIfAborted();
      const events=new AbortController();
      const preparation=AbortSignal.any([signal,events.signal]);
      let timer;
      try {
        // Resume within the click. Don't advance the film while the audio
        // device is waking up, but don't wait on dialogue many shots away.
        const resumed=context.resume().then(()=>waitForOutput(context,preparation));
        const limit=Math.min(end,time+.35*speed);
        const opening=nodes.filter(n=>n.volume && (recording || n.listenLevel) &&
          n.start<limit && n.start+n.duration>time);
        const interrupted=new Promise((_,reject)=>{
          signal.addEventListener("abort",()=>reject(signal.reason),{signal:events.signal});
          timer=setTimeout(()=>reject(new Error("AUDIO_START_TIMEOUT")),8000);
        });
        await Promise.race([interrupted,Promise.all([resumed,...opening.map(n=>cueTrack(n,time,speed,preparation))])]);
        signal.throwIfAborted();
        // canplay only promises buffered data. Start the clips due on this
        // frame at their exact cue and wait for play() before releasing the
        // iframe clock. Recording must instead wait for the recorder's clock.
        if (!recording) {
          const clips=opening.filter(n=>n.cued!=null);
          const stop=()=>{for (const node of clips) node.audio.pause();};
          signal.addEventListener("abort",stop,{signal:events.signal});
          try {
            await Promise.race([interrupted,startPreview(clips,time,speed,context,preparation)]);
          } catch (error) {
            if (!signal.aborted) stop();
            throw error;
          }
        }
      } finally {
        clearTimeout(timer);
        events.abort();
      }
    },
    mute(value) { monitor.gain.value = value ? 0 : 1; },
    listen(mutes=[],solo=null,ratios={}) {
      for (const node of nodes) {
        const {lane,listening}=node;
        const audible=solo ? lane===solo : !mutes.includes(lane);
        const level=audible ? ratios[lane] ?? 1 : 0;
        if (level===node.listenLevel) continue;
        node.listenLevel=level;
        // Smooth live fader moves without changing the capture branch or
        // re-seeking decoders. At startup use the requested mix immediately.
        const param=listening.gain;
        if (context.state==="running") {
          param.cancelScheduledValues(context.currentTime);
          param.setTargetAtTime(level,context.currentTime,.006);
        } else {
          param.value=level;
        }
      }
    },
    sync(time, playing, speed = 1) {
      for (const node of nodes) {
        const { audio,start,duration,loop }=node;
        if (!playing || !node.volume || time < start || time >= start + duration) {
          node.starting=null;
          if (!audio.paused) audio.pause();
          continue;
        }
        const tempo=node.tempo || 1;
        if (audio.playbackRate !== speed*tempo) audio.playbackRate = speed*tempo;
        const position=musicPosition(node,(time-start)*tempo,audio.duration);
        setMixGain(node,time,speed,context.currentTime);
        if (!loop && position >= audio.duration) { node.starting=null;audio.pause();continue; }
        // A seek drops decoded frames. Never restart one in progress or
        // chase the picture while a variable-speed decoder is buffering.
        if (node.starting || audio.seeking || (!audio.paused && audio.readyState<3)) continue;
        // Assigning currentTime even at zero can invalidate the buffer we just
        // prepared. Allow one paint of clock jitter on the first report.
        const tolerance=audio.paused ? (node.cued===audio.currentTime ? .025*speed*tempo : .001) : .2;
        if ((node.region && audio.currentTime>=node.region.to) || Math.abs(position - audio.currentTime)>tolerance) audio.currentTime=position;
        if (audio.paused) {
          node.cued=undefined;
          const starting=node.starting=audio.play();
          starting.catch(error=>{
            if (node.starting===starting && error.name!=="AbortError" && context.state!=="closed") onFailure?.();
          }).finally(()=>{if (node.starting===starting) node.starting=null;});
        }
      }
    },
    close() {
      for (const node of nodes) {
        const {audio,local}=node;
        node.starting=null;
        audio.pause(); audio.removeAttribute("src"); audio.load();
        if (local) URL.revokeObjectURL(local);
      }
      for (const track of output.stream.getTracks()) track.stop();
      void context.close();
    },
  };
}

// A local capture cannot prove the encoded contents the way the server can.
// Reject known gaps before offering the file, including a silent/missing take.
export function playedWindow(track,ranges) {
  if (!ranges?.length) return false;
  if (track.kind!=="voice" && track.kind!=="speech") return true;
  const from=track.offset || 0,length=track.duration*(track.tempo || 1),end=from+length;
  let covered=0;
  for (let i=0;i<ranges.length;i++) covered+=Math.max(0,Math.min(ranges.end(i),end)-Math.max(ranges.start(i),from));
  return covered>0 && length-covered<=Math.min(.12,length*.12);
}
