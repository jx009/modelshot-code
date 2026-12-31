// 模型重画的页面要先过这一关才会保存：只留安全的标签和属性，样式不能带外部地址、动画或跳出自己范围的写法。
// 通不过就把原因告诉模型重写，而不是悄悄删改——删掉一个标签，页面可能就散了。
import {parseFragment, serialize} from "parse5";
import {PAGE_LIMITS} from "../../video/page-layer.js";

const HTML = new Set(("div span p header footer main section article aside nav a button strong b em i u s small br hr h1 h2 h3 h4 h5 h6 ul ol li dl dt dd " +
  "figure figcaption blockquote sub sup pre code time label table thead tbody tfoot tr th td colgroup col caption").split(" "));
const SVG = new Set("svg g path rect circle ellipse line polygon polyline text tspan title".split(" "));
const ATTRS = new Set(("class id style data-c colspan rowspan viewBox xmlns d x y x1 y1 x2 y2 cx cy r rx ry width height points fill stroke stroke-width stroke-linecap stroke-linejoin " +
  "stroke-dasharray stroke-opacity fill-opacity fill-rule clip-rule opacity transform text-anchor dominant-baseline font-size font-weight font-family preserveAspectRatio").split(" ").map(name => name.toLowerCase()));
const unsafe = value => /url\s*\(|[@\\]|expression\s*\(|javascript:|https?:|data:|image-set\s*\(|<\/|<!--|-->/i.test(value);
const moving = value => /(?:^|[;{\s])(?:-webkit-)?(?:animation|transition)(?:-[\w-]+)?\s*:/i.test(value);
export class PageError extends Error {}
const fail = message => { throw new PageError(message); };

// 模型可以用 id 写样式，但保存时统一加前缀，免得和播放器自己的元素（镜头、鼠标、高亮框）重名。
const ID = "x-";
function cleanCss(css, ids) {
  if (typeof css !== "string") fail("Return css as a string.");
  if (css.length > PAGE_LIMITS.css) fail(`css is ${css.length} characters. Keep it within ${PAGE_LIMITS.css}: reuse classes instead of repeating declarations.`);
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (unsafe(bare)) fail("css may not use url(), @ rules, escapes or external addresses. Use plain declarations, CSS gradients and inline SVG.");
  if (moving(bare)) fail("css may not use animation or transition. The page is a still picture.");
  if (/:host|::slotted|::part|:root\b|(?:^|[\s,}])(?:html|body)\b/i.test(bare)) fail("Style .screen and your own classes. html, body and :root are not part of the page.");
  // 样式会被整体包进这一页的类名里，所以括号必须自己配平，不能提前收尾。
  let depth = 0;
  for (const char of bare.replace(/"[^"\n]*"|'[^'\n]*'/g, "")) {
    if (char === "{") depth++;
    if (char === "}" && --depth < 0) fail("css has an unmatched closing brace.");
  }
  if (depth) fail("css has an unclosed block.");
  if (/["'][^"'\n]*[{}][^"'\n]*["']/.test(bare)) fail("Do not put braces inside CSS strings.");
  return bare.trim().replace(/#([A-Za-z][\w-]*)/g, (all, name) => ids.has(name) ? "#" + ID + name : all);
}

function cleanHtml(html) {
  if (typeof html !== "string" || !html.trim()) fail("Return the page markup in html.");
  if (html.length > PAGE_LIMITS.html) fail(`html is ${html.length} characters. Keep it within ${PAGE_LIMITS.html}: move repeated inline styles into classes, and use crops for dense decorative areas.`);
  const root = parseFragment(html);
  let nodes = 0;
  const controls = new Set(), ids = new Set();
  const walk = (node, depth) => {
    if (depth > 48) fail("The markup is nested too deeply.");
    node.childNodes = (node.childNodes || []).filter(child => child.nodeName !== "#comment" && child.nodeName !== "#documentType");
    for (const child of node.childNodes) {
      if (!child.tagName) continue;
      if (++nodes > PAGE_LIMITS.nodes) fail(`Too many elements. Keep the page within ${PAGE_LIMITS.nodes} elements and use crops for dense areas.`);
      const svg = child.namespaceURI === "http://www.w3.org/2000/svg";
      if (!(svg ? SVG : HTML).has(child.tagName)) {
        fail(`<${child.tagName}> is not available. Draw controls with div and span, icons with inline svg shapes, and use a crop for pictures.`);
      }
      child.attrs = child.attrs.filter(attr => {
        const name = attr.name.toLowerCase();
        if (attr.prefix || !ATTRS.has(name)) return false;
        if (name === "id") {
          if (!/^[A-Za-z][\w-]{0,40}$/.test(attr.value)) return false;
          // 像颜色的名字（#add、#face）在样式里分不清是 id 还是颜色。
          if (/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(attr.value)) fail(`Rename id="${attr.value}": it reads as a hex colour.`);
          if (ids.has(attr.value)) fail(`id="${attr.value}" appears twice. Use a class for repeated elements.`);
          ids.add(attr.value);
          attr.value = ID + attr.value;
          return true;
        }
        if (name === "data-c") {
          if (!/^[1-9]\d{0,2}$/.test(attr.value)) return false;
          if (controls.has(attr.value)) fail(`data-c="${attr.value}" appears twice. Mark each control once.`);
          controls.add(attr.value);
          return true;
        }
        if (unsafe(attr.value)) fail(`The ${name} attribute may not use url(), escapes or external addresses.`);
        if (name === "style" && moving(attr.value)) fail("Inline styles may not use animation or transition.");
        return true;
      });
      walk(child, depth + 1);
    }
  };
  walk(root, 0);
  if (!nodes) fail("The page is empty.");
  return {html: serialize(root), controls: [...controls].map(Number), ids};
}

// 窗口：页面里的整数像素矩形，必须落在页面内，不能小到看不见。
function cleanCrops(crops, w, h) {
  if (crops == null) return [];
  if (!Array.isArray(crops)) fail("Return crops as an array of [x, y, width, height].");
  if (crops.length > PAGE_LIMITS.crops) fail(`At most ${PAGE_LIMITS.crops} crops. Merge neighbouring pictures into one crop.`);
  return crops.map(box => {
    if (!Array.isArray(box) || box.length !== 4 || box.some(value => typeof value !== "number" || !Number.isFinite(value))) fail("Each crop is [x, y, width, height] in page pixels.");
    const x = Math.max(0, Math.round(box[0])), y = Math.max(0, Math.round(box[1]));
    const width = Math.min(w, Math.round(box[0] + box[2])) - x, height = Math.min(h, Math.round(box[1] + box[3])) - y;
    if (width < 2 || height < 2) fail(`Crop [${box.join(", ")}] is outside the ${w}×${h} page or too small.`);
    return [x, y, width, height];
  });
}

export function checkPage(args, w, h) {
  if (!args || typeof args !== "object") fail("Return html, css and crops.");
  const {html, controls, ids} = cleanHtml(args.html);
  return {page: {w, h, html, css: cleanCss(args.css ?? "", ids), crops: cleanCrops(args.crops, w, h)}, tagged: controls};
}
