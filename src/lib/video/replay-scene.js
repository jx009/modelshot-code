// 操作演示镜头：用户交来真实软件或网站的截图时，画面播放这些界面，
// 鼠标按旁白一步步点过去，点到哪里放大哪里，点完切到下一个界面。
// 和“本站界面演示”（tour-scene.js）是同一种镜头，区别是界面和点击位置来自用户的截图，
// 而不是写死的本站页面。这里只决定顺序、时间和镜头运动，只用播放器已有的图片层和位移、缩放、透明度动画。
//
// scene.replay = {
//   screens: {[图片素材编号]: {w, h, device, change?}},   device: desktop 网页或整屏 / window 软件窗口 / phone 手机 / partial 局部截图
//     change: {after, box, appears?}  这张截图是 after 那张的下一个状态，变了的是 box 这一块。appears 表示那里多出了东西（菜单、弹窗）
//   steps: [{image, box?, action?, label?, say?, text?}],
//   off?: true                                    作者把这一镜改回示意图
// }
// box 是要操作的控件在截图里的位置 [x, y, w, h]，取值 0 到 1（占整张图的比例）。
// 没有 box 的一步只展示界面，不出现鼠标。say 是旁白里说到这一步的那几个字，鼠标在说到时点下去。
//
// 截图被重画成页面以后（page-rebuild.js），replay 里多一项：
//   pages: {[图片素材编号]: {w, h, html, css, crops, controls, styles}}
// 有这一项的截图播放重画出来的页面：文字和控件是真的元素，放大不糊，输入框可以逐字打字。
// 步骤上的 c 是看图时记下的控件编号，鼠标按 controls[c]（页面上那个元素的实际位置）去点。
// 没有这一项的截图照旧播放原图，两种可以出现在同一镜里。
import {pageCss, pageHtml, PAGE_LIMITS} from "./page-layer.js";

export const REPLAY_ACTIONS = ["click", "type", "point"];
export const REPLAY_DEVICES = ["desktop", "window", "phone", "partial"];
export const REPLAY_STEPS = 8;
const ACCENT = "#ff6a2b";

const n = value => Number(value.toFixed(2));
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const fraction = value => Number.isFinite(value) && value >= 0 && value <= 1;

export function validBox(box) {
  return Array.isArray(box) && box.length === 4 && box.every(fraction) && box[2] > 0 && box[3] > 0 && box[0] + box[2] <= 1.0001 && box[1] + box[3] <= 1.0001;
}

// 重画的页面只做形状检查：内容在保存前已经由 page-check.js 逐个元素查过。形状不对就不用它，那张截图播放原图。
function cleanPage(page) {
  if (!page || !(page.w > 0) || !(page.h > 0) || typeof page.html !== "string" || typeof page.css !== "string" || !page.html ||
    page.html.length > PAGE_LIMITS.html * 1.5 || page.css.length > PAGE_LIMITS.css * 1.5) return null;
  const whole = value => Number.isFinite(value) ? Math.round(value) : null;
  const crops = (Array.isArray(page.crops) ? page.crops : []).slice(0, PAGE_LIMITS.crops).map(crop => Array.isArray(crop) && crop.length === 4 ? crop.map(whole) : null);
  if (crops.some(crop => !crop || crop.includes(null) || crop[2] < 1 || crop[3] < 1)) return null;
  const controls = {}, styles = {};
  for (const [key, box] of Object.entries(page.controls || {})) {
    if (!/^[1-9]\d?$/.test(key) || !validBox(box)) continue;
    controls[key] = box.map(value => Number(value.toFixed(4)));
    const style = page.styles?.[key];
    if (!style || typeof style !== "object") continue;
    const line = Array.isArray(style.line) && style.line.length === 4 && style.line.every(Number.isFinite) ? style.line.map(Math.round) : null;
    styles[key] = style.flat ? {flat: true} : {...(/^#[0-9a-f]{6}$/i.test(style.paper) ? {paper: style.paper} : {}), ...(style.size > 0 ? {size: Number(style.size)} : {}), ...(style.pad >= 0 ? {pad: Number(style.pad)} : {}), ...(line ? {line} : {})};
  }
  return {w: Math.round(page.w), h: Math.round(page.h), html: page.html, css: page.css, crops, controls, styles};
}

// 只留下能播的内容。任何一处不合规就整体放弃，镜头退回普通画面，绝不带着坏数据往下走。
export function cleanReplay(replay) {
  if (!replay || typeof replay !== "object" || !Array.isArray(replay.steps) || !replay.steps.length || replay.steps.length > REPLAY_STEPS) return null;
  const screens = {};
  const steps = [];
  for (const step of replay.steps) {
    const info = replay.screens?.[step?.image];
    if (typeof step?.image !== "string" || !/^[a-zA-Z0-9_-]{16,64}$/.test(step.image) || !(info?.w > 0) || !(info?.h > 0)) return null;
    screens[step.image] = {w: Math.round(info.w), h: Math.round(info.h), device: REPLAY_DEVICES.includes(info.device) ? info.device : "desktop", ...(info.pointer === true ? {pointer: true} : {})};
    const row = {image: step.image};
    if (step.box !== undefined && step.box !== null) {
      if (!validBox(step.box)) return null;
      row.box = step.box.map(value => Number(value.toFixed(4)));
      row.action = REPLAY_ACTIONS.includes(step.action) ? step.action : "click";
      if (Number.isInteger(step.c) && step.c >= 1 && step.c <= 99) row.c = step.c;
    }
    for (const key of ["label", "say", "text"]) if (typeof step[key] === "string" && step[key].trim()) row[key] = step[key].trim().slice(0, key === "text" ? 120 : 40);
    steps.push(row);
  }
  const pages = {};
  for (const id of Object.keys(screens)) {
    const page = cleanPage(replay.pages?.[id]);
    if (page) pages[id] = page;
  }
  // 两张截图之间变了哪一块：只在两张都用到、大小一样时才有意义。
  for (const [id, info] of Object.entries(screens)) {
    const change = replay.screens[id].change, before = screens[change?.after];
    if (before && change.after !== id && before.w === info.w && before.h === info.h && validBox(change.box)) {
      info.change = {after: change.after, box: change.box.map(value => Number(value.toFixed(4))), ...(change.appears ? {appears: true} : {})};
    }
  }
  return {screens, steps, ...(Object.keys(pages).length ? {pages} : {}), ...(replay.off ? {off: true} : {})};
}

export const replayOn = scene => !!scene?.replay && !scene.replay.off && !scene.pieces && !scene.panels;
// 这一镜要用到的截图，成片按这个清单取图。
export function replayImages(scene) {
  return replayOn(scene) ? [...new Set(scene.replay.steps.map(step => step.image))] : [];
}
export function switchReplay(replay, on) {
  if (!replay) return replay;
  const {off: _, ...kept} = replay;
  return on ? kept : {...kept, off: true};
}
// 给人看的写法：点击「合同类型」 → 选择「类型B」
export function replayLabel(replay, zh = true) {
  const verbs = zh ? {click: "点击", type: "输入", point: "看"} : {click: "Click", type: "Type in", point: "Look at"};
  return (replay?.steps || []).filter(step => step.box).map(step => verbs[step.action || "click"] + (step.label ? (zh ? `「${step.label}」` : ` “${step.label}”`) : zh ? "这里" : " here")).join(" → ");
}

// 给画师的交接说明：这一镜的图只是备用，被真实界面盖住，所以结束时要收干净。
export const REPLAY_HANDOFF = "A replay of the author's real screenshots covers this whole shot. Draw only a plain fallback, and hide all of its elements before it ends, so the next shot opens on a clean stage.";

// 旁白说到这一步的名字时，动作正好发生。说不到的按前后均匀排开。
function spokenTime(names, cues, from, duration) {
  for (let k = from.cue; k < cues.length; k++) {
    const text = String(cues[k].text || "").toLowerCase(), offset = k === from.cue ? from.at : 0;
    const hit = names.map(name => [text.indexOf(name.toLowerCase(), offset), name.length]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])[0];
    if (!hit) continue;
    from.cue = k; from.at = hit[0] + hit[1];
    const {start, end} = cues[k];
    return Math.min(duration, start + (end - start) * hit[0] / Math.max(1, text.length)) + .12;
  }
  return null;
}
export function replayTimes(events, cues, duration) {
  const gap = .85, first = .8, last = duration - .55, count = events.length;
  if (!count) return [];
  if (last < first || last - first < .45 * (count - 1)) return null;
  const from = {cue: 0, at: 0};
  const times = events.map(event => {
    const names = [event.say, event.label].filter(Boolean);
    return names.length ? spokenTime(names, cues, from, duration) : null;
  });
  const known = times.map((time, i) => time == null ? -1 : i).filter(i => i >= 0);
  if (!known.length) {
    const spread = Math.min((last - first) / Math.max(1, count - 1), 2.4);
    const lead = count === 1 ? Math.min(last, Math.max(first, duration * .4)) : first;
    return times.map((_, i) => lead + i * spread);
  }
  for (let i = 0; i < count; i++) {
    if (times[i] != null) continue;
    const before = known.findLast(k => k < i), after = known.find(k => k > i);
    times[i] = before == null ? times[after] - (after - i) * 1.2 : after == null ? times[before] + (i - before) * 1.4 :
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

// 一张截图在画面里怎么摆：网页配浏览器外框，手机配机身，软件窗口和局部截图只加圆角和投影。
// 很长的页面按宽度铺满，外框里只露出一屏，需要时滚动。
export function replayFrame(info, width, height) {
  const {w, h, device} = info, unit = Math.min(width, height) / 720;
  const phone = device === "phone", bar = device === "desktop" ? Math.round(34 * unit) : 0;
  const maxW = width * (phone ? .86 : .9), maxH = height * (phone ? .9 : .86) - bar;
  let scale = Math.min(maxW / w, maxH / h);
  let viewH = h * scale;
  if (device === "desktop" && h / w > maxH / maxW * 1.25) {
    scale = maxW / w;
    viewH = maxH;
  }
  if (device === "partial") scale = Math.min(scale, 1.6 * unit);
  if (device === "partial" || phone) viewH = h * scale;
  const pageW = w * scale, pageH = h * scale;
  viewH = Math.min(viewH, pageH);
  const left = (width - pageW) / 2, top = (height - viewH - bar) / 2;
  return {scale, bar, left, top, width: pageW, height: viewH + bar, viewH, pageH, radius: (phone ? 30 : device === "partial" ? 10 : 12) * unit, phone, unit};
}

const escapeText = value => value.replace(/[&<>"']/g, mark => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[mark]);
// 输入框里的字写在哪：盖住原来的提示文字，从它开始的地方写。量不到提示文字的，从输入框左内边距写起。
// 位置是页面自己的像素，和重画的页面一起缩放。
function fieldFor(page, c) {
  const [bx, by, bw, bh] = page.controls[c], style = page.styles[c] || {};
  // 这个输入框露出来的是原截图，没法往里写字。
  if (style.flat) return null;
  const box = [bx * page.w, by * page.h, bw * page.w, bh * page.h];
  const size = clamp(style.size || 14, 10, 40), line = style.line;
  const start = line && line[0] >= box[0] && line[0] < box[0] + box[2] ? line[0] : box[0] + Math.max(style.pad || 0, Math.min(12, box[2] * .05));
  const left = Math.max(box[0] + 1, start - 2), right = box[0] + box[2] - 2;
  if (right - left < size * 2) return null;
  const paper = style.paper || "#ffffff";
  const light = (parseInt(paper.slice(1, 3), 16) * 299 + parseInt(paper.slice(3, 5), 16) * 587 + parseInt(paper.slice(5, 7), 16) * 114) / 1000 > 140;
  const inset = Math.min(2, box[3] * .1);
  return {left: n(left), top: n(box[1] + inset), height: n(box[3] - inset * 2), room: n(right - left), cover: n(Math.min(right - left, line ? line[0] + line[2] + 4 - left : 0)),
    size: n(size), paper, ink: light ? "#1f2329" : "#f2f3f5"};
}

// 点完以后，下一张截图是不是“在同一个页面上多出了一块东西”。是的话返回那一块在页面里的位置和它该从哪里弹出来。
// 不满足任何一条都返回 null，画面照旧整张切换：不是同一个页面的前后状态、东西是收起而不是弹出、
// 变的主要就是被点的那个控件本身（比如输入框里多了字）、页面滚动过、或者重画的页面太大不值得再放一份。
function opening(shot, next, at) {
  const change = next.info.change, {frame} = next;
  if (!change?.appears || change.after !== shot.image || shot.scroll || next.scroll || frame.width !== shot.frame.width || frame.pageH !== shot.frame.pageH) return null;
  const [bx, by, bw, bh] = change.box;
  if (at[2] * at[3] > bw * bh * .45 || (next.page && next.page.html.length > 40000)) return null;
  const area = [bx * frame.width, by * frame.pageH, bw * frame.width, bh * frame.pageH];
  if (area[1] + area[3] > frame.viewH + 1) return null;
  const centre = [(at[0] + at[2] / 2) * frame.width, (at[1] + at[3] / 2) * frame.pageH];
  return {area, origin: [clamp(centre[0] - area[0], 0, area[2]), clamp(centre[1] - area[1], 0, area[3])]};
}

// 生成这一镜的画面。截图没到齐、时间排不开时返回 null，镜头用它原本的画。
export function replayScene(scene, width, height, pictures, cues = []) {
  if (!replayOn(scene) || !(scene.duration > 0)) return null;
  const replay = cleanReplay(scene.replay);
  if (!replay || replay.steps.some(step => !pictures?.[step.image])) return null;
  const duration = scene.duration, unit = Math.min(width, height) / 720;

  // 连续几步在同一张截图上，就共用一个界面。
  const shots = [];
  replay.steps.forEach(step => {
    if (shots.at(-1)?.image !== step.image) shots.push({image: step.image, info: replay.screens[step.image], frame: replayFrame(replay.screens[step.image], width, height), scroll: 0, marks: "", typed: "", page: replay.pages?.[step.image]});
    step.shot = shots.length - 1;
    // 重画的页面上，鼠标点那个元素实际所在的位置；截图上，点看图时记下的位置。
    if (step.box) step.at = shots.at(-1).page?.controls[step.c] || step.box;
  });
  // 需要排时间的事：每次操作，以及没有操作带出来的换界面。
  const events = [];
  replay.steps.forEach((step, i) => {
    const previous = replay.steps[i - 1];
    if (step.box) events.push({kind: "act", step, shot: step.shot, say: step.say, label: step.label});
    else if (previous && !previous.box && previous.shot !== step.shot) events.push({kind: "cut", step, shot: step.shot, say: step.say, label: step.label});
  });
  const times = replayTimes(events, cues, duration);
  if (!times) return null;
  events.forEach((event, i) => { event.time = times[i]; });

  const tracks = [], rings = [], pops = [], layers = {};
  const hide = (target, values) => tracks.push({target, start: 0, duration: .01, from: values, to: values, ease: "linear"});
  const phone = shots.every(shot => shot.frame.phone);
  const [minZoom, maxZoom] = phone ? [1.1, 1.45] : [1.2, 2.2];
  const pose = (x, y, size) => {
    const zoom = n(size);
    return {scale: zoom, x: n(clamp(width / 2 - zoom * x, width - zoom * width, 0)), y: n(clamp(height * .46 - zoom * y, height - zoom * height, 0))};
  };
  const whole = pose(width / 2, height / 2, 1);
  let camera = whole, cameraEnd = 0;
  const moveCamera = (start, length, to, ease = "inOut") => {
    if (length < .05 || (to.x === camera.x && to.y === camera.y && to.scale === camera.scale)) return;
    tracks.push({target: "#cam", start: n(start), duration: n(length), from: camera, to, ease});
    camera = to; cameraEnd = start + length;
  };
  hide("#cam", camera);

  // 控件在整个画面里的位置。长页面先滚到能看见它的地方。
  const place = (shot, box) => {
    const {frame} = shot, [bx, by, bw, bh] = box;
    const x = frame.left + bx * frame.width, w = bw * frame.width, h = bh * frame.pageH;
    const y = frame.top + frame.bar + by * frame.pageH - shot.scroll;
    return {x, y, w, h, point: [x + w / 2, y + h / 2]};
  };
  const scrollFor = (shot, box) => {
    const {frame} = shot, middle = (box[1] + box[3] / 2) * frame.pageH;
    if (frame.pageH <= frame.viewH + 1) return 0;
    const visible = middle - shot.scroll;
    if (visible > frame.viewH * .16 && visible < frame.viewH * .78) return shot.scroll;
    return clamp(middle - frame.viewH * .45, 0, frame.pageH - frame.viewH);
  };

  let cursor = null, cursorEnd = 0, active = 0, lastAct = null, cursorOn = true;
  const acts = events.filter(event => event.kind === "act");
  // 录屏里取的画面上已经有作者自己的鼠标。照原画面播放时不再叠一个演示用的鼠标，只推近、加高亮框；
  // 重画成页面以后那个鼠标就没有了，照常用演示鼠标。
  const ownPointer = shot => !shot.page && !!shot.info.pointer;
  const fadeCursor = (time, on) => {
    if (!cursor || cursorOn === on) return;
    tracks.push({target: "#cursor", start: n(Math.max(0, time)), duration: .12, from: {opacity: on ? 0 : 1}, to: {opacity: on ? 1 : 0}, ease: "linear"});
    cursorOn = on;
  };
  if (acts.length) {
    // 第一次操作所在的界面如果很长，开场就停在那个控件附近，不让观众等滚动。
    const opening = acts[0];
    if (opening.shot === 0 && opening.time < 2.2) shots[0].scroll = scrollFor(shots[0], opening.step.at);
    const first = acts.find(event => !ownPointer(shots[event.shot]));
    if (first) {
      const {point} = place(shots[first.shot], first.step.at);
      cursor = {x: n(clamp(point[0] + width * .24, 0, width * .94)), y: n(clamp(point[1] + height * .22, 0, height * .94))};
      // 开场的画面自带鼠标时，演示鼠标先藏着，轮到它的那一步再出现。
      cursorOn = !ownPointer(shots[0]);
      hide("#cursor", cursorOn ? cursor : {...cursor, opacity: 0});
    }
  }
  shots.forEach((shot, i) => { if (shot.scroll) hide("#g" + i, {y: n(-shot.scroll)}); });

  const show = (index, time) => {
    if (index === active) return;
    tracks.push({target: "#s" + index, start: n(time), duration: .2, from: {opacity: 0}, to: {opacity: 1}, ease: "linear"},
      {target: "#s" + active, start: n(time + .2), duration: .05, from: {opacity: 1}, to: {opacity: 0}, ease: "linear"});
    active = index;
  };

  events.forEach((event, i) => {
    const {time} = event, next = events[i + 1], shot = shots[event.shot];
    if (event.kind === "cut") {
      // 没有操作的换界面：先回到整页，再切过去。
      const begin = Math.max(cameraEnd, time - .6);
      moveCamera(begin, time - .1 - begin, whole);
      show(event.shot, time);
      if (ownPointer(shot)) fadeCursor(time, false);
      return;
    }
    // 上一步在另一张截图上点完，这一步的界面要先出现。
    const own = ownPointer(shot);
    if (event.shot !== active) {
      const appears = lastAct ? lastAct.time + .08 : Math.max(.2, time - 1.2);
      show(event.shot, appears);
      if (own) fadeCursor(appears, false);
    }
    const wanted = scrollFor(shot, event.step.at);
    if (wanted !== shot.scroll) {
      const begin = Math.max(cameraEnd, cursorEnd, time - 1.25);
      const length = clamp(time - .7 - begin, .12, .5);
      tracks.push({target: "#g" + event.shot, start: n(begin), duration: n(length), from: {y: n(-shot.scroll)}, to: {y: n(-wanted)}, ease: "inOut"});
      shot.scroll = wanted;
    }
    const {x, y, w, h, point} = place(shot, event.step.at);
    // 往输入框里打字：只有重画的页面做得到。鼠标点在输入框靠右的地方，不挡住要打出来的字。
    const field = event.step.action === "type" && event.step.text && shot.page?.controls[event.step.c] && fieldFor(shot.page, event.step.c);
    const centre = [x + w / 2, y + h / 2];
    if (field) point[0] = x + w * .86;
    const zoom = w > width * .42 || h > height * .5 ? minZoom : clamp(.42 * width / w, minZoom, maxZoom);
    // 两步挨得很近、控件又已经在画面里时，镜头不再来回推拉。
    const onScreen = [(centre[0] * camera.scale + camera.x) / width, (centre[1] * camera.scale + camera.y) / height];
    const seen = lastAct && time - lastAct.time < 1.5 && lastAct.shot === event.shot && Math.abs(onScreen[0] - .5) < .38 && onScreen[1] > .12 && onScreen[1] < .74;
    const begin = Math.max(cameraEnd, time - .75);
    if (!seen) moveCamera(begin, time - .1 - begin, pose(centre[0], centre[1], zoom));
    if (own) fadeCursor(Math.max(cursorEnd, time - .62), false);
    else {
      const from = Math.max(cursorEnd, time - .62), to = {x: n(point[0]), y: n(point[1])};
      fadeCursor(from - .06, true);
      tracks.push({target: "#cursor", start: n(from), duration: n(Math.max(.12, time - .05 - from)), from: cursor, to, ease: "inOut"});
      cursor = to; cursorEnd = time + .2;
    }

    // 高亮框和点击波纹跟着页面一起滚动，所以放在页面里，用页面自己的坐标。
    const following = replay.steps[replay.steps.indexOf(event.step) + 1];
    const changes = !!following && following.shot !== event.shot;
    // 点进去以后一个字一个字出现，打完再往下走。
    let settled = time;
    if (field) {
      const letters = [...event.step.text].slice(0, 60), begin = time + .28;
      const room = (next ? next.time - .95 : duration - .5) - begin;
      const each = clamp(room / letters.length, .025, .11);
      settled = begin + each * letters.length;
      shot.typed += `<div class="rp-ty" id="t${i}" style="left:${field.left}px;top:${field.top}px;min-width:${field.cover}px;max-width:${field.room}px;height:${field.height}px;line-height:${field.height}px;font-size:${field.size}px;background:${field.paper};color:${field.ink}">` +
        letters.map((letter, k) => `<span id="t${i}_${k}">${escapeText(letter)}</span>`).join("") + "</div>";
      hide("#t" + i, {opacity: 0});
      tracks.push({target: "#t" + i, start: n(begin - .06), duration: .05, from: {opacity: 0}, to: {opacity: 1}, ease: "linear"});
      letters.forEach((_, k) => {
        hide(`#t${i}_${k}`, {opacity: 0});
        tracks.push({target: `#t${i}_${k}`, start: n(begin + each * k), duration: .02, from: {opacity: 0}, to: {opacity: 1}, ease: "linear"});
      });
    }
    const leave = field ? settled + .3 : time + .08;
    const until = changes ? leave + .02 : Math.min(duration - .2, next ? Math.max(settled + .5, next.time - .9) : settled + 1.8);
    const pad = 3 * unit, inPage = [x - shot.frame.left, y - shot.frame.top - shot.frame.bar + shot.scroll];
    shot.marks += `<div class="mark" id="m${i}" style="left:${n(inPage[0] - pad)}px;top:${n(inPage[1] - pad)}px;width:${n(w + pad * 2)}px;height:${n(h + pad * 2)}px"></div>`;
    hide("#m" + i, {opacity: 0});
    tracks.push({target: "#m" + i, start: n(time - .14), duration: .14, from: {opacity: 0}, to: {opacity: 1}, ease: "out"},
      {target: "#m" + i, start: n(until), duration: .18, from: {opacity: 1}, to: {opacity: 0}, ease: "in"});
    if (event.step.action !== "point") {
      rings.push(`<div class="ring" id="r${i}" style="left:${n(point[0])}px;top:${n(point[1])}px"></div>`);
      hide("#r" + i, {opacity: 0, scale: .3});
      tracks.push({target: "#r" + i, start: n(time), duration: .5, from: {opacity: .9, scale: .3}, to: {opacity: 0, scale: 1.7}, ease: "out"});
      if (!own) tracks.push({target: "#cursor", start: n(time - .03), duration: .09, from: {scale: 1}, to: {scale: .8}, ease: "out"},
        {target: "#cursor", start: n(time + .07), duration: .13, from: {scale: .8}, to: {scale: 1}, ease: "out"});
    }
    lastAct = {...event, time: leave - .08};
    if (changes) {
      // 点开了菜单或弹窗：多出来的那一块先从点击的地方弹出来，再换成下一张截图。其余部分两张图本来就一样，观众看不出换过。
      const opened = opening(shot, shots[following.shot], event.step.at);
      if (opened) {
        const next = shots[following.shot], {frame} = next, [left, top, w2, h2] = opened.area, id = "#p" + pops.length;
        const inner = next.page ? `<div class="rp-fit" style="transform:scale(${Number((frame.width / next.page.w).toFixed(5))})">${pageHtml("pg" + following.shot, next.page, "replay" + following.shot)}</div>`
          : `<div class="rp-whole" data-film="replay${following.shot}"></div>`;
        pops.push(`<div class="rp-pop" id="${id.slice(1)}" style="left:${n(frame.left + left)}px;top:${n(frame.top + frame.bar + top)}px;width:${n(w2)}px;height:${n(h2)}px;transform-origin:${n(opened.origin[0])}px ${n(opened.origin[1])}px">` +
          `<div style="position:absolute;left:${n(-left)}px;top:${n(-top)}px;width:${n(frame.width)}px;height:${n(frame.pageH)}px">${inner}</div></div>`);
        hide(id, {opacity: 0, scale: .92});
        tracks.push({target: id, start: n(leave), duration: .22, from: {opacity: 0, scale: .92}, to: {opacity: 1, scale: 1}, ease: "out"},
          {target: id, start: n(leave + .5), duration: .05, from: {opacity: 1, scale: 1}, to: {opacity: 0, scale: 1}, ease: "linear"});
      }
      // 点完页面变了：切到下一张截图，镜头拉回整页，让观众看清结果。
      show(following.shot, opened ? leave + .2 : leave);
      const free = (next ? next.time - .8 : duration - .15) - (leave + .22);
      if (free >= .5) moveCamera(leave + .22, Math.min(.7, free), whole);
    }
  });
  const final = events.at(-1);
  if (final?.kind === "act" && active === final.shot && duration - lastAct.time >= 2.2) moveCamera(lastAct.time + 1.1, .8, whole);
  // 没有任何操作的镜头：缓慢推近一点，画面不至于完全静止。
  if (!events.length && duration >= 2) moveCamera(.3, Math.min(duration - .5, 6), pose(width / 2, height / 2, 1.06), "linear");

  const arrow = `<svg viewBox="0 0 24 24"><path d="M3 2v17.5l4.6-4.4 3 7 3.1-1.3-3-6.9 6.3-.1z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
  let pageStyles = "";
  const html = `<div class="rp"><div class="cam" id="cam">${shots.map((shot, i) => {
    const {frame, page} = shot;
    layers["replay" + i] = shot.image;
    if (page) pageStyles += "\n" + pageCss("pg" + i, page);
    // 重画的页面按自己的尺寸排版，再整体缩放到画面里的大小。原截图只从页面上的几个窗口里露出来。
    const inside = page ? `<div class="rp-fit" style="transform:scale(${Number((frame.width / page.w).toFixed(5))})">${pageHtml("pg" + i, page, "replay" + i, shot.typed)}</div>` : "";
    if (i) hide("#s" + i, {opacity: 0});
    return `<div class="shot${frame.phone ? " phone" : ""}" id="s${i}" style="left:${n(frame.left)}px;top:${n(frame.top)}px;width:${n(frame.width)}px;height:${n(frame.height)}px;border-radius:${n(frame.radius)}px">` +
      (frame.bar ? `<div class="bar" style="height:${frame.bar}px"><i></i><i></i><i></i><span></span></div>` : "") +
      `<div class="view" style="height:${n(frame.viewH)}px"><div class="page" id="g${i}"${page ? "" : ` data-film="replay${i}"`} style="height:${n(frame.pageH)}px">${inside}${shot.marks}</div></div></div>`;
  }).join("")}${pops.join("")}${rings.join("")}${cursor ? `<div class="cursor${phone ? " tap" : ""}" id="cursor">${phone ? "" : arrow}</div>` : ""}</div></div>`;
  const ring = 46 * unit, dot = 9 * unit;
  const css = `.rp{position:absolute;inset:0;overflow:hidden;background:radial-gradient(120% 90% at 50% 0%,#23232b 0%,#101014 62%,#09090b 100%)}
.cam{position:absolute;left:0;top:0;width:${width}px;height:${height}px;transform-origin:0 0}
.shot{position:absolute;overflow:hidden;background:#fff;box-shadow:0 ${n(18 * unit)}px ${n(60 * unit)}px #000a,0 0 0 ${n(1 * unit)}px #ffffff24}
.shot.phone{box-shadow:0 ${n(18 * unit)}px ${n(60 * unit)}px #000a,0 0 0 ${n(7 * unit)}px #1b1b20,0 0 0 ${n(8.5 * unit)}px #3a3a44}
.bar{position:relative;display:flex;align-items:center;gap:${n(7 * unit)}px;padding:0 ${n(13 * unit)}px;background:#e9e9ee;box-sizing:border-box}
.bar i{display:block;width:${n(dot)}px;height:${n(dot)}px;border-radius:50%;background:#ff5f57}
.bar i+i{background:#febc2e}
.bar i+i+i{background:#28c840}
.bar span{display:block;flex:1;height:${n(18 * unit)}px;margin-left:${n(10 * unit)}px;border-radius:${n(9 * unit)}px;background:#fff}
.view{position:relative;overflow:hidden}
.page{position:absolute;left:0;top:0;width:100%;isolation:isolate}
.page img{position:absolute;inset:0;display:block;width:100%;height:100%}
.rp-fit{position:absolute;left:0;top:0;transform-origin:0 0;isolation:isolate}
.rp-pop{position:absolute;z-index:2;overflow:hidden;border-radius:${n(6 * unit)}px}
.rp-whole{position:absolute;inset:0}
.rp-whole img{position:absolute;inset:0;display:block;width:100%;height:100%}
.rp-ty{position:absolute;z-index:2147483001;box-sizing:border-box;overflow:hidden;white-space:nowrap;text-align:left;padding:0 2px;letter-spacing:normal;font-weight:400}
.mark{position:absolute;z-index:3;box-sizing:border-box;border:${n(2.5 * unit)}px solid ${ACCENT};border-radius:${n(7 * unit)}px;box-shadow:0 0 0 ${n(4 * unit)}px ${ACCENT}33,0 0 ${n(22 * unit)}px ${ACCENT}73}
.ring{position:absolute;z-index:4;width:${n(ring)}px;height:${n(ring)}px;margin:${n(-ring / 2)}px 0 0 ${n(-ring / 2)}px;border-radius:50%;border:${n(3 * unit)}px solid #fff;box-shadow:0 0 ${n(10 * unit)}px ${ACCENT}}
.cursor{position:absolute;z-index:5;left:0;top:0;width:${n(26 * unit)}px;height:${n(26 * unit)}px;margin:${n(-2 * unit)}px 0 0 ${n(-3 * unit)}px;transform-origin:${n(3 * unit)}px ${n(2 * unit)}px;filter:drop-shadow(0 ${n(2 * unit)}px ${n(3 * unit)}px #000a)}
.cursor svg{display:block;width:100%;height:100%}
.cursor.tap{width:${n(40 * unit)}px;height:${n(40 * unit)}px;margin:${n(-20 * unit)}px 0 0 ${n(-20 * unit)}px;transform-origin:50% 50%;border-radius:50%;background:#ffffff59;border:${n(2 * unit)}px solid #ffffffd9;box-sizing:border-box}`;
  return {html, css: css + pageStyles, tracks, tourLayers: layers};
}
