// 操作录屏：用户交来一段自己操作软件或网站的录屏，我们只要其中“每一步操作前后”的那些画面。
// 录屏只在用户自己的浏览器里读（recording-reader.js），不上传；挑出来的画面像截图一样进截图清单。
// 这里是纯算法，浏览器和测试共用：把一串缩小成灰度的画面分成一段段“画面没动”的时段，再从中挑画面。
// 声音完全不用。

export const CLIP_SECONDS = 180;
// 每隔多久看一眼，以及看的时候把画面缩到多宽。下面的像素阈值都是按这个宽度定的。
export const SAMPLE = .25;
export const ANALYSIS_WIDTH = 640;
// 一个像素的灰度差超过这么多才算变了：视频压缩的噪点在这以下。
const PIXEL = 28;
// 同一张画面解码两次，灰度最多差这么多。
const EXACT = 4;
// 鼠标箭头大小的变化不算画面变化。这个宽度下箭头大约 6×9 像素，挪一次是旧位置加新位置两小块。
const POINTER = 160;
// 一点一点累计起来的变化（打字）超过这么多，也算换了画面。
const DRIFT = POINTER * 2.5;
// 画面至少停这么久才算一步。更短的是过渡动画、加载中的一闪。
const STILL = 1;
// 连短的时段也先记着，画面太多要放宽标准、或太少要收紧时不用重读录屏。
const KEEP = .5;
// —— 一直在动的那一块 ——
// 很多教程录屏的角落里有主讲人的摄像头小窗，人一直在动，画面就永远“不静止”，一步也挑不出来。
// 所以读的时候留意：把画面分成小格，记着每格最近半分钟里有多少时间在动。
// 如果画面大半时间都停不下来，而且总是同一片格子在动，那一片就是小窗：从头再读一遍，判断画面停没停时不看它。
// 没有这种情况的录屏，读法和结果跟原来完全一样。
// 小格的边长，和 changeBox 用的是同一个。
const CELL = 16;
// 一格里变了这么多像素才算这格动了。
const ACTIVE = 4;
// 往回看多少秒；看够多少秒才下结论。按录屏里的时间算，不按看了几眼算：很多录屏在画面不动时不存画面。
const WINDOW = 30, EVIDENCE = 20;
// 短的录屏看不够 20 秒，读完时至少看了这么多秒也下结论。
const WARMUP = 3;
// 画面有这么大比例的时间停不下来，才去找是哪一块在捣乱。摄像头小窗几乎每一眼都在动；
// 作者自己在一块地方连着操作十几秒不算，所以门槛定得高。
const RESTLESS = .7;
// 这段时间里大部分时候都在动的格子是核；从核往外，挨着的、五分之一以上时间在动的也算（肩膀、手、小窗的边）。
// 已经算进来的格子，整整一个时段里动的时间不到十分之一才放出去。
const CORE = .65, EDGE = .2, LEAVE = .1;
// 连成片的格子少于这么多不算。
const SMALLEST = 6;
// 这一块最多占画面这么大。再大就不是小窗了（比如整屏在播视频），不该忽略。
const MOST = .45;
const RELAX = [STILL, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
const SCREEN = 60;

const VIDEO_NAME = /\.(?:mp4|m4v|mov|webm|mkv|avi|wmv|flv|ogv|3gp|ts|mpg|mpeg)$/i;
export const isClip = file => /^video\//i.test(file?.type || "") || (!file?.type && VIDEO_NAME.test(file?.name || ""));

// 1:09 这样的时间。
export function clock(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

// 分析时用的画面大小：宽度最多 640，保持长宽比。
export function analysisSize(width, height) {
  const w = Math.max(16, Math.min(ANALYSIS_WIDTH, Math.round(width)));
  return {w, h: Math.max(16, Math.round(height / width * w))};
}

// 画布读出来的 RGBA 转成灰度。
export function grayOf(rgba, out = new Uint8Array(rgba.length >> 2)) {
  for (let i = 0, k = 0; k < out.length; i += 4, k++) out[k] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

// 两张画面之间变了多少个像素。数到 stop 就不再数：只需要知道“是不是超过了”。
// ignore：不看的那一块（见 createPicker），{cells, cols, w, h}。
export function changed(a, b, stop = Infinity, ignore = null) {
  let n = 0;
  if (!ignore) {
    for (let k = 0; k < a.length; k++) {
      const d = a[k] - b[k];
      if ((d > PIXEL || d < -PIXEL) && ++n > stop) break;
    }
    return n;
  }
  const {cells, cols, w, h} = ignore;
  for (let y = 0, k = 0; y < h; y++) {
    const row = (y / CELL | 0) * cols;
    for (let x = 0; x < w; x++, k++) {
      if (cells[row + (x / CELL | 0)]) continue;
      const d = a[k] - b[k];
      if ((d > PIXEL || d < -PIXEL) && ++n > stop) return n;
    }
  }
  return n;
}

// 两张画面是不是同一张：没有一个像素差得比解码的细微抖动还多。比 changed 严得多，
// 颜色只变了一点点的地方（鼠标悬停的浅色高亮）也算不一样。读录屏时用它判断“这两张之间画面没动过”。
export function identical(a, b, ignore = null) {
  if (!ignore) {
    for (let k = 0; k < a.length; k++) { const d = a[k] - b[k]; if (d > EXACT || d < -EXACT) return false; }
    return true;
  }
  const {cells, cols, w, h} = ignore;
  for (let y = 0, k = 0; y < h; y++) {
    const row = (y / CELL | 0) * cols;
    for (let x = 0; x < w; x++, k++) {
      if (cells[row + (x / CELL | 0)]) continue;
      const d = a[k] - b[k];
      if (d > EXACT || d < -EXACT) return false;
    }
  }
  return true;
}

// 两块“不看的地方”合在一起：比较两个时段的画面时，任何一边不看的都不看。
export function both(a, b) {
  if (!a || !b || a === b) return a || b || null;
  const cells = new Uint8Array(a.cells.length);
  for (let i = 0; i < cells.length; i++) cells[i] = a.cells[i] | b.cells[i];
  return {...a, cells};
}

// 连成片的格子。from(i)：从哪些格子出发；through(i)：能不能长到这一格。返回一片一片的格子编号。
function patches(cols, rows, from, through) {
  const seen = new Uint8Array(cols * rows), found = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || !from(i)) continue;
    const patch = [i], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const cell = stack.pop(), cx = cell % cols, cy = cell / cols | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy, next = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[next] || !(from(next) || through(next))) continue;
        seen[next] = 1; patch.push(next); stack.push(next);
      }
    }
    found.push(patch);
  }
  return found;
}

// 不看的那一块在画面上的位置 [左, 上, 宽, 高]（0 到 1 的比例）：取最大的一片。没有就是 null。
export function ignoredBox(ignore) {
  if (!ignore) return null;
  const {cells, cols, w, h} = ignore, rows = cells.length / cols;
  const largest = patches(cols, rows, i => cells[i], () => false).sort((a, b) => b.length - a.length)[0];
  if (!largest) return null;
  let x0 = cols, y0 = rows, x1 = -1, y1 = -1;
  for (const cell of largest) {
    const cx = cell % cols, cy = cell / cols | 0;
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
  }
  const left = x0 * CELL, top = y0 * CELL, right = Math.min(w, (x1 + 1) * CELL), bottom = Math.min(h, (y1 + 1) * CELL);
  return [left / w, top / h, (right - left) / w, (bottom - top) / h].map(value => Number(value.toFixed(4)));
}

// 留意哪一块一直在动。kept 是已经认定的那一片格子（没有就是 null）。
function createWatch(w, h, kept) {
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), size = cols * rows;
  const score = new Float32Array(size), counts = new Uint16Array(size), past = [];
  let began = null, before = null, restless = 0, current = null;
  // 往外扩一圈，盖住小窗的边；太大就不算数。
  const widen = cells => {
    const wide = new Uint8Array(size);
    let area = 0;
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && cells[ny * cols + nx]) { on = 1; break; }
      }
      if (on) { wide[cy * cols + cx] = 1; area++; }
    }
    return area && area <= size * MOST ? {cells: wide, kept: cells, cols, w, h} : null;
  };
  if (kept) current = widen(kept);
  const span = () => Math.min(WINDOW, before - began);
  // 此刻该不看哪一块。least：至少看够多少秒才下结论。
  const settle = least => {
    const seconds = span();
    if (seconds < WARMUP) return;
    const share = i => score[i] / seconds, held = current?.kept;
    let cells = held;
    // 已经认定的格子里，整个时段都几乎不动的放出去。
    if (held && seconds >= WINDOW - 1e-6 && held.some((on, i) => on && share(i) < LEAVE)) cells = held.map((on, i) => on && share(i) >= LEAVE ? 1 : 0);
    // 画面大半时间停不下来：找总在动的那一片。已经认定的那一片也可以接着往外长。
    const hunting = seconds >= least && restless / seconds >= RESTLESS;
    if (hunting || cells) {
      const grown = patches(cols, rows, i => (cells && cells[i]) || (hunting && share(i) >= CORE), i => share(i) >= EDGE).filter(patch => patch.length >= SMALLEST);
      const next = new Uint8Array(size);
      for (const patch of grown) for (const cell of patch) next[cell] = 1;
      if (!cells || next.some((on, i) => on !== cells[i])) cells = next;
    }
    if (cells === held) return;
    const wider = cells.some(Boolean) ? widen(cells) : null;
    // 长得太大就保持原样。
    if (wider || !cells.some(Boolean)) current = wider;
  };
  return {
    start(time) { began = before = time; },
    // 看一眼：a 是上一张，b 是这一张，time 是这一张在录屏里的时间。
    look(a, b, time) {
      // 这一眼代表多长时间：隔得再久也只算半秒，那之前画面是停着的。
      const weight = Math.min(2 * SAMPLE, Math.max(0, time - before));
      before = time;
      counts.fill(0);
      for (let y = 0, k = 0; y < h; y++) {
        const row = (y / CELL | 0) * cols;
        for (let x = 0; x < w; x++, k++) {
          const d = a[k] - b[k];
          if (d > PIXEL || d < -PIXEL) counts[row + (x / CELL | 0)]++;
        }
      }
      const moved = [];
      for (let i = 0; i < size; i++) if (counts[i] >= ACTIVE) { moved.push(i); score[i] += weight; }
      const entry = {time, weight, moved, restless: 0};
      past.push(entry);
      while (past[0].time <= time - WINDOW) { const old = past.shift(); for (const i of old.moved) score[i] -= old.weight; restless -= old.restless; }
      return entry;
    },
    // 这一眼画面算不算动了（按当时不看的那一块来算）。
    mark(entry, moving) { if (moving) { entry.restless = entry.weight; restless += entry.weight; } settle(EVIDENCE); },
    // 录屏读完了：短的录屏看不够 20 秒，也下个结论。
    finish() { if (began !== null) settle(WARMUP); },
    get ignore() { return current; },
  };
}

// 边读边分段。push 一张画面和它在录屏里的时间；画面变了，上一段就结束。
// 一段的长度算到“下一张不一样的画面出现”为止，而不是算到这一段里最后看的那一眼：
// 很多录屏在画面不动时根本不存画面，两眼之间隔了好几秒，那几秒画面其实一直停着。
// w、h：画面的大小（分析用的那个大小）。给了就会留意“一直在动的那一块”。
// ignore：上一遍读出来的、该不看的那一块。第一遍不给；读的过程中 picker.overlay 一旦有值，
// 说明这段录屏有一块一直在动，应该带着它从头再读一遍（createPicker(w, h, overlay)）。
// 每一段带着它结束时不看的那一块（ignore，没有就是 null）。
export function createPicker(w, h, ignore = null) {
  const runs = [], watch = w > 0 && h > 0 ? createWatch(w, h, ignore?.kept) : null, again = !!ignore;
  let first = null, last = null, start = 0, at = 0, now = watch?.ignore ?? null;
  const close = until => {
    if (!last) return null;
    const run = {start, end: until, at, gray: last, ignore: now};
    if (until - start >= KEEP - 1e-6) { runs.push(run); return run; }
    return null;
  };
  return {
    // 返回刚刚结束、并且够长的那一段（没有就是 null），供界面边读边显示。
    push(gray, time) {
      let ended = null;
      const seen = last && watch ? watch.look(last, gray, time) : null;
      const moving = !!last && (changed(last, gray, POINTER, now) > POINTER || changed(first, gray, DRIFT, now) > DRIFT);
      if (moving) {
        ended = close(time);
        first = gray; start = time;
      } else if (!last) { first = gray; start = time; watch?.start(time); }
      last = gray; at = time;
      if (seen) { watch.mark(seen, moving); if (again) now = watch.ignore; }
      return ended && ended.end - ended.start >= STILL - 1e-6 ? ended : null;
    },
    // 录屏读完。seconds 是录屏总长：最后一段停到片尾。
    finish(seconds) {
      close(Math.max(seconds, at));
      last = first = null;
      watch?.finish();
      return runs;
    },
    get last() { return last; },
    // 此刻不看的那一块。
    get ignore() { return now; },
    // 第一遍读的时候发现的、一直在动的那一块：有值就该带着它重读。
    get overlay() { return again ? null : watch?.ignore ?? null; },
  };
}

// 留下停得够久的时段；挨着的两段如果最后其实是同一个画面（闪了一下、鼠标悬停提示），合成一段。
function stills(runs, least) {
  const kept = [];
  for (const run of runs) {
    if (run.end - run.start < least - 1e-6) continue;
    const before = kept.at(-1);
    if (before && changed(before.gray, run.gray, DRIFT, both(before.ignore, run.ignore)) <= DRIFT) { before.end = run.end; before.at = run.at; before.gray = run.gray; before.ignore = run.ignore; }
    else kept.push({...run});
  }
  return kept;
}

// 从分好的时段里挑画面，每段取它结束前的那一刻：这时画面已经稳定，鼠标正停在下一步要点的地方。
// 画面超过 limit 张时，逐步提高“至少停多久才算一步”，直到放得下；还放不下就留停得最久的那些。
// 返回 {frames: [{at, start, end, gray}], found: 按正常标准找到几张, relaxed: 有没有因为放不下而提高标准}
export function pickFrames(runs, limit = Infinity) {
  const normal = stills(runs, STILL);
  let frames = normal, over = null;
  for (const least of RELAX) {
    frames = least === STILL ? normal : stills(runs, least);
    if (frames.length <= limit) break;
    over = frames;
  }
  // 提高一档就少了太多（或者到头了还放不下）：从上一档里留停得最久的那些，把位置用满。
  if (over && frames.length !== limit) {
    const longest = new Set(over.slice().sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, Math.max(0, limit)));
    frames = over.filter(frame => longest.has(frame));
  }
  return {frames, found: normal.length, relaxed: frames.length < normal.length};
}

// 两张画面之间变了哪一块，返回 [左, 上, 宽, 高]（0 到 1 的比例）；除了鼠标挪了一下什么都没变就返回 null。
// 把画面分成小格，变了的格子连成片，取最大的一片和跟它差不多大的几片。
// 这样鼠标从一处挪到另一处留下的两小块，不会把框撑成半个屏幕。
// ignore：不看的那一块（摄像头小窗之类），那里的变化不算。
export function changeBox(a, b, w, h, ignore = null) {
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), cells = new Uint16Array(cols * rows);
  let total = 0;
  for (let y = 0, k = 0; y < h; y++) {
    const row = (y / CELL | 0) * cols;
    for (let x = 0; x < w; x++, k++) {
      const d = a[k] - b[k];
      if ((d > PIXEL || d < -PIXEL) && !ignore?.cells[row + (x / CELL | 0)]) { cells[row + (x / CELL | 0)]++; total++; }
    }
  }
  if (total <= POINTER) return null;
  const group = new Int32Array(cols * rows).fill(-1), groups = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] < 4 || group[i] >= 0) continue;
    const found = {n: 0, x0: cols, y0: rows, x1: -1, y1: -1}, stack = [i];
    group[i] = groups.length;
    while (stack.length) {
      const cell = stack.pop(), cx = cell % cols, cy = cell / cols | 0;
      found.n += cells[cell];
      if (cx < found.x0) found.x0 = cx; if (cx > found.x1) found.x1 = cx;
      if (cy < found.y0) found.y0 = cy; if (cy > found.y1) found.y1 = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy, next = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || group[next] >= 0 || cells[next] < 4) continue;
        group[next] = groups.length;
        stack.push(next);
      }
    }
    groups.push(found);
  }
  if (!groups.length) return null;
  const largest = Math.max(...groups.map(found => found.n));
  // 小到只有鼠标箭头那么大的片不算；其余的，够最大那片四分之一的才算数。
  const real = groups.filter(found => found.n >= Math.max(POINTER / 2, largest / 4));
  if (!real.length) return null;
  const x0 = Math.min(...real.map(found => found.x0)) * CELL, y0 = Math.min(...real.map(found => found.y0)) * CELL;
  const x1 = Math.min(w, (Math.max(...real.map(found => found.x1)) + 1) * CELL), y1 = Math.min(h, (Math.max(...real.map(found => found.y1)) + 1) * CELL);
  return [x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h].map(value => Number(value.toFixed(4)));
}

// 用哪个速度读一段录屏最省时间，返回 rates 里的第几个。
// 读的时候每一格都要拿到“那一刻真正显示的画面”。播得快，画面不动的地方过得快，但浏览器跳过的画面多，
// 正在变的地方每一格都得回头定位去看；播得慢，一张不漏，几乎不用回头。回头定位一次要多久因录屏而异，大尺寸的很慢。
// rates 里的 0 表示不播，直接一格一格定位：画面几乎一直在变、定位又便宜的录屏，快进是白费的。
// frame：一张画面显示多久（秒，0 表示不知道，这时没法确认“中间没有漏”）；cost：回头定位一次要多久（秒）；
// moving：有多大比例的格子前后画面不一样。
export function readingRate(rates, frame, cost, moving) {
  let best = 0, least = Infinity;
  for (const [i, rate] of rates.entries()) {
    // 屏幕一秒显示 60 张：这个速度下，录屏的画面有多大比例能交到我们手上。
    const shown = frame && rate ? SCREEN * frame / rate : 0;
    // 正在变的格子里，有多大比例不用回头就能确定。
    const certain = shown >= .95 ? (rate === 1 ? .97 : .85) : shown >= .45 ? .12 : 0;
    const total = rate ? 1 / rate + cost * moving * (1 - certain) / SAMPLE : cost / SAMPLE;
    if (total < least - 1e-9) { least = total; best = i; }
  }
  return best;
}

// 录屏文件名 → 画面的名字：新建合同.mp4 在 1:09 的画面叫「新建合同 1:09」。
export function frameName(clipName, seconds) {
  return ((clipName || "").replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 100) || "recording") + " " + clock(seconds);
}
