/**
 * 动画运行时脚本
 *
 * 职责：
 * 1. 监听来自播放器的 postMessage 控制指令
 * 2. 控制 GSAP 时间轴的播放/暂停/跳转
 * 3. 确保动画与播放器时间同步
 *
 * 使用方式：
 * 在 HTML 视频的 <head> 中引入此脚本：
 * <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
 * <script>
 *   // 粘贴此文件内容，或通过 Agent write_file 工具注入
 * </script>
 */

(function() {
  let timeline = null;
  let animationDuration = 5;

  // 初始化：自动检测 GSAP 时间轴
  function initTimeline() {
    // 等待 GSAP 和用户的时间轴初始化
    const checkInterval = setInterval(() => {
      if (typeof gsap !== 'undefined' && window.mainTimeline) {
        timeline = window.mainTimeline;
        animationDuration = timeline.duration();
        timeline.pause(0);
        clearInterval(checkInterval);

        // 通知播放器准备就绪
        if (window.parent !== window) {
          window.parent.postMessage({ type: 'animation-ready', duration: animationDuration }, '*');
        }
      }
    }, 100);

    // 超时保护
    setTimeout(() => clearInterval(checkInterval), 5000);
  }

  // 监听播放器控制指令
  window.addEventListener('message', (event) => {
    if (!timeline) return;

    const { type, time } = event.data;

    switch (type) {
      case 'play':
        if (typeof time === 'number') {
          timeline.play(time);
        } else {
          timeline.play();
        }
        break;

      case 'pause':
        timeline.pause();
        break;

      case 'seek':
        if (typeof time === 'number') {
          timeline.pause(time);
        }
        break;

      case 'get-time':
        window.parent.postMessage({
          type: 'time-update',
          time: timeline.time(),
          duration: timeline.duration()
        }, '*');
        break;
    }
  });

  // 页面加载完成后初始化
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTimeline);
  } else {
    initTimeline();
  }
})();
