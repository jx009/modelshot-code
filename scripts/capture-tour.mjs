// 截取“真实页面演示镜头”用的界面图和按钮位置。
// 先在本机启动本站（访客状态即可，不要登录，画面里不能出现任何真实用户的数据），再运行：
//   node scripts/capture-tour.mjs http://127.0.0.1:3000
// 本机没有 Playwright 自带的浏览器时，用系统的 Chrome：TOUR_BROWSER=chrome
// 页面上的按钮改名或被移走时脚本会直接报错，不会悄悄存下过期的画面。
import {mkdir, writeFile} from "node:fs/promises";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "@playwright/test";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const origin = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const output = join(root, "public", "video", "tour");

// 竖屏成片用手机版页面，横屏成片用电脑版页面。高度比成片画面多出一截，镜头可以上下移动。
const layouts = [
  {id: "phone", width: 405, height: 900, scale: 3},
  {id: "desktop", width: 1280, height: 800, scale: 2},
];

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const animation of document.getAnimations()) {
      try { animation.finish(); } catch { animation.pause(); }
    }
    document.activeElement?.blur?.();
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(150);
}

async function box(locator, name, extra = []) {
  const count = await locator.count();
  if (count !== 1) throw new Error(`“${name}”应当正好有一个，实际找到 ${count} 个`);
  const value = await locator.evaluate((node, keys) => {
    const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
    const style = Object.fromEntries(keys.map(key => [key, css[key]]));
    if (keys.includes("backdrop")) {
      // 元素自己没有底色时，取它后面第一层不透明的底色。
      let parent = node;
      const solid = value => value && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(value) && !/\/ 0(\.0+)?\)$/.test(value);
      while (parent && !solid(getComputedStyle(parent).backgroundColor)) parent = parent.parentElement;
      style.backdrop = parent ? getComputedStyle(parent).backgroundColor : "";
    }
    return {x: rect.left, y: rect.top, w: rect.width, h: rect.height, radius: parseFloat(css.borderTopLeftRadius) || 0, style};
  }, extra);
  if (value.w < 8 || value.h < 8) throw new Error(`“${name}”在页面上不可见`);
  const round = n => Math.round(n * 2) / 2;
  return {rect: [round(value.x), round(value.y), round(value.w), round(value.h)], radius: Math.min(round(value.radius), round(value.h / 2)),
    ...(extra.length ? {style: value.style} : {})};
}

async function shoot(page, layout, screen) {
  await settle(page);
  const png = await page.screenshot({type: "png"});
  const file = `${layout.id}-${screen}.webp`;
  const data = await sharp(png).webp({quality: 92, effort: 6, smartSubsample: false}).toBuffer();
  await writeFile(join(output, file), data);
  return {file, bytes: data.length};
}

async function capture(browser, layout) {
  const context = await browser.newContext({viewport: {width: layout.width, height: layout.height}, deviceScaleFactor: layout.scale,
    locale: "zh-CN", timezoneId: "Asia/Shanghai", reducedMotion: "reduce"});
  const page = await context.newPage();
  const screens = {};
  const textStyle = ["fontSize", "lineHeight", "color", "backgroundColor", "paddingTop", "paddingLeft", "paddingRight"];

  await page.goto(`${origin}/zh`, {waitUntil: "networkidle"});
  if (await page.getByRole("link", {name: /登录/}).count() === 0) throw new Error("请用访客状态截图，不要登录");
  screens.home = {...await shoot(page, layout, "home"), targets: {
    brand: await box(page.getByRole("link", {name: "来塔绘梦", exact: true}).first(), "来塔绘梦"),
    video: await box(page.getByRole("tab", {name: "视频", exact: true}), "视频"),
  }};

  await page.getByRole("tab", {name: "视频", exact: true}).click();
  const html = page.getByRole("button", {name: "HTML 视频", exact: true});
  await html.waitFor();
  const writing = page.locator('button[data-parameter="writing"]');
  const create = page.getByRole("button", {name: /创作$/}).filter({hasNotText: "智能"}).last();
  const studio = async () => ({
    html: await box(html, "HTML 视频"),
    writing: await box(writing, "创作方式"),
    create: await box(create, "创作按钮"),
  });
  screens.video = {...await shoot(page, layout, "video"), targets: {
    ...await studio(),
    manuscript: await box(page.getByRole("button", {name: "添加原稿", exact: true}), "添加原稿"),
  }};

  const panel = page.locator('[role="dialog"][data-parameter="writing"]');
  const option = name => panel.getByRole("button", {name: new RegExp("^" + name)});
  const menu = async () => ({
    ...await studio(),
    panel: await box(panel, "创作方式菜单"),
    auto: await box(option("智能创作"), "智能创作"),
  });
  await writing.click();
  await panel.waitFor();
  screens["video-writing"] = {...await shoot(page, layout, "video-writing"), targets: await menu()};
  await page.keyboard.press("Escape");
  await panel.waitFor({state: "detached"});

  await page.getByRole("button", {name: "添加原稿", exact: true}).click();
  const source = page.getByPlaceholder(/^输入或粘贴文章/);
  await source.waitFor();
  // 菜单打开时输入框还在原处，粘贴进去的文字要继续显示在没被菜单盖住的地方。
  const field = async () => ({
    source: await box(source, "视频原稿", textStyle),
    counter: await box(page.getByText(/^0 \/ 12,000$/), "字数", ["fontSize", "color", "backdrop"]),
  });
  screens.manuscript = {...await shoot(page, layout, "manuscript"), targets: {...await studio(), ...await field()}};

  await writing.click();
  await panel.waitFor();
  screens["manuscript-writing"] = {...await shoot(page, layout, "manuscript-writing"), targets: {...await menu(), ...await field()}};
  await context.close();
  return {width: layout.width, height: layout.height, scale: layout.scale, screens};
}

await mkdir(output, {recursive: true});
const browser = await chromium.launch({channel: process.env.TOUR_BROWSER || undefined});
const map = {};
try {
  for (const layout of layouts) {
    map[layout.id] = await capture(browser, layout);
    console.log(layout.id, Object.entries(map[layout.id].screens).map(([id, screen]) => `${id} ${Math.round(screen.bytes / 1024)}KB`).join("  "));
  }
} finally {
  await browser.close();
}
const source = `// 由 scripts/capture-tour.mjs 生成，不要手改。网站界面改版后重新运行脚本。
// rect 是按钮在截图里的位置（CSS 像素，左上角为原点）。
export const tourMap = ${JSON.stringify(map, null, 1)};
`;
await writeFile(join(root, "src", "lib", "video", "tour-map.js"), source);
console.log("已写入 src/lib/video/tour-map.js");
