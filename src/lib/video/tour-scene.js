import {tourMap} from "./tour-map.js";

// 真实页面演示镜头：作者写到本站自己的操作路径时，画面直接播放本站的真实页面，
// 鼠标按旁白一步步点过去，点到哪里放大哪里。页面画面和按钮位置由
// scripts/capture-tour.mjs 从网站上截取，这里只决定顺序、时间和镜头运动。

// 每一步：在哪个画面（on 的键）点哪个按钮（target），点完进入哪个画面（on 的值），
// 换了画面以后镜头转去看哪一块（reveal）。
// names 是作者可能用到的说法，用来在分镜说明和旁白里认出这一步。
const STEPS = {
  site: {on: {home: "home"}, target: "brand", hover: true, names: ["来塔绘梦"]},
  video: {on: {home: "video"}, target: "video", reveal: ["html", "create"], names: ["视频标签", "点视频", "选视频", "切到视频"]},
  html: {on: {video: "video", manuscript: "manuscript"}, target: "html", names: ["HTML 视频", "HTML视频", "多镜头讲解"]},
  manuscript: {on: {video: "manuscript"}, target: "manuscript", reveal: ["source", "writing"], names: ["添加原稿"]},
  source: {on: {manuscript: "manuscript"}, target: "source", paste: true, names: ["视频原稿", "粘贴", "贴进", "放进去", "放入", "放进"]},
  writing: {on: {video: "video-writing", manuscript: "manuscript-writing"}, target: "writing", reveal: ["panel"], names: ["创作方式"]},
  auto: {on: {"video-writing": "video", "manuscript-writing": "manuscript"}, target: "auto", reveal: ["html", "create"], names: ["智能创作"]},
  create: {on: {video: "video", manuscript: "manuscript"}, target: "create", names: ["开始创作"]},
};
// 作者没提、但真实操作里必须先点的一步，由程序补上。
const BRIDGES = ["video", "writing"];
// 只有这些名字足够特别，出现两个以上才算“在讲本站的操作”。
const DISTINCT = new Set(["html", "manuscript", "writing", "auto", "create"]);
const STARTS = ["home", "video", "manuscript"];
const ACCENT = "#ff6a2b";
const SCHEMATIC = /示意|流程图|线框|简化|抽象|schematic|diagram|wireframe|simplified/iu;
const OPERATION = /操作|界面|页面|网页|步骤|演示|流程|interface|screen|steps?\b/iu;

export const tourLayout = (width, height) => width > height ? "desktop" : "phone";
export const tourStepName = id => STEPS[id]?.names[0] || "";

function mentions(text) {
  const lower = String(text || "").toLowerCase(), found = [];
  for (const [id, step] of Object.entries(STEPS)) for (const name of step.names) {
    const key = name.toLowerCase();
    for (let at = lower.indexOf(key); at >= 0; at = lower.indexOf(key, at + key.length)) found.push({id, at, length: key.length});
  }
  found.sort((a, b) => a.at - b.at || b.length - a.length);
  const kept = [];
  let end = 0;
  for (const item of found) if (item.at >= end) { kept.push(item); end = item.at + item.length; }
  return kept;
}

// 把作者写的步骤连成一条真实走得通的路径。走不通就返回 null，镜头退回示意图。
export function tourRoute(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 12 || ids.some(id => !Object.hasOwn(STEPS, id))) return null;
  let best = null;
  for (const start of STARTS) {
    let screen = start;
    const path = [];
    for (const id of ids) {
      if (!STEPS[id].on[screen]) {
        const bridge = BRIDGES.find(name => STEPS[name].on[screen] && STEPS[id].on[STEPS[name].on[screen]]);
        if (!bridge) { screen = null; break; }
        path.push({id: bridge, from: screen, to: STEPS[bridge].on[screen], bridge: true});
        screen = STEPS[bridge].on[screen];
      }
      path.push({id, from: screen, to: STEPS[id].on[screen]});
      screen = STEPS[id].on[screen];
    }
    if (!screen) continue;
    const bridges = path.filter(step => step.bridge).length;
    if (!best || bridges < best.bridges) best = {start, path, bridges};
  }
  return best;
}

function pastedText(direction, request) {
  const quoted = /(?:粘贴|贴入|贴进|放入|放进|输入)[^“”"《》\n]{0,12}[“"《]([^”"》\n]{2,120})[”"》]/u.exec(direction);
  if (quoted) return quoted[1];
  const title = /(?:原文|原稿|文章|文稿|稿件)[^《》\n]{0,8}《([^》\n]{2,80})》/u.exec(request);
  return title ? title[1] : "";
}

// 从一镜的分镜说明和旁白里认出本站的操作路径。作者要的是示意图时不认。
export function recognizeTour({direction = "", narration = "", request = ""} = {}) {
  if (SCHEMATIC.test(direction)) return null;
  if (String(request).split(/[。！？!?\n]+/u).some(line => SCHEMATIC.test(line) && OPERATION.test(line))) return null;
  for (const text of [narration, direction]) {
    const steps = [...new Set(mentions(text).map(item => item.id))];
    if (steps.filter(id => DISTINCT.has(id)).length < 2 || !tourRoute(steps)) continue;
    const pasted = steps.includes("source") ? pastedText(direction, request) : "";
    return {steps, ...(pasted ? {text: pasted} : {})};
  }
  return null;
}

// 作者在工作台里把这一镜改回示意图，或再改回真实页面。步骤本身不变。
export function switchTour(tour, on) {
  if (!tour) return tour;
  const {off: _, ...kept} = tour;
  return on ? kept : {...kept, off: true};
}

// 这一镜走的路径，给人看的写法：来塔绘梦 → HTML 视频 → 添加原稿
export const tourLabel = tour => (tour?.steps || []).map(tourStepName).filter(Boolean).join(" → ");

function screensOf(route) {
  const list = [route.start];
  for (const step of route.path) if (step.to !== step.from) list.push(step.to);
  return list;
}

// 给画师的交接说明：这一镜的图只是备用，被真实页面盖住，所以结束时要收干净。
export const TOUR_HANDOFF = "A screen recording of the real interface covers this whole shot. Hide all of its own elements before it ends, so the next shot opens on a clean stage.";

// 真实页面镜头结束后，下一镜一开头就淡出的东西是被盖住那一镜留下的，观众没见过，直接不显示。
export function clearLeftovers(tracks) {
  return tracks.map(track => track?.start <= .6 && track.from?.opacity > 0 && track.to?.opacity === 0 ? {...track, from: {...track.from, opacity: 0}} : track);
}

// 这一镜要用到的界面图：key 是放进成片的名字，path 是 public 下的文件。
export function tourPictures(scenes, width, height) {
  const layout = tourLayout(width, height), view = tourMap[layout], found = new Map();
  for (const scene of scenes || []) {
    const route = scene?.tour && !scene.tour.off && !scene.pieces && !scene.panels && tourRoute(scene.tour.steps);
    if (!route) continue;
    for (const id of screensOf(route)) {
      const screen = view?.screens[id];
      if (screen) found.set(`tour:${layout}:${id}`, {key: `tour:${layout}:${id}`, path: `/video/tour/${screen.file}`, bytes: screen.bytes});
    }
  }
  return [...found.values()];
}

// 成片容量按占用更大的那套界面图预留。
export function tourBytes(scenes) {
  const total = (width, height) => tourPictures(scenes, width, height).reduce((sum, item) => sum + item.bytes, 0);
  return Math.max(total(1, 2), total(2, 1));
}

// 旁白说到这一步的名字时，鼠标正好点下去。
function spokenTimes(path, cues, duration) {
  const times = path.map(() => null);
  let cue = 0, from = 0;
  path.forEach((step, i) => {
    if (step.bridge) return;
    for (let k = cue; k < cues.length; k++) {
      const text = cues[k].text.toLowerCase(), offset = k === cue ? from : 0;
      const hit = STEPS[step.id].names.map(name => [text.indexOf(name.toLowerCase(), offset), name.length]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])[0];
      if (!hit) continue;
      const {start, end} = cues[k];
      times[i] = Math.min(duration, start + (end - start) * hit[0] / Math.max(1, text.length)) + .12;
      cue = k; from = hit[0] + hit[1];
      return;
    }
  });
  return times;
}

function clickTimes(path, cues, duration) {
  const gap = .85, first = .8, last = duration - .55, count = path.length;
  if (last - first < .45 * (count - 1) || last < first) return null;
  const times = spokenTimes(path, cues, duration);
  path.forEach((step, i) => { if (step.bridge && times[i + 1] != null) times[i] = times[i + 1] - .9; });
  const known = times.map((time, i) => time == null ? -1 : i).filter(i => i >= 0);
  if (!known.length) {
    const spread = Math.min((last - first) / Math.max(1, count - 1), 1.4);
    return times.map((_, i) => first + i * spread);
  }
  for (let i = 0; i < count; i++) {
    if (times[i] != null) continue;
    const before = known.findLast(k => k < i), after = known.find(k => k > i);
    times[i] = before == null ? times[after] - (after - i) * .9 : after == null ? times[before] + (i - before) * 1.1 :
      times[before] + (times[after] - times[before]) * (i - before) / (after - before);
  }
  times[0] = Math.max(first, times[0]);
  for (let i = 1; i < count; i++) times[i] = Math.max(times[i], times[i - 1] + gap);
  if (times[count - 1] > last) {
    times[count - 1] = last;
    for (let i = count - 2; i >= 0; i--) times[i] = Math.min(times[i], times[i + 1] - gap);
    if (times[0] < first) {
      const spread = (last - first) / Math.max(1, count - 1);
      for (let i = 0; i < count; i++) times[i] = first + i * spread;
    }
  }
  return times;
}

const n = value => Number(value.toFixed(2));
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const escape = text => text.replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);
const px = (value, unit) => n(parseFloat(value) * unit) + "px";

// 生成这一镜的画面：只用成片播放器已有的图片层和位移、缩放、透明度动画。
export function tourScene(scene, width, height, pictures, cues = []) {
  if (!scene?.tour || scene.tour.off || scene.pieces || scene.panels) return null;
  const route = tourRoute(scene.tour.steps), layout = tourLayout(width, height), view = tourMap[layout];
  if (!route || !view || !(scene.duration > 0)) return null;
  const screens = screensOf(route);
  if (screens.some(id => !view.screens[id] || !pictures?.[`tour:${layout}:${id}`])) return null;
  const times = clickTimes(route.path, cues, scene.duration);
  if (!times) return null;

  const unit = width / view.width, pageHeight = view.height * unit, duration = scene.duration;
  // 手机版页面本来就占满画面，推近太多会把文字裁掉。
  const [minZoom, maxZoom] = layout === "phone" ? [1.1, 1.3] : [1.2, 2.1];
  const pose = (x, y, size) => {
    const zoom = n(size);
    return {scale: zoom, x: n(clamp(width / 2 - zoom * x, width - zoom * width, 0)), y: n(clamp(height * .44 - zoom * y, height - zoom * pageHeight, 0))};
  };
  const tracks = [], marks = [], rings = [], layers = {};
  const hide = (target, values) => tracks.push({target, start: 0, duration: .01, from: values, to: values, ease: "linear"});

  // 点完以后页面变了：把新出现的那一块完整放进画面。
  function result(step) {
    const parts = step.to !== step.from && (STEPS[step.id].reveal || []).map(name => view.screens[step.to].targets[name]?.rect).filter(Boolean);
    if (!parts?.length) return null;
    const left = Math.min(...parts.map(r => r[0])) * unit, top = Math.min(...parts.map(r => r[1])) * unit;
    const right = Math.max(...parts.map(r => r[0] + r[2])) * unit, bottom = Math.max(...parts.map(r => r[1] + r[3])) * unit;
    return pose((left + right) / 2, (top + bottom) / 2, clamp(Math.min(.86 * width / (right - left), .6 * height / (bottom - top)), 1, maxZoom));
  }
  let shot = 0;
  const shots = [{screen: route.start, overlays: ""}];
  let pasted = "";
  const steps = route.path.map((step, i) => {
    const target = view.screens[step.from].targets[STEPS[step.id].target];
    const [x, y, w, h] = target.rect.map(value => value * unit);
    const point = STEPS[step.id].paste ? [x + w * .3, y + h * .36] : [x + w / 2, y + h / 2];
    const zoom = STEPS[step.id].hover ? minZoom : clamp(.6 * width / w, minZoom, maxZoom);
    return {...step, time: times[i], rect: [x, y, w, h], radius: target.radius * unit, point, zoom, result: result(step)};
  });

  // 镜头：先看整页，再随鼠标推近到要点的按钮；最后拉回整页。
  let camera = pose(steps[0].point[0], steps[0].point[1], 1), cameraEnd = 0;
  const moveCamera = (start, length, to, ease = "inOut") => {
    if (length < .05 || (to.x === camera.x && to.y === camera.y && to.scale === camera.scale)) return;
    tracks.push({target: "#cam", start: n(start), duration: n(length), from: camera, to, ease});
    camera = to; cameraEnd = start + length;
  };
  hide("#cam", camera);
  // 鼠标从画面右下方进来。
  let cursor = {x: n(clamp(steps[0].point[0] + width * .26, 0, width * .92)), y: n(clamp(steps[0].point[1] + height * .2, 0, pageHeight * .94))}, cursorEnd = 0;
  hide("#cursor", cursor);

  steps.forEach((step, i) => {
    const {time, point, rect: [x, y, w, h]} = step;
    // 两步挨得很近、按钮又已经在画面里时，镜头不再来回推拉。
    const seen = i && time - steps[i - 1].time < 1.5 && Math.abs((point[0] * camera.scale + camera.x) / width - .5) < .38 &&
      (point[1] * camera.scale + camera.y) / height > .12 && (point[1] * camera.scale + camera.y) / height < .72;
    const begin = Math.max(cameraEnd, time - .75);
    if (!seen) moveCamera(begin, time - .1 - begin, pose(point[0], point[1], step.zoom));
    const from = Math.max(cursorEnd, time - .62), to = {x: n(point[0]), y: n(point[1])};
    tracks.push({target: "#cursor", start: n(from), duration: n(Math.max(.12, time - .05 - from)), from: cursor, to, ease: "inOut"});
    cursor = to; cursorEnd = time + .2;

    const changes = step.to !== step.from, next = steps[i + 1];
    const until = changes ? time + .1 : Math.min(duration - .2, next ? Math.max(time + .5, next.time - .7) : time + 1.8);
    marks.push(`<div class="mark" id="m${i}" style="left:${n(x - 3 * unit)}px;top:${n(y - 3 * unit)}px;width:${n(w + 6 * unit)}px;height:${n(h + 6 * unit)}px;border-radius:${n(step.radius + 3 * unit)}px"></div>`);
    hide("#m" + i, {opacity: 0});
    tracks.push({target: "#m" + i, start: n(time - .14), duration: .14, from: {opacity: 0}, to: {opacity: 1}, ease: "out"},
      {target: "#m" + i, start: n(until), duration: .18, from: {opacity: 1}, to: {opacity: 0}, ease: "in"});
    if (!STEPS[step.id].hover) {
      rings.push(`<div class="ring" id="r${i}" style="left:${n(point[0])}px;top:${n(point[1])}px"></div>`);
      hide("#r" + i, {opacity: 0, scale: .3});
      tracks.push({target: "#r" + i, start: n(time), duration: .5, from: {opacity: .9, scale: .3}, to: {opacity: 0, scale: 1.7}, ease: "out"},
        {target: "#cursor", start: n(time - .03), duration: .09, from: {scale: 1}, to: {scale: .8}, ease: "out"},
        {target: "#cursor", start: n(time + .07), duration: .13, from: {scale: .8}, to: {scale: 1}, ease: "out"});
    }
    if (STEPS[step.id].paste && scene.tour.text) {
      pasted = scene.tour.text;
      shots[shot].overlays += pasteOverlay(view.screens[step.from], unit, pasted, "p" + i);
      hide("#p" + i, {opacity: 0});
      tracks.push({target: "#p" + i, start: n(time + .1), duration: .12, from: {opacity: 0}, to: {opacity: 1}, ease: "out"});
    }
    if (changes) {
      shot = shots.length;
      // 换到下一个画面后，已经粘贴的文字要继续留在输入框里。
      shots.push({screen: step.to, overlays: pasted ? pasteOverlay(view.screens[step.to], unit, pasted) : ""});
      tracks.push({target: "#s" + shot, start: n(time + .08), duration: .16, from: {opacity: 0}, to: {opacity: 1}, ease: "linear"});
    }
    const free = (next ? next.time - .75 : duration - .15) - (time + .25);
    if (step.result && free >= .6) moveCamera(time + .25, Math.min(.65, free), step.result);
  });
  const final = steps.at(-1);
  if (!final.result && duration - final.time >= 1.7) moveCamera(final.time + .7, .8, pose(final.point[0], final.point[1], 1));

  const html = `<div class="tour"><div class="cam" id="cam">${shots.map(({screen, overlays}, i) => {
    layers["tour" + i] = `tour:${layout}:${screen}`;
    return `<div class="shot" id="s${i}" data-film="tour${i}">${overlays}</div>`;
  }).join("")}${marks.join("")}${rings.join("")}<div class="cursor" id="cursor"><svg viewBox="0 0 24 24"><path d="M3 2v17.5l4.6-4.4 3 7 3.1-1.3-3-6.9 6.3-.1z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg></div></div></div>`;
  const ring = 46 * unit;
  const css = `.tour{position:absolute;inset:0;overflow:hidden;background:#09090b}
.cam{position:absolute;left:0;top:0;width:${width}px;height:${n(pageHeight)}px;transform-origin:0 0}
.shot{position:absolute;inset:0;overflow:hidden;isolation:isolate}
.shot img{position:absolute;inset:0;display:block;width:100%;height:100%}
.pasted{position:absolute;inset:0;z-index:1}
.paste,.count{position:absolute;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;font-family:system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
.count{white-space:nowrap}
.mark{position:absolute;z-index:3;border:${n(2.5 * unit)}px solid ${ACCENT};box-shadow:0 0 0 ${n(4 * unit)}px ${ACCENT}33,0 0 ${n(22 * unit)}px ${ACCENT}73}
.ring{position:absolute;z-index:4;width:${n(ring)}px;height:${n(ring)}px;margin:${n(-ring / 2)}px 0 0 ${n(-ring / 2)}px;border-radius:50%;border:${n(3 * unit)}px solid #fff;box-shadow:0 0 ${n(10 * unit)}px ${ACCENT}}
.cursor{position:absolute;z-index:5;left:0;top:0;width:${n(26 * unit)}px;height:${n(26 * unit)}px;margin:${n(-2 * unit)}px 0 0 ${n(-3 * unit)}px;transform-origin:${n(3 * unit)}px ${n(2 * unit)}px;filter:drop-shadow(0 ${n(2 * unit)}px ${n(3 * unit)}px #000a)}
.cursor svg{display:block;width:100%;height:100%}`;
  return {html, css, tracks, tourLayers: layers};
}

// 粘贴进“视频原稿”的文字和字数，样式照输入框本身的字号、行距和颜色；菜单盖住的部分不画。
function pasteOverlay(screen, unit, text, id) {
  const {source, counter, panel} = screen.targets;
  if (!source) return "";
  const hole = (rect, inset) => {
    if (!panel) return "";
    const [x, y, w, h] = rect, [px0, py0, pw, ph] = panel.rect;
    const left = clamp(px0 - x - inset, 0, w), top = clamp(py0 - y - inset, 0, h);
    const right = clamp(px0 + pw - x - inset, 0, w), bottom = clamp(py0 + ph - y - inset, 0, h);
    if (right <= left || bottom <= top) return "";
    const p = (a, b) => `${n(a * unit)}px ${n(b * unit)}px`;
    return `;clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${p(left, top)},${p(right, top)},${p(right, bottom)},${p(left, bottom)},${p(left, top)})`;
  };
  const [x, y, w, h] = source.rect, style = source.style, inset = 1.5;
  let html = `<div class="pasted"${id ? ` id="${id}"` : ""}><div class="paste" style="left:${n((x + inset) * unit)}px;top:${n((y + inset) * unit)}px;width:${n((w - inset * 2) * unit)}px;height:${n((h - inset * 2) * unit)}px;` +
    `border-radius:${n(Math.max(0, source.radius - inset) * unit)}px;background:${style.backgroundColor};color:${style.color};font-size:${px(style.fontSize, unit)};line-height:${px(style.lineHeight, unit)};` +
    `padding:${px(style.paddingTop, unit)} ${px(style.paddingRight, unit)} 0 ${px(style.paddingLeft, unit)};box-sizing:border-box${hole([x + inset, y + inset, w - inset * 2, h - inset * 2], 0)}">${escape(text)}`;
  html += "</div>";
  if (counter?.style.backdrop) {
    // 字数是输入框外面的一行小字，单独盖一块。
    const [cx, cy, cw, ch] = counter.rect;
    html += `<div class="count" style="left:${n(cx * unit)}px;top:${n(cy * unit)}px;min-width:${n((cw + 24) * unit)}px;height:${n(ch * unit)}px;` +
      `background:${counter.style.backdrop.replace(/^rgba\(([^)]+),[^,)]+\)$/, "rgb($1)")};color:${counter.style.color};font-size:${px(counter.style.fontSize, unit)};line-height:${n(ch * unit)}px${hole([cx, cy, cw + 24, ch], 0)}">` +
      `${[...text].length.toLocaleString("en-US")} / 12,000</div>`;
  }
  return html + "</div>";
}
