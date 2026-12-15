// 浏览器本地录制。裁剪失败、离开标签页或用户取消时，丢弃整段数据。
export function recordingType(audio = false) {
  if (typeof window === "undefined" || !window.CropTarget?.fromElement || !navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) return null;
  if (audio) return ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
}

export async function recordStage({ stage, type, duration, signal, play, audio, audioReady, complete }) {
  const stream = await navigator.mediaDevices.getDisplayMedia({ preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude", video: { frameRate: 30 }, audio: false });
  const release = () => { for (const track of stream.getTracks()) track.stop(); };
  signal.addEventListener("abort", release, { once: true });
  let timer;
  try {
    signal.throwIfAborted();
    const [track] = stream.getVideoTracks();
    if (track.getSettings().displaySurface !== "browser" || !track.cropTo) throw new Error("NOT_CURRENT_TAB");
    await track.cropTo(await window.CropTarget.fromElement(stage));
    if (audioReady) await audioReady;
    signal.throwIfAborted();
    if (document.hidden || !stage.isConnected || track.readyState !== "live") throw new Error("CAPTURE_INTERRUPTED");
    if (type === "image/gif") {
      const { captureGif } = await import("./animation-gif.js");
      signal.throwIfAborted();
      const gif=await captureGif(stream, duration, signal, play);
      if (complete && !complete()) throw new Error("CAPTURE_INTERRUPTED");
      return gif;
    }
    if (audio) {
      const sounds=audio.getAudioTracks();
      if (!sounds.length || sounds.some(t=>!t.enabled || t.readyState!=="live")) throw new Error("CAPTURE_INTERRUPTED");
      for (const sound of sounds) stream.addTrack(sound.clone());
    }
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5000000 });
    return await new Promise((resolve, reject) => {
      const parts = [];
      let finished = false;
      const interrupt = () => {
        if (recorder.state !== "inactive") recorder.stop();
        reject(new Error("CAPTURE_INTERRUPTED"));
      };
      signal.addEventListener("abort", interrupt, { once: true });
      track.onended = interrupt;
      recorder.onerror = interrupt;
      recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      recorder.onstop = () => {
        if (!finished || !parts.length || signal.aborted) reject(new Error("CAPTURE_INTERRUPTED"));
        else resolve(new Blob(parts, { type: recorder.mimeType }));
      };
      recorder.start(1000);
      play();
      timer = setTimeout(() => {
        if (recorder.state !== "recording" || document.hidden || !stage.isConnected || track.readyState!=="live" ||
            stream.getAudioTracks().some(t=>t.readyState!=="live" || t.muted) || (complete && !complete())) return interrupt();
        finished = true;
        recorder.stop();
      }, duration * 1000);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", release);
    release();
  }
}

/**
 * 将 SVG 转换为 PNG 图片
 */
export function svgToPNG(svgElement, width, height) {
  return new Promise((resolve, reject) => {
    const svgData = new XMLSerializer().serializeToString(svgElement);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url);
        resolve(blob);
      }, "image/png");
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("SVG 转换失败"));
    };

    img.src = url;
  });
}

/**
 * 下载 Blob 为文件
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
