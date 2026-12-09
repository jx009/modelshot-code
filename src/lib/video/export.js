/**
 * HTML 视频导出（浏览器录制）
 *
 * 职责：
 * 1. 使用 Canvas API 或 MediaRecorder 录制 iframe 内容
 * 2. 导出为 MP4 或 GIF 格式
 *
 * 注意：
 * - 由于跨域限制，需要在同源环境下录制
 * - GIF 导出需要额外的编码库（如 gif.js）
 */

/**
 * 录制 HTML 视频为 WebM 格式
 */
export async function recordHTMLVideo(iframeElement, duration = 5000) {
  const stream = await iframeElement.contentWindow.document.documentElement.captureStream(60);
  const mediaRecorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp9" });

  const chunks = [];

  return new Promise((resolve, reject) => {
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      resolve(blob);
    };

    mediaRecorder.onerror = (e) => {
      reject(new Error(`录制失败: ${e.error}`));
    };

    mediaRecorder.start();

    setTimeout(() => {
      mediaRecorder.stop();
    }, duration);
  });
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
  URL.revokeObjectURL(url);
}

/**
 * 客户端导出说明：
 *
 * HTML 视频导出为 MP4：
 * - 浏览器原生录制仅支持 WebM
 * - 转换为 MP4 需要后端 FFmpeg 或 WebAssembly（如 ffmpeg.wasm）
 *
 * GIF 导出：
 * - 需要额外的编码库：gif.js, gifshot 等
 * - 通过逐帧截图 + GIF 编码实现
 *
 * 推荐方案：
 * - WebM：浏览器原生支持，质量高，文件小
 * - MP4：后端转换或使用 ffmpeg.wasm（约 25MB）
 * - GIF：gif.js（约 50KB）+ Canvas 逐帧截图
 */
