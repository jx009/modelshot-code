// Fit speech to a shorter edit without resampling it. At each overlap, find
// a similar waveform near the intended cut, then crossfade the two windows.
// Use the absolute edit clock for the target so alignment errors never add up.
function align(input, at, previous, target, excess, width, rate) {
  const minimum = Math.round(rate * .002);
  if (target - previous < minimum) return previous;
  // Include a whole pitch period even for a low (about 70 Hz) voice.
  const radius = Math.round(rate * .013);
  const low = Math.max(previous + minimum, target - radius);
  const high = Math.min(excess, target + radius);
  // Search coarsely at ~8 kHz, then refine the best shift to a single frame.
  const step = Math.max(1, Math.round(rate / 8000));
  // A stereo recording may have speech on only one side. Choose the
  // strongest channel for this window, then splice both at the same frame.
  let samples = input[0], power = 0;
  if (input.length > 1) {
    for (const channel of input) {
      let energy = 0;
      for (let i = 0; i < width; i += step) energy += channel[at + previous + i] ** 2;
      if (energy > power) { power = energy; samples = channel; }
    }
  }
  let best = target, cost = Infinity;
  function search(from, to, stride) {
    for (let shift = from; shift <= to; shift += stride) {
      let difference = 0, energy = 0;
      for (let i = at; i < at + width; i += step) {
        const a = samples[i + previous], b = samples[i + shift];
        difference += (a - b) * (a - b);
        energy += a * a + b * b;
      }
      // Prefer nearby cuts when several periods sound equally similar.
      const score = difference / (energy + 1e-9) + .04 * ((shift - target) / radius) ** 2;
      if (score < cost) { cost = score; best = shift; }
    }
  }
  search(low, high, step);
  if (step > 1) search(Math.max(low, best - step), Math.min(high, best + step), 1);
  return best;
}

// Only process the requested piece of the take. Both edges stay anchored to
// the original samples, including across pieces of a long uploaded narration.
export function fitVoiceBuffer(context, source, track, offset, duration) {
  const { sampleRate: rate, numberOfChannels: channels } = source;
  const frame = t => Math.round(((track.offset || 0) + t * track.tempo) * rate);
  const first = frame(offset), last = Math.min(source.length, frame(offset + duration));
  if (last <= first) throw new Error("Voice outside recording");
  // Round on the output clock, not twice through tempo. A fractional
  // source trim must not leave a one-frame gap between consecutive pieces.
  const length = Math.min(Math.round(duration * rate), last - first);
  const result = context.createBuffer(channels, length, rate);
  const input = [], output = [];
  for (let c = 0; c < channels; c++) {
    input.push(source.getChannelData(c).subarray(first, last));
    output.push(result.getChannelData(c));
  }
  const excess = last - first - length;
  const cuts = Math.max(1, Math.floor(length / (rate * .02)));
  const width = Math.min(Math.round(rate * .012), Math.floor(length / 2));
  const fade = new Float32Array(width);
  for (let i = 0; i < width; i++) fade[i] = .5 - .5 * Math.cos(Math.PI * (i + 1) / (width + 1));
  let previous = 0, cursor = 0;
  for (let cut = 1; cut <= cuts; cut++) {
    const at = Math.round((cut - .5) * length / cuts - width / 2);
    const target = Math.round(excess * cut / cuts);
    const shift = cut === cuts ? excess : align(input, at, previous, target, excess, width, rate);
    if (shift === previous) continue;
    // Use the same cut for every channel to keep the stereo image intact.
    for (let c = 0; c < channels; c++) {
      const src = input[c], dst = output[c];
      dst.set(src.subarray(cursor + previous, at + previous), cursor);
      for (let i = 0; i < width; i++) {
        const a = src[at + previous + i], b = src[at + shift + i];
        dst[at + i] = a + (b - a) * fade[i];
      }
    }
    cursor = at + width;
    previous = shift;
  }
  for (let c = 0; c < channels; c++) output[c].set(input[c].subarray(cursor + previous), cursor);
  return result;
}
