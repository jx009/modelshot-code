// 把截图重画成的页面放进画面。这里只拼字符串，浏览器和服务器都能用。
// 一个页面 = 重画出来的 HTML 和样式 + 若干“窗口”。窗口里露出原截图同一位置的像素，
// 用在不重画的地方：照片、Logo、复杂图标、图表，以及看不清所以不敢重写的字。
export const PAGE_FONT = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",system-ui,sans-serif';
export const PAGE_LIMITS = {html: 60000, css: 30000, crops: 40, nodes: 4000};

// 模型写的样式整体包进这一页自己的类名里，两页之间、页面和播放器之间互不影响。
export function pageCss(key, page) {
  return `.${key}{position:absolute;left:0;top:0;width:${page.w}px;height:${page.h}px;overflow:hidden;transform-origin:0 0;` +
    `font-family:${PAGE_FONT};font-size:16px;line-height:normal;font-weight:400;font-style:normal;letter-spacing:normal;color:#000;text-align:left;white-space:normal;\n` +
    `.screen{position:absolute;inset:0;overflow:hidden}\n*{box-sizing:border-box}\n${page.css}\n` +
    `.rp-crop{position:absolute;overflow:hidden;z-index:2147483000}\n.rp-crop>div{position:absolute}\n.rp-crop img{position:absolute;inset:0;display:block;width:100%;height:100%}\n}`;
}

// slot：播放器把原截图放进带这个名字的格子。每个窗口各有一个格子，位置反向偏移，正好露出自己那一块。
export function pageHtml(key, page, slot, extra = "") {
  const crops = (page.crops || []).map(([x, y, w, h]) =>
    `<div class="rp-crop" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><div data-film="${slot}" style="left:${-x}px;top:${-y}px;width:${page.w}px;height:${page.h}px"></div></div>`).join("");
  return `<div class="pg ${key}"><div class="screen">${page.html}</div>${crops}${extra}</div>`;
}

// 核对用的独立网页：和成片里一模一样的页面，窗口里直接垫上原截图。交给渲染服务拍一张，再和原截图比。
export function pageDocument(page, picture) {
  const fill = picture ? `.rp-crop>div{background:url("${picture}") 0 0/100% 100% no-repeat}` : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}body{position:relative;width:${page.w}px;height:${page.h}px;overflow:hidden}\n` +
    `${pageCss("pg0", page)}\n${fill}</style></head><body>${pageHtml("pg0", page, "screen")}</body></html>`;
}

// 页面里的位置（像素）换成占整页的比例，和截图上的点击位置用同一种写法。
export const pageBox = (page, [x, y, w, h]) => [x / page.w, y / page.h, w / page.w, h / page.h].map(value => Number(Math.min(1, Math.max(0, value)).toFixed(4)));
