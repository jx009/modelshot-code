// 一处图片引用的几种写法：Markdown、引用式、Obsidian、HTML。
export const articleImage = /!\[([^\]]*)\]\(\s*(?:<([^>]+)>|((?:data:[^)\s]+)|(?:[^()\s]|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)|!\[([^\]]*)\]\[([^\]]*)\]|!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|<img\b[^>]*>/gi;

// 有的编辑器把整篇 Markdown 又转义了一层。只还原文章里的标记和链接，
// 普通网页链接只留下可读文字，不作为截图，也不把网址带进旁白和图片定位信息。
function clipboardMarkdown(block, escaped) {
  if (escaped) {
    block = block.replace(/\\$/gm, "").replace(/^\\(?=#{1,6}[ \t])/gm, "").replace(/\\\*/g, "*")
      .replace(/\]\\?\((https?\\?:\/\/[^)\s]+)\)/gi, (_, url) => "](" + url.replace(/\\$/, "").replace(/\\([:./_?&=#-])/g, "$1") + ")");
  }
  return block.replace(/(!?)\[([^[\]\n]+)\]\(\s*<?https?:\/\/(?:[^()<>\s]|\([^()\s]*\))+>?(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/gi,
    (link, image, label) => image ? link : label);
}

// 提取截图、整理旁白都跳过代码示例。奇数段是原样保留的行内代码和代码块。
export function articleBlocks(source, clipboard) {
  const escaped = clipboard && (source.includes("]\\(") || /https?\\:\/\//i.test(source) || /^\\#{1,6}[ \t]|\\\*\\\*/m.test(source));
  const blocks = source.split(/(^[ ]{0,3}(?:```|~~~)[^\n]*\n[\s\S]*?^[ ]{0,3}(?:```|~~~)[ \t]*$|`+[^`\n]+`+)/m);
  return clipboard ? blocks.map((block, i) => i % 2 ? block : clipboardMarkdown(block, escaped)) : blocks;
}

// 有些编辑器只复制了图片占位符。只认常见的固定名称和编号，保留 [注意]、[图片设置]、[1] 等原文。
const placeholder = /!?\\?[[【［][ \t]*(?:图片(?:加载失败)?|圖片|image|img)(?:[ \t_-]*\d+)?(?:\.(?:png|jpe?g|webp|gif))?[ \t]*\\?[\]】］](?:\([ \t]*\))?|!\[[^\]\r\n]*\]\([ \t]*\)|!\[[ \t]*\]/gi;
// 网址紧挨中文时，保留后面的汉字和标点。剪贴板有时会在链接末尾多复制一个右括号。
const address = /(?:https?\\?:\/\/|www\.)[a-z0-9](?:[a-z0-9._~:/?#@!$&%+=\\-]|\([a-z0-9._~-]+\))*/gi;

// 用剪贴板的对象替代符留住边界，避免把占位符后面的英文一起当成网址删掉。
function removeObjects(block) {
  return block
    .replace(/\(\uFFFC\)|（\uFFFC）|<\uFFFC>|\[\uFFFC\]|\uFFFC\){2,}/g, "\uFFFC")
    .replace(/(^|\r?\n)(?:[ \t]*(?:\uFFFC[ \t]*)+(?:\r?\n|$))+/g, (run, newline, at, source) => {
      const next = source[at + run.length];
      if (!next || (source[at - 1] === "\n" && /[\r\n]/.test(next))) return "";
      return newline;
    })
    .replace(/[ \t]?(?:\uFFFC[ \t]?)+/g, (run, at, line) => {
      const before = line[at - 1], after = line[at + run.length];
      if (!before || !after || /\s/.test(before) || /[\s，。！？、；：,.!?]/.test(after)) return "";
      return /[ \t]/.test(run) ? " " : "";
    });
}

// 只在导入或切换到逐字照稿时整理一次。编辑、锁定、确认和配音始终使用同一份可见正文。
export function readingCopy(raw) {
  let placeholders = 0;
  const text = articleBlocks(raw, true).map((block, i) => {
    if (i % 2) return block;
    // 带定义的引用图在导入时已经取走。缺少定义时，紧随其后的方括号可能是正文。
    const withoutImages = block
      .replace(articleImage, (tag, _alt, _url, _ref, _label, id) => id === undefined ? "\uFFFC" : tag)
      .replace(placeholder, "\uFFFC");
    placeholders += withoutImages.match(/\uFFFC/g)?.length || 0;
    const copy = withoutImages
      .replace(address, url => "\uFFFC" + (url.match(/[.!?]+$/)?.[0] || ""))
      .replace(/^[ \t]{0,3}\\?#{1,6}[ \t]+/gm, "")
      .replace(/\*\*([^*\s](?:[^*\r\n]*[^*\s])?)\*\*/g, "$1");
    return copy.includes("\uFFFC") ? removeObjects(copy) : copy;
  }).join("");
  if (text === raw) return {text, cleanup: null};
  return {text: text.trim() ? text : "", cleanup: {original: raw, placeholders}};
}
