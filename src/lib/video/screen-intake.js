// 把用户交来的东西（选的文件、拖进来的文件夹、压缩包、剪贴板）摊平成一份文件清单，
// 再分成“截图”“文档”“录屏”三类。只在浏览器里运行，任何内容都不离开用户电脑。
import {SCREEN_TYPES} from "./screens.js";
import {isClip} from "./recording.js";
import {manuscriptTypes} from "./manuscript-import.js";

const FILE_LIMIT = 400;
const ZIP_LIMIT = 300 * 1024 * 1024;
const IMAGE_LIMIT = 50 * 1024 * 1024;
const types = {png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp"};
const extension = name => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";
const documents = new Set(manuscriptTypes.split(",").map(type => type.slice(1)));
const hidden = path => path.split("/").some(part => part.startsWith(".") || part === "__MACOSX");

export const isScreen = file => SCREEN_TYPES.includes(file.type) || (!file.type && !!types[extension(file.name)]);

// Markdown 优先。有些编辑器只把图放在剪贴板的 HTML 中。用不挂到页面上的 template
// 读取文字和图片地址，绝不渲染原 HTML。两份正文不一致时仍走浏览器的纯文本粘贴。
export function pastedArticleText(clipboard) {
  const plain = clipboard?.getData("text/plain") || "";
  if (!plain.trim() || /!\[|<img\b/i.test(plain)) return plain;
  const html = clipboard.getData("text/html");
  if (!html || html.length > 2 * 1024 * 1024 || !/<img\b/i.test(html)) return plain;
  const template = document.createElement("template");
  template.innerHTML = html;
  const article = template.content;
  article.querySelectorAll('script,style,noscript,iframe,object,svg,[hidden],[aria-hidden="true"]').forEach(node => node.remove());
  for (const node of article.querySelectorAll("[style]")) {
    if (node.style.display === "none" || node.style.visibility === "hidden" || node.style.opacity === "0") node.remove();
  }
  const compact = text => text.replace(/\s/g, "");
  if (compact(article.textContent) !== compact(plain)) return plain;
  let count = 0;
  for (const image of article.querySelectorAll("img")) {
    if (image.closest("pre,code,table,button,nav") || image.getAttribute("role") === "presentation") continue;
    const small = ["width", "height"].some(key => {
      const value = image.getAttribute(key) || image.style[key];
      return /^\d+(?:px)?$/.test(value) && parseInt(value, 10) < 32;
    });
    const src = image.getAttribute("src")?.trim();
    if (small || !/^(?:https?:)?\/\/[^\s<>"']+$/i.test(src || "")) continue;
    const alt = (image.getAttribute("alt") || "").replace(/[[\]\r\n]/g, " ").slice(0, 80);
    image.replaceWith("\n![" + alt + "](<" + src + ">)\n");
    count++;
  }
  if (!count) return plain;
  for (const node of article.querySelectorAll("p,div,br,li,section,blockquote,figcaption,h1,h2,h3,h4,h5,h6")) {
    const heading = /^h[1-6]$/.test(node.localName) ? "#".repeat(Number(node.localName[1])) + " " : "";
    node.before("\n" + heading);
    node.after("\n");
  }
  return article.textContent;
}

function readEntries(reader) {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}
async function walk(entry, path, out) {
  if (out.length >= FILE_LIMIT) return;
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    out.push({file, path: path + entry.name});
    return;
  }
  if (!entry.isDirectory) return;
  const reader = entry.createReader();
  // 浏览器一次最多给 100 项，要读到空为止。
  for (;;) {
    const batch = await readEntries(reader);
    if (!batch.length) break;
    for (const child of batch) await walk(child, path + entry.name + "/", out);
  }
}

// 拖拽事件里的条目只在事件处理期间有效，必须同步取走，之后才能慢慢读。
export function grab(source) {
  if (Array.isArray(source?.entries)) return source;
  if (Array.isArray(source)) return source.map(file => file.file ? file : {file, path: file.webkitRelativePath || file.name});
  const items = source.items ? [...source.items].filter(item => item.kind === "file") : [];
  const entries = items.map(item => item.webkitGetAsEntry?.() || null);
  if (entries.some(entry => entry?.isDirectory)) return {entries, files: items.map(item => item.getAsFile())};
  return [...(source.files || source)].map(file => ({file, path: file.webkitRelativePath || file.name}));
}

async function unzip(file, out) {
  const {default: JSZip} = await import("jszip");
  const zip = await JSZip.loadAsync(file);
  let total = 0;
  const names = Object.keys(zip.files).filter(name => !zip.files[name].dir && !hidden(name)).sort();
  for (const name of names) {
    if (out.length >= FILE_LIMIT) break;
    const ext = extension(name);
    if (!types[ext] && !documents.has(ext)) continue;
    // 以真正解压出来的字节数为准，压缩包里写的大小不可信。
    const bytes = await zip.files[name].async("uint8array");
    total += bytes.byteLength;
    if (total > ZIP_LIMIT) throw new Error("archive");
    if (bytes.byteLength > IMAGE_LIMIT) continue;
    out.push({file: new File([bytes], name.slice(name.lastIndexOf("/") + 1), {type: types[ext] || "text/plain"}), path: name});
  }
}

// 返回 {images, documents, clips, skipped}。三样都是 [{file, path}]。录屏只认直接交来的，压缩包里的不取。
export async function collect(source) {
  const grabbed = grab(source);
  let list = [];
  if (Array.isArray(grabbed)) list = grabbed;
  else {
    for (let i = 0; i < grabbed.entries.length; i++) {
      const entry = grabbed.entries[i];
      if (entry) await walk(entry, "", list);
      else if (grabbed.files[i]) list.push({file: grabbed.files[i], path: grabbed.files[i].name});
    }
  }
  const flat = [];
  for (const item of list) {
    if (extension(item.file.name) === "zip") {
      if (item.file.size > ZIP_LIMIT) throw new Error("archive");
      try { await unzip(item.file, flat); }
      catch (error) { throw new Error(error.message === "archive" ? "archive" : "zip"); }
    } else flat.push(item);
  }
  const images = [], docs = [], clips = [];
  let skipped = 0;
  for (const item of flat.slice(0, FILE_LIMIT)) {
    if (hidden(item.path)) continue;
    if (isScreen(item.file)) {
      if (item.file.size > IMAGE_LIMIT || !item.file.size) { skipped++; continue; }
      const type = item.file.type || types[extension(item.file.name)];
      images.push(item.file.type ? item : {...item, file: new File([item.file], item.file.name, {type})});
    } else if (documents.has(extension(item.file.name))) docs.push(item);
    else if (isClip(item.file) && item.file.size) clips.push(item);
    else skipped++;
  }
  // 文件名里的数字按大小排：step2 在 step10 前面。
  const order = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});
  images.sort((a, b) => order.compare(a.path, b.path));
  return {images, documents: docs, clips, skipped};
}

// 文档里直接嵌着的图片（data:image/png;base64,…）还原成文件。
export function embeddedImage(ref, name) {
  const match = ref.match(/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/i);
  if (!match) return null;
  try {
    const text = atob(match[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    const type = match[1].toLowerCase();
    return new File([bytes], `${name}.${type === "image/jpeg" ? "jpg" : type.slice(6)}`, {type});
  } catch { return null; }
}
