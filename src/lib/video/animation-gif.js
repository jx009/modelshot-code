// 低分辨率预览 GIF。RGB332 全局色表，LZW 在字典需要扩到 10 位前清空。
// 每帧独立编码，只保留压缩后的帧，避免把整段 RGBA 存在内存里。
const le16 = n => [n & 255, n >> 8];
const palette = Uint8Array.from({ length: 256 * 3 }, (_, i) => {
  const color = Math.floor(i / 3);
  return Math.round([((color >> 5) * 255) / 7, (((color >> 2) & 7) * 255) / 7, ((color & 3) * 255) / 3][i % 3]);
});

function compressedFrame(rgba) {
  const out = [], dictionary = new Map();
  let bits = 0, count = 0, prefix = -1;
  function emit(code) {
    bits |= code << count;
    count += 9;
    while (count >= 8) { out.push(bits & 255); bits >>>= 8; count -= 8; }
  }
  emit(256);
  for (let i = 0; i < rgba.length; i += 4) {
    const color = (rgba[i] & 224) | ((rgba[i + 1] >> 3) & 28) | (rgba[i + 2] >> 6);
    if (prefix < 0) { prefix = color; continue; }
    const key = (prefix << 8) | color;
    const match = dictionary.get(key);
    if (match !== undefined) { prefix = match; continue; }
    emit(prefix);
    if (dictionary.size >= 250) { emit(256); dictionary.clear(); }
    else dictionary.set(key, dictionary.size + 258);
    prefix = color;
  }
  emit(prefix); emit(257);
  if (count) out.push(bits & 255);
  const bytes = [8];
  for (let i = 0; i < out.length; i += 255) bytes.push(Math.min(255, out.length - i), ...out.slice(i, i + 255));
  bytes.push(0);
  return new Uint8Array(bytes);
}

export function gifEncoder(width, height) {
  const dimensions = [...le16(width), ...le16(height)];
  const parts = ["GIF89a", new Uint8Array([...dimensions, 0xf7, 0, 0]), palette,
    new Uint8Array([33, 255, 11]), "NETSCAPE2.0", new Uint8Array([3, 1, 0, 0, 0])];
  return {
    add(rgba, delay) {
      parts.push(new Uint8Array([33, 249, 4, 4, ...le16(delay), 0, 0, 44, 0, 0, 0, 0, ...dimensions, 0]), compressedFrame(rgba));
    },
    finish() { return new Blob([...parts, new Uint8Array([59])], { type: "image/gif" }); },
  };
}

export async function captureGif(stream, duration, signal, play) {
  const video = document.createElement("video"), canvas = document.createElement("canvas");
  video.muted = true; video.playsInline = true; video.srcObject = stream;
  try {
    await video.play();
    const ratio = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
    const width = canvas.width = Math.round(video.videoWidth * ratio), height = canvas.height = Math.round(video.videoHeight * ratio);
    if (!width || !height || duration > 15) throw new Error("INVALID_GIF_SIZE");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const gif = gifEncoder(width, height);
    signal.throwIfAborted();
    play();
    const start = performance.now();
    const end = Math.max(1, Math.round(duration * 100));
    let elapsed = 0;
    while (elapsed < end) {
      signal.throwIfAborted();
      if (!stream.active || document.hidden) throw new Error("CAPTURE_INTERRUPTED");
      ctx.drawImage(video, 0, 0, width, height);
      const frame = ctx.getImageData(0, 0, width, height);
      const next = Math.min(end, elapsed + 10);
      await new Promise(resolve => setTimeout(resolve, Math.max(0, start + next * 10 - performance.now())));
      const time = Math.min(end, Math.max(next, Math.round((performance.now() - start) / 10)));
      gif.add(frame.data, Math.round(time - elapsed));
      elapsed = time;
    }
    signal.throwIfAborted();
    return gif.finish();
  } finally { video.pause(); video.srcObject = null; }
}
