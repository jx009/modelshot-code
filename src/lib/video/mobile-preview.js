import { playbackTracks } from "./audio-plan.js";
import { SCORE_RATE } from "./film-capacity.mjs";
import { sharePlayback } from "./share-playback.js";
import { audioLane } from "./track-volume.js";

// prepareAnimation has already rendered the score for offline export. Read
// just the requested slice of that PCM instead of allocating a second,
// device-rate copy of a potentially ten-minute stereo track on a phone.
function scoreReader(track) {
  const prefix = "data:audio/wav;base64,";
  if (!["score", "effects"].includes(track.kind) || !track.src?.startsWith(prefix) ||
      track.offset || track.loop || track.cues) return;
  const data = prefix.length;
  const head = atob(track.src.slice(data, data + 60));
  if (head.length < 44 || !head.startsWith("RIFF") || head.slice(8, 16) !== "WAVEfmt " || head.slice(36, 40) !== "data") return;
  const header = new DataView(Uint8Array.from(head, c => c.charCodeAt(0)).buffer);
  const channels = header.getUint16(22, true);
  if (![1, 2].includes(channels) || header.getUint16(20, true) !== 1 ||
      header.getUint32(24, true) !== SCORE_RATE || header.getUint16(34, true) !== 16 ||
      header.getUint32(40, true) !== Math.round(track.duration * SCORE_RATE) * channels * 2) return;
  return (context, offset, seconds) => {
    const first = 44 + offset * SCORE_RATE * channels * 2;
    const frames = Math.round(seconds * SCORE_RATE);
    // A base64 quartet encodes three bytes. Skip the prefix of the first
    // quartet to keep the PCM samples aligned, including at a stereo cut.
    const start = data + Math.floor(first / 3) * 4;
    const end = data + Math.ceil((first + frames * channels * 2) / 3) * 4;
    const samples = atob(track.src.slice(start, end));
    if (samples.length < first % 3 + frames * channels * 2) throw new Error("Incomplete score");
    const buffer = context.createBuffer(channels, frames, SCORE_RATE);
    for (let ch = 0; ch < channels; ch++) {
      const values = buffer.getChannelData(ch);
      let index = first % 3 + ch * 2;
      for (let i = 0; i < frames; i++, index += channels * 2) {
        const sample = samples.charCodeAt(index) | samples.charCodeAt(index + 1) << 8;
        values[i] = (sample << 16 >> 16) / 32768;
      }
    }
    return buffer;
  };
}

export function mobilePreview({ tracks, duration, paint, update, nextRequest }) {
  const lanes = new Map();
  let levels = {}, waiting = null, queued = null, active = false;
  let section, repeat, silent, lastPaint = -1;
  // The editor uses positive requests to acknowledge a deliberate frame
  // selection. Playback paints must never count as an edit or a pause.
  function draw(time) {
    if (waiting !== null) { queued = time; return; }
    // High-refresh phones can deliver 120 callbacks per second. Reserve
    // bandwidth for decoding and never throttle a pause, jump or final frame.
    if (active && time > lastPaint && time - lastPaint < 1 / 30 - .001) return;
    lastPaint = time;
    waiting = -nextRequest();
    paint({ type: "seek", time, request: waiting });
  }
  function output(context, track) {
    const lane = audioLane(track);
    if (!lanes.has(lane)) {
      const gain = context.createGain();
      gain.gain.value = levels[lane] ?? 1;
      gain.connect(context.destination);
      lanes.set(lane, gain);
    }
    return lanes.get(lane);
  }
  const engine = sharePlayback({
    duration, draw, output,
    tracks: playbackTracks(tracks).map(track => ({
      ...track, input: track.input ?? track.src ?? track, readPiece: scoreReader(track),
    })),
    update(view) {
      active = view.state !== "paused";
      update(view);
    },
    onEnd(end) {
      if (repeat != null && !document.hidden) {
        lastPaint = -1;
        engine.playFrom(repeat, section, silent);
        return true;
      } else if (end < duration) {
        // The first frame at the boundary belongs to the unfinished shot.
        engine.seek(Math.max(0, end - .025));
        return true;
      }
      return false;
    },
  });
  return {
    get active() { return active; },
    get time() { return engine.time; },
    play(start, end, loopStart, muted) {
      lastPaint = -1;
      queued = null;
      section = end;
      repeat = loopStart;
      silent = muted;
      engine.playFrom(start, section, silent);
    },
    acknowledge(request) {
      if (request !== waiting) return;
      waiting = null;
      if (queued !== null) {
        const last = queued;
        queued = null;
        draw(last);
      }
    },
    pause() {
      lastPaint = -1;
      if (active) engine.pause();
      // A manual seek or a frame selection supersedes all queued paints.
      waiting = queued = null;
    },
    mute(muted) {
      if (muted === silent) return;
      silent = muted;
      engine.mute();
    },
    listen(mutes = [], solo = null, ratios = {}) {
      levels = { ...ratios };
      for (const lane of ["voice", "music", "score", "effects"]) {
        if (solo ? solo !== lane : mutes.includes(lane)) levels[lane] = 0;
      }
      for (const [lane, gain] of lanes) {
        const now = gain.context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(levels[lane] ?? 1, now, .006);
      }
    },
    close() {
      active = false;
      waiting = queued = null;
      engine.close();
      lanes.clear();
    },
  };
}
