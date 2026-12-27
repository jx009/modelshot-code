// Encode a piece at a time so long exports don't need a full-length PCM copy.
export function monoPcm(channels) {
  const count = channels[0].length;
  const view = new DataView(new ArrayBuffer(count * 2));
  for (let i = 0; i < count; i++) {
    let sample = 0;
    for (const channel of channels) sample += channel[i];
    view.setInt16(i * 2, Math.round(32767 * Math.max(-1, Math.min(1, sample / channels.length))), true);
  }
  return new Blob([view.buffer]);
}

export function monoWave(rate, pieces) {
  const pcm = new Blob(pieces);
  const header = new DataView(new ArrayBuffer(44));
  const tag = (at, text) => { for (const c of text) header.setUint8(at++, c.charCodeAt(0)); };
  const u32 = (at, value) => header.setUint32(at, value, true);
  const u16 = (at, value) => header.setUint16(at, value, true);
  tag(0, "RIFF"); u32(4, 36 + pcm.size); tag(8, "WAVEfmt "); u32(16, 16);
  u16(20, 1); u16(22, 1); u32(24, rate); u32(28, rate * 2); u16(32, 2); u16(34, 16);
  tag(36, "data"); u32(40, pcm.size);
  return new Blob([header.buffer, pcm], { type: "audio/wav" });
}
