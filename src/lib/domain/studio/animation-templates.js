/**
 * 动画模板生成器
 *
 * 职责：
 * 1. 为 HTML 视频生成基础模板（包含 GSAP + 运行时控制脚本）
 * 2. 为 SVG 动画生成基础模板
 */

/**
 * 生成 HTML 视频基础模板
 */
export function generateHTMLVideoTemplate(ratio = "16:9", duration = 5) {
  const [w, h] = ratio.split(":").map(Number);
  const width = 1280;
  const height = Math.round((width * h) / w);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=${width}, height=${height}">
  <title>HTML 视频动画</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    #stage {
      width: 100%;
      height: 100%;
      position: relative;
      background: #fff;
    }
  </style>
</head>
<body>
  <div id="stage">
    <!-- 动画内容将由 Agent 通过 write_file 工具填充 -->
  </div>

  <script>
    // 创建主时间轴（${duration} 秒）
    window.mainTimeline = gsap.timeline({ paused: true });

    // Agent 将通过 write_file 添加动画逻辑到此处
    // 示例：
    // mainTimeline.to("#element", { x: 100, duration: 1 });
    // mainTimeline.to("#element", { opacity: 0, duration: 0.5 });

    // 动画运行时控制脚本
    (function() {
      let timeline = window.mainTimeline;
      let animationDuration = ${duration};

      timeline.pause(0);

      window.addEventListener('message', (event) => {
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
            if (window.parent !== window) {
              window.parent.postMessage({
                type: 'time-update',
                time: timeline.time(),
                duration: timeline.duration()
              }, '*');
            }
            break;
        }
      });

      // 通知播放器准备就绪
      if (window.parent !== window) {
        window.parent.postMessage({
          type: 'animation-ready',
          duration: animationDuration
        }, '*');
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * 生成 SVG 动画基础模板
 */
export function generateSVGAnimationTemplate(ratio = "16:9", duration = 5) {
  const [w, h] = ratio.split(":").map(Number);
  const viewBoxWidth = 1920;
  const viewBoxHeight = Math.round((viewBoxWidth * h) / w);

  return `<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 ${viewBoxWidth} ${viewBoxHeight}"
  width="${viewBoxWidth}"
  height="${viewBoxHeight}"
>
  <!-- Agent 将通过 write_svg 工具添加动画元素 -->
  <!-- 使用 <animate>, <animateTransform>, <animateMotion> 等 SVG 原生动画元素 -->
  <!-- 时长：${duration} 秒 -->

  <!-- 示例：
  <circle cx="100" cy="100" r="50" fill="blue">
    <animate
      attributeName="cx"
      from="100"
      to="500"
      dur="${duration}s"
      repeatCount="indefinite"
    />
  </circle>
  -->
</svg>`;
}

/**
 * Agent 工具使用的初始模板提示词
 */
export const AGENT_TEMPLATE_INSTRUCTIONS = {
  html: `
你正在创建一个 HTML 视频动画。基础模板已经准备好，包含：
- GSAP 动画库（通过 CDN 加载）
- 主时间轴 window.mainTimeline（已暂停在起点）
- 运行时控制脚本（监听 postMessage 指令）
- 画布尺寸：1280px（根据比例自动计算高度）

你的任务：
1. 使用 write_file 工具在 index.html 的 <div id="stage"> 中添加 HTML 元素
2. 使用 GSAP 的 mainTimeline 添加动画序列
3. 确保所有动画总时长等于设定的 animationDuration
4. 可以使用 write_file 创建额外的 CSS 或 JavaScript 文件

示例代码：
\`\`\`javascript
// 在 <script> 标签中添加
const box = document.createElement('div');
box.id = 'box';
box.style.cssText = 'width:100px;height:100px;background:red;position:absolute;left:0;top:50%;';
document.getElementById('stage').appendChild(box);

mainTimeline
  .to('#box', { x: 500, duration: 2, ease: 'power2.inOut' })
  .to('#box', { rotation: 360, duration: 1 })
  .to('#box', { opacity: 0, duration: 1 });
\`\`\`

完成后调用 complete() 工具标记完成。
`,
  svg: `
你正在创建一个 SVG 动画。基础模板已经准备好，包含：
- SVG 根元素（viewBox 已设置）
- 时长标记为注释

你的任务：
1. 使用 write_svg 工具添加 SVG 图形元素
2. 使用 SVG 原生动画元素：<animate>, <animateTransform>, <animateMotion>
3. 设置 dur 属性为指定的动画时长（秒）
4. 可以使用 begin/end 属性控制动画顺序

示例代码：
\`\`\`xml
<circle cx="100" cy="540" r="50" fill="#3b82f6">
  <animate
    attributeName="cx"
    from="100"
    to="1820"
    dur="3s"
    fill="freeze"
  />
  <animate
    attributeName="fill"
    values="#3b82f6;#ef4444;#3b82f6"
    dur="3s"
    fill="freeze"
  />
</circle>
\`\`\`

完成后调用 complete() 工具标记完成。
`
};
