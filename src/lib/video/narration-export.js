import { mixGain, playbackTracks } from "./audio-plan.js";
import { MAX_FILM_SECONDS } from "./film-capacity.mjs";
import { monoPcm, monoWave } from "./mono-wave.js";
import { fitVoiceBuffer } from "./voice-tempo.js";

const RATE = 24000;
const PIECE = RATE * 4;
const frame = seconds => Math.round(seconds * RATE);

export const isNarration = track => track.kind === "voice" || track.kind === "speech";

// Only accept the media already loaded and verified for this saved version.
function audioBytes(src) {
  const comma = src?.indexOf(",");
  if (!src?.startsWith("data:audio/") || comma < 0 || !src.slice(0, comma).endsWith(";base64")) {
    throw new Error("Missing narration");
  }
  const data = src.slice(comma + 1);
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data).buffer;
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function mixPiece(context, source, track, local, length, samples, at) {
  const tempo = track.tempo ?? 1, offset = track.offset ?? 0;
  // MP3 decoders can discard a small amount of encoder padding at the end.
  // Reject missing dialogue instead of silently delivering a partial file.
  const expected = track.duration * tempo;
  if (expected - (source.duration - offset) > Math.min(.12, expected * .12)) {
    throw new Error("Incomplete narration");
  }
  let first = frame(offset) + local;
  if (tempo > 1) {
    if (frame(offset + local / RATE * tempo) >= source.length) return;
    // Use the player's pitch-preserving edit, never the preview speed control.
    source = fitVoiceBuffer(context, source, track, local / RATE, length / RATE);
    first = 0;
  }
  const count = Math.min(length, source.length - first);
  const faded = track.fadeIn || track.fadeOut;
  for (let c = 0; c < source.numberOfChannels; c++) {
    const input = source.getChannelData(c);
    for (let i = 0; i < count; i++) {
      const gain = faded ? mixGain(track, track.start + (local + i) / RATE) : track.volume;
      samples[at + i] += input[first + i] * gain / source.numberOfChannels;
    }
  }
}

export async function narrationWave(tracks, duration, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  const voices = playbackTracks(tracks.filter(t => isNarration(t) && t.volume > 0).sort((a, b) => a.start - b.start));
  if (!voices.length || !(duration > 0 && duration <= MAX_FILM_SECONDS)) throw new Error("No narration");
  const context = new OfflineAudioContext(1, 1, RATE);
  const total = frame(duration), pieces = [];
  let previous, source, audible = false, next = 0;
  // Round both boundaries on the film clock. Keep silent shots and the tail
  // so a downloaded stem lines up with the picture and subtitle timestamps.
  for (let start = 0; start < total; start += PIECE) {
    signal?.throwIfAborted();
    const end = Math.min(total, start + PIECE);
    const samples = new Float32Array(end - start);
    for (let i = next; i < voices.length; i++) {
      const track = voices[i];
      const first = frame(track.start), last = frame(track.start + track.duration);
      if (first >= end) break;
      if (last <= start) {
        if (next === i) next++;
        continue;
      }
      try {
        if (!source || previous !== track.src) {
          source = null;
          source = await context.decodeAudioData(audioBytes(track.src));
          signal?.throwIfAborted();
          previous = track.src;
        }
        const from = Math.max(start, first);
        mixPiece(context, source, track, from - first, Math.min(end, last) - from, samples, from - start);
      } catch (cause) {
        signal?.throwIfAborted();
        throw Object.assign(new Error("Narration unavailable", { cause }), { shot: track.shot });
      }
    }
    audible ||= samples.some(value => Math.abs(value) > 1 / 65534);
    pieces.push(monoPcm([samples]));
    onProgress?.(Math.floor(end * 100 / total));
    // A single long uploaded recording can span many pieces without another
    // async decode. Let the browser paint progress and handle navigation.
    if (end < total) await new Promise(resolve => setTimeout(resolve, 0));
  }
  if (!audible) throw new Error("Silent narration");
  return monoWave(RATE, pieces);
}
