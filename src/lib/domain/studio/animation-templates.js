/**
 * 动画工程的起始文件与预览文档。
 *
 * 预览文档在服务端生成：把作品内容和一段运行时脚本拼在一起，放进不带 allow-same-origin 的
 * 沙箱 iframe，由父页面通过 postMessage 控制播放、暂停与跳转。
 */

const CANVAS = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [1080, 1080], "4:3": [1280, 960] };

export const ANIMATION_RATIOS = Object.keys(CANVAS);
export const ANIMATION_MAIN_FILE = { html: "index.html", svg: "animation.svg" };
export const GSAP_URL = "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js";

export function canvasSize(ratio) {
  return CANVAS[ratio] || CANVAS["16:9"];
}

export function starterFile(kind, ratio, duration) {
  const [width, height] = canvasSize(ratio);
  if (kind === "svg") return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#ffffff"/>
</svg>
`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>HTML 视频</title>
<script src="${GSAP_URL}"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; background: #fff; }
  #stage { position: relative; width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="stage"></div>
<script>
  // 所有动画都挂在这条暂停的主时间轴上，总时长 ${duration} 秒，由播放器控制时间。
  window.mainTimeline = gsap.timeline({ paused: true });
</script>
</body>
</html>
`;
}

// HTML 视频运行时：约定作品把 GSAP 主时间轴挂在 window.mainTimeline 上。
const HTML_RUNTIME = `(function () {
  var timeline = null;
  function post(message) { message.source = "animation-preview"; parent.postMessage(message, "*"); }
  function ready() {
    var candidate = window.mainTimeline;
    timeline = candidate && typeof candidate.pause === "function" && typeof candidate.duration === "function" ? candidate : null;
    if (timeline) timeline.pause(0);
    post({ type: "ready", controllable: Boolean(timeline), duration: timeline ? timeline.duration() : 0 });
  }
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (event.source !== parent || !timeline) return;
    if (data.type === "play") { if (typeof data.time === "number") timeline.play(data.time); else timeline.play(); }
    else if (data.type === "pause") timeline.pause();
    else if (data.type === "seek" && typeof data.time === "number") timeline.pause(data.time);
  });
  setInterval(function () { if (timeline) post({ type: "time", time: timeline.time(), playing: timeline.isActive() }); }, 100);
  if (document.readyState === "complete") ready(); else window.addEventListener("load", ready);
})();`;

// SVG 运行时：用 SMIL 的时间接口控制 <animate> 等原生动画元素。
const SVG_RUNTIME = `(function () {
  var svg = document.querySelector("svg");
  var ok = Boolean(svg && typeof svg.pauseAnimations === "function");
  function post(message) { message.source = "animation-preview"; parent.postMessage(message, "*"); }
  if (ok) { svg.pauseAnimations(); svg.setCurrentTime(0); }
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (event.source !== parent || !ok) return;
    if (data.type === "play") { if (typeof data.time === "number") svg.setCurrentTime(data.time); svg.unpauseAnimations(); }
    else if (data.type === "pause") svg.pauseAnimations();
    else if (data.type === "seek" && typeof data.time === "number") { svg.setCurrentTime(data.time); svg.pauseAnimations(); }
  });
  setInterval(function () { if (ok) post({ type: "time", time: svg.getCurrentTime(), playing: !svg.animationsPaused() }); }, 100);
  post({ type: "ready", controllable: ok, duration: 0 });
})();`;

export function previewDocument(kind, content) {
  if (kind === "svg") {
    const svg = content.replace(/^\s*<\?xml[^>]*\?>/, "");
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#fff}svg{display:block;width:100%;height:100%}</style></head><body>${svg}<script>${SVG_RUNTIME}</script></body></html>`;
  }
  const tag = `<script>${HTML_RUNTIME}</script>`;
  // 用函数做替换，避免作品内容里的 $ 被当成替换占位符。
  return /<\/body>/i.test(content) ? content.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${tag}</body>`) : content + tag;
}
