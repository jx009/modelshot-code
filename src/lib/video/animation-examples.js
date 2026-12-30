export function animationExample(kind, subject, zh) {
  const t = (cn, en) => zh ? cn : en;
  return kind === "svg" ? t("绘制一颗有纹理的环状行星和太阳能卫星。卫星沿虚线轨道匀速飞行一圈，星空背景，无缝循环。", "Illustrate a ringed planet with a textured surface. Loop a solar satellite around a dotted orbit in a star field.")
    : subject === "illustration" ? t("用一组插画讲一个雨天的小故事。女孩在车站捡到一把黄伞，沿着湿漉漉的街道寻找失主，最后发现伞柄上刻着外婆的名字。", "Tell a story in illustrations. A girl finds a yellow umbrella at a rainy station and walks through the wet streets looking for its owner. Then she notices her grandmother’s name carved into the handle.")
    : subject === "history" ? t("用水墨长卷讲解秦汉更替，说明秦统一六国、秦亡后的楚汉相争和汉朝建立之间的关系。", "Explain the transition from Qin to Han as a painted scroll. Connect unification, the Chu–Han rivalry, and the founding of Han.")
    : subject === "sound" ? t("用三个连续镜头解释主动降噪。第一镜展示金属头戴耳机的特写，橙色低频波抵达麦克风，第二镜画出噪音和青绿色反相波，第三镜让波峰与波谷对齐、叠加，只留细微残余。只看画面也能理解原理。", "Explain active noise cancellation in three shots. Show a studio close-up of metallic headphones receiving an orange low-frequency wave, trace a teal inverted wave below it, then align their peaks and troughs, leaving a faint residual signal. Make it understandable without sound.")
    : t("用三镜科普动画解释卫星为什么不会掉下来。先看到卫星和行星，再推近展示引力，最后用轨迹说明向前运动与自由落体如何形成绕行。", "Explain why satellites stay in orbit in three shots. Establish the planet and satellite, zoom in on gravity, then reveal how forward motion and free fall form an orbit.");
}
