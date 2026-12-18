import { SaxesParser } from "saxes";
import { parse, parseFragment } from "parse5";
import { GSAP_URL } from "./animation-templates.js";

const SVG_ELEMENTS = new Set(("svg g defs symbol use title desc path rect circle ellipse line polygon polyline text tspan textPath " +
  "linearGradient radialGradient stop clipPath mask pattern marker filter feGaussianBlur feOffset feMerge feMergeNode feColorMatrix feDropShadow " +
  "feBlend feComposite feFlood feComponentTransfer feFuncR feFuncG feFuncB feFuncA animate animateMotion animateTransform mpath set").split(" "));
const HTML_ELEMENTS = new Set("div span p header footer main section article aside strong b em i small br hr h1 h2 h3 h4 h5 h6 ul ol li figure figcaption blockquote sub sup pre code time label".split(" "));
const MOTION = new Set(["animate", "animateTransform", "animateMotion", "set"]);
const SAFE_ANIMATED = /^(?:x[12]?|y[12]?|cx|cy|r[xy]?|d|points|width|height|offset|transform|opacity|visibility|fill|stroke|fill-opacity|stroke-(?:width|opacity|dashoffset|dasharray)|stop-(?:color|opacity)|font-size|letter-spacing|stdDeviation|viewBox|pathLength)$/;
const unsafeStyle = value => /(?:^|[;{\s])(?:-webkit-)?(?:animation|transition)(?:-[\w-]+)?\s*:|:host|::slotted|::part/i.test(value) || /[@\\]|\/\*|(?:https?:|data:|javascript:|expression\s*\(|image-set\s*\(|url\s*\(\s*(?!#[\w.-]+\)))/i.test(value);
const fail = message => { throw new Error(message); };

// Automatic notes have a bounded, server-issued playback window. A long
// one-shot film should have the same artwork budget as a shorter one.
export function authoredSize(part) {
  const score=part.score?.filter(c=>!(c.original && c.seed && c.skip!=null));
  return JSON.stringify({...part,score}).length;
}

function checkAttribute(key, value) {
  if (/^on|^(?:src|srcset|action|formaction|xml:base|srcdoc|autofocus|is|ping|poster|tabindex)$/i.test(key)) fail(`Unsupported attribute: ${key}`);
  if (/(?:^|:)href$/i.test(key) && !/^#[\w.-]+$/.test(value)) fail("Only local #id references are allowed");
  if (key === "attributeName" && !SAFE_ANIMATED.test(value)) fail(`Unsupported animated attribute: ${value}`);
  if (!/^xmlns(:xlink)?$/.test(key) && unsafeStyle(value)) fail(`External resources or unsafe CSS in ${key}`);
}

// XML 下载和 HTML 嵌入是两种不同的解析环境，两个都要检查。
function inspectMarkup(content, legacy = false, scene = false, requireLabel = false, pictures=null) {
  const root = legacy ? parse(content) : parseFragment(content);
  const todo = [[root, 0, false]], selectors = new Map();
  const ids=pictures?new Map():null;
  const addTarget = key => {
    if (!selectors.has(key)) selectors.set(key, []);
    selectors.get(key).push(nodes);
  };
  let nodes = 0, graphics = 0, labeled = false;
  while (todo.length) {
    const [node, depth, ignored] = todo.pop();
    const hidden=ignored || ["title","desc","defs","clipPath","mask","symbol","pattern","marker"].includes(node.tagName) ||
      node.attrs?.some(a=>a.name==="hidden" || a.name==="display" && a.value==="none" || a.name==="visibility" && a.value==="hidden" ||
        a.name==="style" && /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(a.value));
    if (++nodes > 6000 || depth > 64) fail("Too many nodes or too deeply nested");
    if (ids) ids.set(node,nodes);
    if (requireLabel && !hidden && node.nodeName === "#text" && /[\p{L}\p{N}]/u.test(node.value) && !["title","desc","defs"].includes(node.parentNode?.tagName)) labeled = true;
    const tag = node.tagName;
    if (tag) {
      if (pictures && !hidden) {
        const vector=/^(path|polygon|polyline|line|ellipse|circle|rect|use)$/.test(tag);
        const block=HTML_ELEMENTS.has(tag) && (!node.childNodes?.length || node.attrs.some(a=>a.name==="style" && /background|clip-path|border/i.test(a.value)));
        if (vector || block) {
          // Motion of a group counts as motion of its descendants. A sibling
          // heading over an unmoving diagram does not count as animation.
          let ancestor=node;
          while (ancestor && !pictures.has(ids.get(ancestor))) {
            pictures.add(ids.get(ancestor));ancestor=ancestor.parentNode;
          }
        }
      }
      if (scene && MOTION.has(tag)) fail("Use timeline tracks instead of independent SVG clocks");
      if (legacy && ["html", "head", "body", "title", "style", "script", "meta", "canvas"].includes(tag)) {
        if (tag === "meta" && node.attrs.some(attr => attr.name === "http-equiv")) fail("Unsupported metadata");
        if (tag === "style" && unsafeStyle(node.childNodes[0]?.value || "")) fail("External CSS is not allowed");
      } else if (!HTML_ELEMENTS.has(tag) && !SVG_ELEMENTS.has(tag)) fail(`Unsupported element: ${tag}`);
      if (HTML_ELEMENTS.has(tag) || SVG_ELEMENTS.has(tag)) graphics++;
      for (const attr of node.attrs) {
        if (legacy && tag === "script" && attr.name === "src" && attr.value === GSAP_URL) continue;
        checkAttribute(attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name, attr.value);
        if (attr.name === "id") {
          if (selectors.has(`#${attr.value}`)) fail("Duplicate element ID");
          addTarget(`#${attr.value}`);
        }
        if (attr.name === "class") for (const name of new Set(attr.value.split(/\s+/))) addTarget(`.${name}`);
      }
    }
    // Match querySelectorAll order for per-element stagger calculations.
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) todo.push([node.childNodes[i], depth + 1,hidden]);
  }
  if (!graphics) fail("Empty scene");
  if (requireLabel && !labeled) fail("Add a short visible keyword, date or name to this explainer shot, separate from subtitles");
  return selectors;
}

export function checkSvg(content, requireMotion = true) {
  if (!content || content.length > 300000 || /<!|<\?(?!xml\s)/i.test(content)) fail("Expected a standalone SVG without declarations or embedded markup");
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0, nodes = 0, animated = false, visible = false;
  parser.on("opentag", tag => {
    if (++depth > 64 || ++nodes > 6000) fail("SVG is too complex");
    if (tag.uri !== "http://www.w3.org/2000/svg" || !SVG_ELEMENTS.has(tag.name)) fail(`Unsupported SVG element: ${tag.name}`);
    if (depth === 1) {
      const box = tag.attributes.viewBox?.value.trim().split(/[\s,]+/).map(Number) || [];
      if (tag.name !== "svg" || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) fail("The SVG root needs a valid viewBox");
    }
    for (const attr of Object.values(tag.attributes)) checkAttribute(attr.name, attr.value);
    if (MOTION.has(tag.name)) {
      if (tag.name !== "animateMotion" && !tag.attributes.attributeName) fail("Missing attributeName");
      if (tag.name !== "set" && !/^(?:\d*\.)?\d+(?:ms|s)?$/.test(tag.attributes.dur?.value || "")) fail("Missing SMIL duration");
      if (tag.name !== "set" && !(parseFloat(tag.attributes.dur.value) > 0)) fail("Expected positive SMIL duration");
      animated = true;
    }
    if (/^(path|rect|circle|ellipse|line|polygon|polyline|text|use)$/.test(tag.name)) visible = true;
  });
  parser.on("closetag", () => { depth--; });
  parser.write(content).close();
  if (!visible || (requireMotion && !animated)) fail("Add visible artwork and SMIL animation before finishing");
  inspectMarkup(content);
}

export function checkLegacyHtml(content) {
  if (!content || content.length > 300000 || !/window\.mainTimeline\s*=/.test(content) || !/\.fromTo\s*\(|\.(?:from|to)\s*\(/.test(content)) fail("Provide a populated window.mainTimeline");
  inspectMarkup(content, true);
}

export function checkScene(scene, duration, requireLabel = false, inspectMotion=false) {
  if (typeof scene.html !== "string" || !scene.html.trim() || scene.html.length > 40000 || typeof scene.css !== "string" || scene.css.length > 16000 || unsafeStyle(scene.css) || /[<>]/.test(scene.css)) fail("Use a short HTML fragment and local CSS only");
  const pictures=inspectMotion?new Set():null;
  const selectors = inspectMarkup(scene.html, false, true, requireLabel,pictures);
  const movement=inspectMotion?new Map():null;
  if (!Array.isArray(scene.tracks) || !scene.tracks.length || scene.tracks.length > 80) fail("Add 1–80 motion tracks");
  const used = new Map();
  let targets = 0;
  for (const track of scene.tracks) {
    if (typeof track?.target !== "string" || !/^[.#][A-Za-z_][\w-]*$/.test(track.target) || !selectors.has(track.target)) fail(`Missing or invalid target: ${track.target}`);

    const matched = selectors.get(track.target);
    targets += matched.length;
    if (targets > 250) fail("Use at most 250 animated targets per scene");
    const { stagger = 0, ease = "out" } = track;
    if (!["linear", "inOut", "in", "out"].includes(ease)) fail("Unsupported easing");
    if (!Number.isFinite(stagger) || stagger < 0) fail("Use a non-negative stagger in seconds");
    const delay = (matched.length - 1) * stagger;
    if (movement) {
      const last=matched.findLastIndex(id=>pictures.has(id));
      if (last>=0) movement.set(track,track.start+track.duration+last*stagger);
    }
    if (![track.start, track.duration].every(Number.isFinite) || track.start < 0 || track.duration <= 0 || track.start + track.duration + delay > duration + 0.001) fail(`Track outside scene duration (${duration}s)`);
    for (const frame of [track.from, track.to]) {
      if (frame && (frame.opacity < 0 || frame.opacity > 1 || Math.abs(frame.scale) > 100)) fail("Opacity must be 0–1 and scale within ±100");
      if (!frame || !Object.keys(frame).length || !Object.entries(frame).every(([k, v]) => /^(x|y|scale|rotate|opacity|strokeDashoffset)$/.test(k) && Number.isFinite(v) && Math.abs(v) <= 10000)) fail("Use numeric x, y, scale, rotate, opacity or strokeDashoffset keyframes");
    }
    for (const property of new Set([...Object.keys(track.from), ...Object.keys(track.to)])) {
      for (const [index, node] of matched.entries()) {
        const key = `${node}:${property}`;
        const intervals = used.get(key) || [];
        const start = track.start + index * stagger, end = start + track.duration;
        if (intervals.some(prior => start < prior.end - 1e-8 && prior.start < end - 1e-8)) {
          fail(`Overlapping ${property} on ${track.target}. Sequence this property or animate a nested element.`);
        }
        intervals.push({ start, end });
        used.set(key, intervals);
      }
    }
  }
  return movement;
}
