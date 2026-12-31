// 重画的页面像不像原截图。把两张图切成 8×8 的小块，比每块的平均颜色和“花纹多少”：
// 颜色对、花纹量也差不多，这一块就算一致。不逐像素比，所以字体渲染的细微差别、轻微的压缩痕迹不会被算成错。
// 两个分数：layout 看整张图有多少块一致；detail 只看有内容的块（文字、图标、边线），空白背景不帮忙凑分。
import sharp from "sharp";

const B = 8;
// 两张图先各自轻微柔化再比。作者的截图常常被聊天软件压糊过，而重画的页面是锐利的；
// 不柔化的话，一张很像的页面会因为“太清楚”被判成不像（试片：糊图上从 55 分回到 89 分，画错的页面仍然不到 20 分）。
async function pixels(bytes, w, h) {
  return sharp(bytes).resize(w, h, {fit: "fill"}).removeAlpha().toColourspace("srgb").blur(1.1).raw().toBuffer();
}
function stat(buf, w, cx, cy) {
  let r = 0, g = 0, b = 0, sum = 0, sq = 0;
  for (let y = cy * B; y < cy * B + B; y++) for (let x = cx * B; x < cx * B + B; x++) {
    const i = (y * w + x) * 3, lum = (buf[i] * 3 + buf[i + 1] * 6 + buf[i + 2]) / 10;
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; sum += lum; sq += lum * lum;
  }
  const count = B * B, mean = sum / count;
  return {r: r / count, g: g / count, b: b / count, sd: Math.sqrt(Math.max(0, sq / count - mean * mean))};
}

// 不一致的小块连成片，报给模型最大的几片，让它知道该改哪里。
function regions(bad, cols, rows, limit) {
  const seen = new Uint8Array(cols * rows), found = [];
  for (let start = 0; start < bad.length; start++) {
    if (!bad[start] || seen[start]) continue;
    let left = cols, top = rows, right = 0, bottom = 0, size = 0;
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const at = queue.pop(), x = at % cols, y = (at - x) / cols;
      size++;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      // 隔一块也算连着：一行字中间的空格不该把它拆成两片。
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy, next = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || !bad[next] || seen[next]) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    found.push({box: [left * B, top * B, (right - left + 1) * B, (bottom - top + 1) * B], size});
  }
  return found.filter(item => item.size >= 4).sort((a, b) => b.size - a.size).slice(0, limit);
}

export async function comparePage(original, rendered, w, h, {limit = 8, busyTiles = false} = {}) {
  const [a, b] = await Promise.all([pixels(original, w, h), pixels(rendered, w, h)]);
  const cols = Math.floor(w / B), rows = Math.floor(h / B);
  const bad = new Uint8Array(cols * rows), filled = busyTiles ? [new Uint8Array(cols * rows), new Uint8Array(cols * rows)] : null;
  let same = 0, content = 0, contentSame = 0;
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const p = stat(a, w, cx, cy), q = stat(b, w, cx, cy);
    const colour = Math.max(Math.abs(p.r - q.r), Math.abs(p.g - q.g), Math.abs(p.b - q.b));
    const ok = colour <= 14 && Math.abs(p.sd - q.sd) <= Math.max(p.sd, q.sd) * .5 + 1.5;
    if (ok) same++; else bad[cy * cols + cx] = 1;
    if (Math.max(p.sd, q.sd) > 4) { content++; if (ok) contentSame++; }
    if (filled) { filled[0][cy * cols + cx] = p.sd > 4 ? 1 : 0; filled[1][cy * cols + cx] = q.sd > 4 ? 1 : 0; }
  }
  const total = cols * rows;
  const list = regions(bad, cols, rows, limit);
  return {
    layout: Number((same / total * 100).toFixed(1)),
    detail: Number((content ? contentSame / content * 100 : 100).toFixed(1)),
    // 有内容的块占多少。几乎全是空白的页面，detail 只靠很少几块，不能单凭它判断。
    busy: Number((content / total * 100).toFixed(1)),
    regions: list.map(item => item.box),
    largest: Number(((list[0]?.size || 0) / total * 100).toFixed(1)),
    ...(filled ? {filled, cols} : {}),
  };
}

// 同一个页面的前后两张截图之间，变了的是哪一块：点开的下拉菜单、弹出来的对话框、展开的面板。
// 成片里这一块单独“弹”出来，而不是整张图换掉。两张图大部分要一样、变化要集中在一处，否则返回 null，画面照旧整张切换。
// 返回 {box: [x, y, w, h]（取值 0 到 1）, appears}。appears 为真表示这一块是“多出来”东西（菜单弹开），
// 为假表示东西没了或只是换了内容（菜单收起、选中了一项）。
export async function changedArea(before, after, w, h) {
  const {layout, regions: list, filled, cols} = await comparePage(before, after, w, h, {limit: 12, busyTiles: true});
  if (layout < 70 || !list.length) return null;
  const pad = 12;
  let [left, top, width, height] = list[0], right = left + width, bottom = top + height;
  // 挨得近的几块算在一起：菜单的投影、被点开的那个框的边线，以及菜单盖住的地方原本就是白底、量不出差别而断开的部分。
  // 上下叠着的（同一列）隔 24 像素以内算一块；左右并排的要几乎贴着才算，免得把旁边另一个输入框的变化也卷进来。
  for (const [x, y, bw, bh] of list.slice(1)) {
    const acrossX = Math.min(right, x + bw) - Math.max(left, x), acrossY = Math.min(bottom, y + bh) - Math.max(top, y);
    const stacked = acrossX > .5 * Math.min(right - left, bw) && acrossY >= -24, beside = acrossY > .5 * Math.min(bottom - top, bh) && acrossX >= -8;
    if (!stacked && !beside) continue;
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + bw); bottom = Math.max(bottom, y + bh);
  }
  left = Math.max(0, left - pad); top = Math.max(0, top - pad); right = Math.min(w, right + pad); bottom = Math.min(h, bottom + pad);
  const share = (right - left) * (bottom - top) / (w * h);
  if (share < .002 || share > .45) return null;
  let was = 0, now = 0;
  for (let cy = Math.floor(top / B); cy < Math.ceil(bottom / B); cy++) for (let cx = Math.floor(left / B); cx < Math.ceil(right / B); cx++) {
    was += filled[0][cy * cols + cx] || 0; now += filled[1][cy * cols + cx] || 0;
  }
  return {box: [left / w, top / h, (right - left) / w, (bottom - top) / h].map(value => Number(value.toFixed(4))), appears: now > was * 1.3 + 3};
}
