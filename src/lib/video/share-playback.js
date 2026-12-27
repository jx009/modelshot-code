import { mixGain } from "./audio-plan.js";
import { musicPosition } from "./music-region.js";
import { scoreRate } from "./film-capacity.mjs";
import { fitVoiceBuffer } from "./voice-tempo.js";

// Use the same sampler as export. Keep its original PCM, converting just the
// next few seconds to floats rather than resampling a whole film on a phone.
const PIECE = 8;
async function synthesize({ cues, duration }, signal) {
  let worker;
  try {
    worker = new Worker(new URL("../../workers/animation-score.worker.js", import.meta.url), { type: "module" });
    return await new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = reject;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      worker.postMessage({ cues, duration });
    });
  } catch {
    if (signal.aborted) return null;
    const { renderScore } = await import("./animation-score.js");
    return signal.aborted ? null : renderScore(cues, duration);
  } finally { worker?.terminate(); }
}

function scoreBuffer(context, pcm, offset) {
  const channels = pcm[22];
  const rate = new DataView(pcm.buffer, pcm.byteOffset, 44).getUint32(24, true);
  const first = offset * rate;
  const frames = Math.min(PIECE * rate, (pcm.byteLength - 44) / (2 * channels) - first);
  const buffer = context.createBuffer(channels, frames, rate);
  const samples = new DataView(pcm.buffer, pcm.byteOffset + 44);
  for (let channel = 0; channel < channels; channel++) {
    const values = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) values[i] = samples.getInt16(((first + i) * channels + channel) * 2, true) / 32768;
  }
  return buffer;
}

function schedule(context, clip, buffer, origin, time, limit, output) {
  const { track, start } = clip;
  const end = Math.min(clip.end, limit);
  const at = Math.max(time, start), when = origin + at;
  // Fitted speech already has its source trim and tempo baked in. Changing
  // AudioBufferSourceNode.playbackRate here would also change the pitch.
  const rate = clip.voiceSource ? 1 : track.tempo || 1;
  const offset = track.cues || track.readPiece || clip.voiceSource ? at - start : musicPosition(track, (at - start) * rate, buffer.duration);
  if (!track.loop && offset >= buffer.duration) return null;
  const node = context.createBufferSource(), gain = context.createGain();
  node.buffer = buffer;
  node.playbackRate.value = rate;
  node.loop = Boolean(track.loop);
  if (track.region) {
    node.loopStart = track.region.from;
    node.loopEnd = track.region.to;
  }
  // The gain envelope runs on the audio device too, independent of slow
  // paints. Use the original track clock through score and scene boundaries.
  if (track.fadeIn || track.fadeOut || track.ducking?.length) {
    const curve = new Float32Array(Math.max(2, Math.ceil((end - at) * 50) + 1));
    for (let i = 0; i < curve.length; i++) {
      // A cut is exclusive. Sample immediately before it, so a score
      // boundary does not introduce a 20 ms fade to zero.
      const sample = i === curve.length - 1 ? end - 1e-7 : at + (end - at) * i / (curve.length - 1);
      curve[i] = mixGain(track, sample);
    }
    gain.gain.setValueCurveAtTime(curve, when, end - at);
  } else gain.gain.value = track.volume;
  node.connect(gain);
  gain.connect(output ? output(context, track) : context.destination);
  node.start(when, offset);
  node.stop(origin + end);
  return () => { node.stop(); node.disconnect(); gain.disconnect(); };
}

// The public player has one clock. No media elements, microphone or recording
// stream. Muted / silent films only need the performance clock.
export function sharePlayback({ tracks, duration, draw, update, output, onEnd }) {
  const lifetime = new AbortController();
  const clips = [], buffers = new Map(), scheduled = new Map();
  for (const track of tracks) {
    if (!track.volume) continue;
    if (track.cues || track.readPiece) {
      const pcm = track.readPiece ? null : synthesize(track, lifetime.signal).catch(() => null);
      const rate = scoreRate(track.duration);
      for (let offset = 0; offset * rate < Math.round(track.duration * rate); offset += PIECE) {
        const start = track.start + offset;
        clips.push({ track, start, end: Math.min(start + PIECE, track.start + track.duration), key: { pcm, offset } });
      }
    } else if ((track.kind === "voice" || track.kind === "speech") && track.tempo > 1) {
      // Reuse the decoded input, but not its edits: two takes of the same
      // recording can have different offsets and speeds.
      const voiceSource = { track, key: track.input ?? track };
      for (let offset = 0; offset < track.duration; offset += PIECE) {
        const start = track.start + offset;
        // Keep a very short tail with the previous piece: MP3 padding can
        // put the declared end slightly past the last decoded sample.
        const last = track.duration - offset <= PIECE + .1;
        const end = last ? track.start + track.duration : start + PIECE;
        clips.push({ track, start, end, voiceSource, key: { offset } });
        if (last) break;
      }
    } else clips.push({ track, start: track.start, end: track.start + track.duration, key: track.input ?? track });
  }
  clips.sort((a,b) => a.start - b.start);
  let context, previousSession, frame, attempt = 0, origin = 0, time = 0, nextCheck = 0, readyUntil = duration;
  let muted = false, state = "paused", limit = duration;
  const audible = () => !muted && clips.length > 0;
  const now = () => audible() ? context.currentTime : performance.now() / 1000;
  const report = (status, error) => {
    state = status;
    update({ state, time, muted, error });
  };
  function stopSources() {
    cancelAnimationFrame(frame);
    for (const stop of scheduled.values()) stop?.();
    scheduled.clear();
  }
  function restDevice() {
    if (context?.state === "running" && context.suspend) void context.suspend().catch(() => {});
  }
  function pause(position = time, error) {
    ++attempt;
    stopSources();
    if (state !== "paused") restDevice();
    time = Math.min(duration, Math.max(0, position));
    draw(time);
    report("paused", error);
  }
  async function decode({ key, track, voiceSource, start, end }, entry) {
    if (track.readPiece) return track.readPiece(context, key.offset, end - start);
    if (voiceSource) {
      const source = prepare(voiceSource);
      await source.ready;
      if (source.failed && buffers.get(voiceSource.key) === source) buffers.delete(voiceSource.key);
      if (!source.buffer || buffers.get(key) !== entry) throw new Error("Voice unavailable");
      return fitVoiceBuffer(context, source.buffer, track, key.offset, end - start);
    }
    if (track.cues) {
      const pcm = await key.pcm;
      if (!pcm || buffers.get(key) !== entry) throw new Error("Score unavailable");
      return scoreBuffer(context, pcm, key.offset);
    }
    // decodeAudioData detaches its input. Retain the compressed original for
    // backward seeks after a decoded buffer has left the look-ahead window.
    if (!track.bytes) {
      const raw = atob(track.src.split(",")[1]);
      const decoded = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) decoded[i] = raw.charCodeAt(i);
      return context.decodeAudioData(decoded.buffer);
    }
    const bytes = await track.bytes;
    if (!bytes || buffers.get(key) !== entry) throw new Error("Audio unavailable");
    return context.decodeAudioData(bytes.slice().buffer);
  }
  function prepare(clip) {
    if (!buffers.has(clip.key)) {
      const entry = {};
      buffers.set(clip.key, entry);
      entry.ready = decode(clip, entry).then(buffer => { entry.buffer = buffer; }, () => { entry.failed = true; });
    }
    return buffers.get(clip.key);
  }
  function tick() {
    if (document.hidden) return pause();
    if (audible() && context.state !== "running") return pause(time, "device");
    if (state === "playing") {
      const elapsed = now() - origin;
      time = Math.min(readyUntil, Math.max(time, elapsed));
      // A long paint or GC pause can jump across an entire undecoded line.
      // Restart on its first sample even when the bytes arrived in the gap.
      if (time === readyUntil && time < limit) {
        stopSources();
        state = "preparing";
      }
    }
    if (time >= limit) {
      // A shot loop can restart on the open device. Do not suspend it
      // between takes or paint the first frame of an unfinished shot.
      if (!onEnd?.(limit)) pause(limit);
      return;
    }
    if (time >= nextCheck || state === "preparing") {
      nextCheck = time + .08;
      const upcoming = audible() ? clips.filter(c => c.end > time && c.start < limit && c.start <= time + PIECE) : [];
      const keep = new Set(upcoming.map(c => c.key));
      for (const clip of upcoming) if (clip.voiceSource) keep.add(clip.voiceSource.key);
      for (const key of buffers.keys()) if (!keep.has(key)) buffers.delete(key);
      for (const [clip, stop] of scheduled) if (clip.end <= time) {
        stop?.();
        scheduled.delete(clip);
      }
      // Fetch/decode ahead, but only stall for imminent sounds. A slow next
      // sentence must not play late over another sentence or disappear.
      let waiting;
      readyUntil = audible() ? Math.min(limit, time + PIECE) : limit;
      for (const clip of upcoming) {
        const entry = prepare(clip);
        if (entry.buffer) continue;
        readyUntil = Math.min(readyUntil, clip.start);
        if (clip.start > time + .25) continue;
        if (entry.failed) {
          buffers.delete(clip.key);
          return pause(time, "load");
        }
        waiting ??= entry.ready;
      }
      if (waiting) {
        stopSources();
        report("preparing");
        draw(time);
        const id = attempt;
        void waiting.then(() => { if (id === attempt) advance(); });
        return;
      }
      if (state === "preparing") origin = now() - time + (audible() ? .025 : 0);
      for (const clip of upcoming) {
        const buffer = buffers.get(clip.key).buffer;
        if (clip.start < readyUntil && buffer && !scheduled.has(clip)) {
          scheduled.set(clip, schedule(context, clip, buffer, origin, time, limit, output));
        }
      }
      report("playing");
    }
    draw(time);
    frame = requestAnimationFrame(advance);
  }
  function advance() {
    try { tick(); } catch { pause(time, "device"); }
  }
  async function play() {
    if (document.hidden || lifetime.signal.aborted) return;
    const id = ++attempt;
    stopSources();
    if (time >= duration) time = 0;
    report("preparing");
    let timeout;
    try {
      if (audible()) {
        // Both construction and resume must happen on the actual tap, before
        // awaiting a worker, network response or iframe message.
        if (!context) {
          try {
            if (navigator.audioSession) {
              previousSession = navigator.audioSession.type;
              navigator.audioSession.type = "playback";
            }
          } catch { /* Optional on embedded browsers. */ }
          const AudioDevice = window.AudioContext || window.webkitAudioContext;
          context = new AudioDevice();
          context.onstatechange = () => {
            if (state === "paused" || muted) restDevice();
            else if (context.state === "interrupted") pause(time, "device");
          };
        }
        await Promise.race([context.resume(), new Promise((_, reject) => { timeout = setTimeout(reject, 8000); })]);
      }
      if (id === attempt) advance();
    } catch {
      if (id === attempt) pause(time, "device");
    } finally { clearTimeout(timeout); }
  }
  return {
    // The editor can audition one shot or a contiguous, completed section.
    // Bound the audio nodes themselves, even if painting stalls at the cut.
    playFrom(start, end = duration, silent = false) {
      limit = Math.min(duration, end);
      time = start;
      muted = silent;
      if (muted) restDevice();
      void play();
    },
    get time() { return time; },
    toggle() { if (state === "paused") void play(); else pause(); },
    pause: () => pause(),
    seek: value => pause(value),
    mute() {
      muted = !muted;
      if (muted) restDevice();
      if (state === "paused") report("paused");
      else void play();
    },
    close() {
      ++attempt;
      lifetime.abort();
      stopSources();
      buffers.clear();
      if (context) {
        context.onstatechange = null;
        void context.close().catch(() => {});
      }
      try {
        if (previousSession && navigator.audioSession.type === "playback") navigator.audioSession.type = previousSession;
      } catch { /* The platform owns this setting. */ }
    },
  };
}
