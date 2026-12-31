// 操作截图：用户随文稿交上来的真实界面截图。
// 这里只有纯逻辑，输入框、服务端和测试共用：从文档里找出图片、把补传的文件对上号、维护截图清单。
// 截图在文稿里的位置不靠往正文里插记号，而是记下它前后的一小段原文，
// 这样正文保持干净，旁白流程完全不受影响，用户改了别处的字也不会错位。

export const SCREEN_LIMIT = 30;
export const SCREEN_TYPES = ["image/png", "image/jpeg", "image/webp"];
const IMAGE_NAME = /\.(?:png|jpe?g|webp)$/i;
const OTHER_MEDIA = /\.(?:gif|bmp|svg|tiff?|heic|avif|ico|mp4|mov|webm|pdf)$/i;
const QUOTE = 40;

const squeeze = text => text.replace(/\s+/g, " ").trim();
// 给模型看的上下文不需要 Markdown 记号。
const plain = text => squeeze(text.replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`~|]+/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"));

function decoded(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

// 引用地址 → 归一化的相对路径（小写、正斜杠、去掉 ./ 和查询串），用来和补传的文件对号。
export function screenPath(ref) {
  return decoded(String(ref).replace(/^file:\/+/i, "").replace(/[?#].*$/, "")).replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "").toLowerCase();
}
export function screenName(ref) {
  const path = decoded(String(ref).replace(/[?#].*$/, "")).replace(/\\/g, "/");
  return path.slice(path.lastIndexOf("/") + 1).slice(0, 120);
}

function classify(ref) {
  if (/^data:/i.test(ref)) return /^data:image\/(?:png|jpeg|webp);base64,/i.test(ref) ? "data" : "other";
  const remote = /^(?:https?:)?\/\//i.test(ref);
  const path = ref.replace(/[?#].*$/, "");
  if (OTHER_MEDIA.test(path)) return "other";
  if (remote) return "remote";
  return IMAGE_NAME.test(path) ? "local" : "other";
}

// 一处图片引用的几种写法：Markdown、引用式、Obsidian、HTML。
const IMAGE = /!\[([^\]]*)\]\(\s*(?:<([^>]+)>|((?:data:[^)\s]+)|(?:[^()\s]|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)|!\[([^\]]*)\]\[([^\]]*)\]|!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|<img\b[^>]*>/gi;
const attribute = (tag, name) => {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? match[1] ?? match[2] ?? match[3] ?? "" : "";
};

// 从 Markdown 文档里取出图片引用，返回去掉图片后的正文和按出现顺序排列的图片。
// 每张图记下：引用地址、来源种类、图注、所在小节、前后文，以及用于定位的前后各一小段原文。
export function readDocumentImages(raw) {
  const source = String(raw).replace(/\r\n?/g, "\n");
  const definitions = new Map();
  for (const match of source.matchAll(/^[ ]{0,3}\[([^\]]+)\]:[ \t]*<?(\S+?)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gm)) {
    definitions.set(match[1].trim().toLowerCase(), match[2]);
  }
  const used = new Set();
  const found = [];
  let clean = "", skipped = 0;
  // 代码块里的 ![]() 是示例，不是图片。
  const blocks = source.split(/(^[ ]{0,3}(?:```|~~~)[^\n]*\n[\s\S]*?^[ ]{0,3}(?:```|~~~)[ \t]*$)/m);
  blocks.forEach((block, index) => {
    if (index % 2) { clean += block; return; }
    let cursor = 0;
    for (const match of block.matchAll(IMAGE)) {
      let ref, alt = "";
      if (match[0][0] === "<") { ref = attribute(match[0], "src"); alt = attribute(match[0], "alt"); }
      else if (match[5] !== undefined) {
        alt = match[4];
        const id = (match[5] || match[4]).trim().toLowerCase();
        ref = definitions.get(id);
        if (ref) used.add(id);
      } else if (match[6] !== undefined) ref = match[6].trim();
      else { alt = match[1]; ref = match[2] ?? match[3]; }
      if (!ref) continue;
      let start = match.index, end = start + match[0].length;
      // [![图](a.png)](链接) 这种带链接的图，连外层链接一起拿掉。
      const wrap = block.slice(end).match(/^\]\((?:[^()\s]|\([^()\s]*\))*\)/);
      if (wrap && block[start - 1] === "[") { start--; end += wrap[0].length; }
      clean += block.slice(cursor, start);
      cursor = end;
      const kind = classify(ref.trim());
      if (kind === "other") { skipped++; continue; }
      found.push({ ref: ref.trim(), kind, alt: squeeze(alt).slice(0, 80), at: clean.length });
    }
    clean += block.slice(cursor);
  });
  // 只被图片用过的引用定义行不再有意义。
  if (used.size) {
    const marks = found.map(image => image.at);
    clean = clean.replace(/^[ ]{0,3}\[([^\]]+)\]:[^\n]*\n?/gm, (line, id, offset) => {
      if (!used.has(id.trim().toLowerCase())) return line;
      found.forEach((image, i) => { if (marks[i] > offset) image.at -= line.length; });
      return "";
    });
  }
  const seen = new Map();
  const images = [];
  for (const image of found) {
    const key = image.kind === "local" ? screenPath(image.ref) : image.ref;
    if (seen.has(key)) continue;
    seen.set(key, true);
    const before = clean.slice(0, image.at), after = clean.slice(image.at);
    const heading = [...before.matchAll(/^#{1,6}[ \t]+(.+)$/gm)].at(-1)?.[1] || "";
    images.push({
      ref: image.ref, kind: image.kind, alt: image.alt,
      name: image.kind === "data" ? "" : screenName(image.ref),
      heading: plain(heading).slice(0, 80),
      before: plain(before.slice(-400)).slice(-140),
      after: plain(after.slice(0, 240)).slice(0, 80),
      prefix: squeeze(before.slice(-160)).slice(-QUOTE),
      suffix: squeeze(after.slice(0, 160)).slice(0, QUOTE),
    });
  }
  const dropped = Math.max(0, images.length - SCREEN_LIMIT);
  return { text: clean.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim(), images: images.slice(0, SCREEN_LIMIT), skipped, dropped };
}

// 把用户补传的文件对到文档引用的图片上。files 的每一项要有 name，可以有 path（文件夹或压缩包里的相对路径）。
// 先按路径结尾对，再按文件名对；一个文件只对一处。返回和 images 等长的数组，没对上的是 null。
export function matchFiles(images, files) {
  const pool = files.map(file => ({ file, path: screenPath(file.path || file.name), name: screenName(file.path || file.name).toLowerCase(), taken: false }));
  const take = test => { const hit = pool.find(entry => !entry.taken && test(entry)); if (hit) hit.taken = true; return hit?.file || null; };
  const wanted = images.map(image => image.kind === "local" ? screenPath(image.ref) : null);
  const result = wanted.map(path => path && take(entry => entry.path === path || entry.path.endsWith("/" + path)));
  return result.map((file, i) => file || !wanted[i] ? file : take(entry => entry.name === screenName(wanted[i])));
}

// —— 截图清单 ——
// 每项：{key, name, status, id?, file?, ref?, origin: "paste"|"file"|"doc"|"clip", ...文档里的定位信息}
// 从操作录屏里挑出来的画面（origin 是 clip）多三样：clip 是哪一段录屏、at 是录屏里的第几秒、
// change 是它和上一张画面相比变了的那一块。它们和截图排在同一份清单里，之后的流程完全一样。
// status：queued 等待上传（没登录时停在这里）、uploading 上传中、fetching 服务器正在取网络图片、
//         ready 已就绪、failed 上传失败可重试、missing 文档引用了但还没拿到文件
// 清单里的顺序就是截图的编号，也是没有任何文字线索时默认的讲解顺序。

export function trayAdd(items, additions) {
  const room = Math.max(0, SCREEN_LIMIT - items.length);
  return { items: [...items, ...additions.slice(0, room)], refused: Math.max(0, additions.length - room) };
}
export const trayPatch = (items, key, patch) => items.map(item => item.key === key ? { ...item, ...patch } : item);
export const trayRemove = (items, key) => items.filter(item => item.key !== key);
export function trayMove(items, key, to) {
  const from = items.findIndex(item => item.key === key);
  if (from < 0) return items;
  const target = Math.min(items.length - 1, Math.max(0, to));
  if (target === from) return items;
  const next = items.slice();
  next.splice(target, 0, ...next.splice(from, 1));
  return next;
}
// 文档里缺的图，用后来拖进来的文件按名字补上。返回每个被用掉的文件对应的清单项 key。
export function trayFill(items, files) {
  const missing = items.filter(item => item.status === "missing" && item.ref);
  const matched = matchFiles(missing.map(item => ({ ref: item.ref, kind: "local" })), files);
  const filled = new Map();
  missing.forEach((item, i) => { if (matched[i]) filled.set(matched[i], item.key); });
  return filled;
}
export const trayBusy = items => items.some(item => ["queued", "uploading", "fetching"].includes(item.status));
export const trayFailed = items => items.filter(item => item.status === "failed");
export const trayMissing = items => items.filter(item => item.status === "missing");

// 一次性收下一批东西：files 是这次交来的图片 [{key, name, path, file}]，
// images 是这次导入的文档里的图片（readDocumentImages 的结果，带 key；嵌在文档里的图已带 file）。
// 顺序：先补上清单里原来缺的图，再放文档里的图（保持文章顺序），最后放剩下的散图。
export function trayReceive(items, {files = [], images = [], origin = "file"}) {
  const free = files.slice();
  const take = entry => { free.splice(free.indexOf(entry), 1); return entry; };
  let next = items;
  for (const [entry, key] of trayFill(items, free)) next = trayPatch(next, key, {status: "queued", file: take(entry).file});
  const matched = matchFiles(images, free);
  const additions = images.map((image, i) => {
    const base = {key: image.key, origin: "doc", name: image.name || image.alt || "", alt: image.alt, heading: image.heading,
      before: image.before, after: image.after, prefix: image.prefix, suffix: image.suffix};
    if (image.file) return {...base, name: image.file.name, status: "queued", file: image.file};
    if (image.kind === "remote") return {...base, status: "fetching", ref: image.ref};
    if (matched[i]) return {...base, status: "queued", file: take(matched[i]).file};
    return {...base, status: "missing", ref: image.ref};
  });
  for (const entry of free) additions.push({key: entry.key, origin, name: entry.name, status: "queued", file: entry.file});
  const result = trayAdd(next, additions);
  return {items: result.items, refused: result.refused, filled: files.length - free.length - matched.filter(Boolean).length};
}
// 一段录屏挑出来的画面，按时间顺序接在清单后面。放不下的不加。
export function trayFrames(items, clip, frames) {
  return trayAdd(items, frames.map(frame => ({key: frame.key, origin: "clip", clip, at: frame.at, change: frame.change || null, cam: frame.cam || null,
    name: frame.file.name, status: "queued", file: frame.file})));
}
// 作者自己从录屏里补的一张画面：插到同一段录屏里、时间在它前面的那张后面。
export function trayInsertFrame(items, clip, frame) {
  if (items.length >= SCREEN_LIMIT) return items;
  const item = {key: frame.key, origin: "clip", clip, at: frame.at, change: null, name: frame.file.name, status: "queued", file: frame.file};
  const own = items.map((entry, i) => entry.clip === clip ? i : -1).filter(i => i >= 0);
  const earlier = own.filter(i => items[i].at <= frame.at);
  const at = earlier.length ? earlier.at(-1) + 1 : own.length ? own[0] : items.length;
  return [...items.slice(0, at), item, ...items.slice(at)];
}
export const trayClipFrames = (items, clip) => items.filter(item => item.clip === clip);

export const trayReady = items => items.filter(item => item.status === "ready" && item.id);
// 提交给服务端的内容：只带已上传好的截图，以及帮助配图的文字线索。
// 录屏画面带上它是第几段录屏的第几秒、和上一张比变了哪一块（千分比），服务端靠这些认出每一步做了什么。
export function trayRequest(items) {
  const clips = [];
  const box = value => Array.isArray(value) && value.length === 4 ? value.map(part => Math.round(Math.min(1, Math.max(0, part)) * 1000)) : null;
  return trayReady(items).map(({ id, name, alt, heading, before, after, prefix, suffix, clip, at, change, cam }) => {
    const row = { id, name: (name || "").slice(0, 120) };
    for (const [field, value, limit] of [["alt", alt, 80], ["heading", heading, 80], ["before", before, 140], ["after", after, 80], ["prefix", prefix, QUOTE], ["suffix", suffix, QUOTE]]) {
      if (value) row[field] = value.slice(0, limit);
    }
    if (clip && Number.isFinite(at)) {
      if (!clips.includes(clip)) clips.push(clip);
      row.clip = clips.indexOf(clip) + 1;
      row.at = Number(Math.max(0, at).toFixed(2));
      if (box(change)) row.change = box(change);
      // 画面里一直在动、读录屏时没看的那一块（多半是主讲人的摄像头小窗）。
      if (box(cam)) row.cam = box(cam);
    }
    return row;
  });
}
