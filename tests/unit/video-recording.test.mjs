import {expect, it} from "vitest";
import {both, changeBox, changed, clock, createPicker, frameName, ignoredBox, isClip, pickFrames, analysisSize, SAMPLE, readingRate} from "../../src/lib/video/recording.js";

const W = 320, H = 180;
// 一张灰底画面，上面可以放几个亮块：[左, 上, 宽, 高]。
function picture(...blocks) {
  const gray = new Uint8Array(W * H).fill(40);
  for (const [left, top, width, height, value = 220] of blocks) {
    for (let y = top; y < top + height; y++) gray.fill(value, y * W + left, y * W + left + width);
  }
  return gray;
}
const pointer = (x, y) => [x, y, 6, 9, 250];
// 按固定间隔把一串“画面停多久”喂给分段器。
function read(parts) {
  const picker = createPicker();
  const live = [];
  let time = 0;
  for (const [seconds, make] of parts) {
    for (let t = 0; t < seconds - 1e-9; t += SAMPLE, time += SAMPLE) {
      const ended = picker.push(typeof make === "function" ? make(t) : make, Number(time.toFixed(3)));
      if (ended) live.push(ended.at);
    }
  }
  return {runs: picker.finish(time), live, seconds: time};
}

const home = picture([20, 20, 120, 30]);
const menu = picture([20, 20, 120, 30], [20, 60, 120, 80]);
const form = picture([160, 20, 140, 140]);

it("tells a recording from other files and sizes the analysis picture", () => {
  expect(isClip({type: "video/mp4", name: "a.mp4"})).toBe(true);
  expect(isClip({type: "", name: "录屏.MOV"})).toBe(true);
  expect(isClip({type: "image/png", name: "a.png"})).toBe(false);
  expect(isClip({type: "", name: "notes.md"})).toBe(false);
  expect(analysisSize(1920, 1080)).toEqual({w: 640, h: 360});
  expect(analysisSize(480, 960)).toEqual({w: 480, h: 960});
  expect(clock(69.4)).toBe("1:09");
  expect(frameName("新建合同.mp4", 69)).toBe("新建合同 1:09");
});

it("takes one picture for every stretch where the screen stood still, just before it changes", () => {
  const {runs, live} = read([[3, home], [2, menu], [4, form]]);
  const {frames, found, relaxed} = pickFrames(runs);
  expect(frames.map(frame => [frame.start, frame.end, frame.at])).toEqual([[0, 3, 2.75], [3, 5, 4.75], [5, 9, 8.75]]);
  expect([found, relaxed]).toEqual([3, false]);
  // 边读边报：前两段在后一段开始时就知道了，最后一段要等读完。
  expect(live).toEqual([2.75, 4.75]);
});

it("does not treat a moving pointer as a change, and keeps the pointer where it rested", () => {
  const {runs} = read([[3, t => picture([20, 20, 120, 30], pointer(30 + t * 60, 100))], [2, menu]]);
  const {frames} = pickFrames(runs);
  expect(frames).toHaveLength(2);
  // 第一张是换画面前的最后一眼：鼠标已经挪到了最后的位置。
  expect(changed(frames[0].gray, picture([20, 20, 120, 30], pointer(30 + 2.75 * 60, 100)))).toBe(0);
});

it("drops transitions and flashes, and joins the stretches around a flash that end on the same picture", () => {
  const spinner = picture([140, 70, 40, 40]);
  const {runs} = read([[2, home], [.5, spinner], [2, home], [.25, spinner], [3, form]]);
  const {frames} = pickFrames(runs);
  expect(frames.map(frame => [frame.start, frame.end])).toEqual([[0, 4.5], [4.75, 7.75]]);
});

it("starts a new step when typing has changed enough of the screen", () => {
  // 每一眼多出一个字：单看相邻两眼变化很小，累计起来就是另一个画面了。
  const typing = t => picture([20, 20, 120, 30], [160, 100, 8 + Math.round(t / SAMPLE) * 8, 12]);
  const {runs} = read([[2, home], [4, typing], [2, typing(4)]]);
  const {frames} = pickFrames(runs);
  expect(frames.length).toBeGreaterThanOrEqual(2);
  expect(changed(frames.at(-1).gray, typing(4))).toBe(0);
});

it("counts a stretch up to the next different picture, for recordings that store nothing while the screen is still", () => {
  const picker = createPicker();
  // 0 秒一张，之后 6 秒什么都没存，6 秒时出现新画面，再之后直到 10 秒片尾都没有画面。
  picker.push(home, 0);
  picker.push(menu, 6);
  const {frames} = pickFrames(picker.finish(10));
  expect(frames.map(frame => [frame.start, frame.end, frame.at])).toEqual([[0, 6, 0], [6, 10, 6]]);
});

it("raises the bar until the pictures fit, and says so", () => {
  const steps = Array.from({length: 8}, (_, i) => [i % 2 ? 1 : 3, picture([10 + i * 36, 40, 30, 60])]);
  const {runs} = read(steps);
  expect(pickFrames(runs).frames).toHaveLength(8);
  const fitted = pickFrames(runs, 5);
  // 放得下 5 张：停了 3 秒的 4 段都在，只停 1 秒的留一段。
  expect(fitted.frames.map(frame => frame.end - frame.start).sort()).toEqual([1, 3, 3, 3, 3]);
  expect([fitted.found, fitted.relaxed]).toEqual([8, true]);
  expect(pickFrames(runs, 2).frames).toHaveLength(2);
});

it("finds the part of the screen that changed and ignores where the pointer was and went", () => {
  const before = picture([20, 20, 120, 30], pointer(40, 30));
  const after = picture([20, 20, 120, 30], [20, 64, 120, 80], pointer(280, 150));
  const [left, top, width, height] = changeBox(before, after, W, H);
  expect(left * W).toBeLessThanOrEqual(20);
  expect((left + width) * W).toBeGreaterThanOrEqual(140);
  expect((left + width) * W).toBeLessThan(200);
  expect(top * H).toBeLessThan(65);
  expect((top + height) * H).toBeGreaterThanOrEqual(144);
  expect((top + height) * H).toBeLessThanOrEqual(160);
  // 只有鼠标挪了：没有变化。
  expect(changeBox(picture(pointer(40, 30)), picture(pointer(200, 120)), W, H)).toBeNull();
});

// —— 画面里一直在动的那一块（摄像头小窗） ——
// 右下角 96×64 的小窗，每一眼都不一样；其余部分照 make 给的来。
function withCam(make, tick) {
  const gray = Uint8Array.from(make);
  for (let y = 108; y < 172; y++) for (let x = 216; x < 312; x++) gray[y * W + x] = ((x * 7 + y * 13 + tick * 53) % 5) * 50;
  return gray;
}
// 像读录屏的代码那样读：第一遍照常读，发现有一块一直在动就带着它从头再读一遍。
function readTwice(parts, {size = true} = {}) {
  const frames = [];
  let time = 0;
  for (const [seconds, make] of parts) for (let t = 0; t < seconds - 1e-9; t += SAMPLE, time += SAMPLE) frames.push([make(frames.length), Number(time.toFixed(3))]);
  const pass = ignore => {
    const picker = size ? createPicker(W, H, ignore) : createPicker();
    for (const [gray, at] of frames) { picker.push(gray, at); if (!ignore && picker.overlay) return {picker, stopped: at}; }
    return {picker, runs: picker.finish(time)};
  };
  const first = pass(null);
  const overlay = first.picker.overlay;
  if (!overlay) return {...first, overlay: null, seconds: time};
  return {...pass(overlay), overlay, noticed: first.stopped ?? time, seconds: time};
}

it("notices a camera picture that never stops moving and reads again without it", () => {
  const parts = [[8, i => withCam(home, i)], [6, i => withCam(menu, i)], [10, i => withCam(form, i)], [6, i => withCam(home, i)]];
  // 不留意小窗：画面从来不停，一段也分不出来。
  expect(pickFrames(readTwice(parts, {size: false}).runs).frames).toHaveLength(0);
  const {runs, overlay, noticed} = readTwice(parts);
  // 看够 20 秒就下结论，不用等读完。
  expect(noticed).toBeGreaterThanOrEqual(20);
  expect(noticed).toBeLessThan(22);
  const [left, top, width, height] = ignoredBox(overlay);
  // 小窗在 216..312 × 108..172，往外多盖一圈。
  expect(left * W).toBeLessThanOrEqual(216);
  expect(top * H).toBeLessThanOrEqual(108);
  expect((left + width) * W).toBeGreaterThanOrEqual(312);
  expect((top + height) * H).toBeGreaterThanOrEqual(172);
  expect(width * height).toBeLessThan(.25);
  const {frames} = pickFrames(runs);
  expect(frames.map(frame => [frame.start, frame.end])).toEqual([[0, 8], [8, 14], [14, 24], [24, 30]]);
  expect(frames.every(frame => frame.ignore)).toBe(true);
  // 两张画面之间变了哪一块：小窗里的不算。
  const [l, t, w, h] = changeBox(frames[0].gray, frames[1].gray, W, H, both(frames[0].ignore, frames[1].ignore));
  expect((l + w) * W).toBeLessThanOrEqual(160);
  expect(t * H).toBeGreaterThanOrEqual(48);
  expect((t + h) * H).toBeLessThanOrEqual(144);
});

it("also notices the camera picture in a recording shorter than twenty seconds", () => {
  const {runs, overlay, noticed, seconds} = readTwice([[5, i => withCam(home, i)], [5, i => withCam(menu, i)]]);
  expect(noticed).toBe(seconds);
  expect(overlay).toBeTruthy();
  expect(pickFrames(runs).frames.map(frame => [frame.start, frame.end])).toEqual([[0, 5], [5, 10]]);
});

it("leaves ordinary recordings exactly as they were", () => {
  // 作者在同一块地方连续操作了 8 秒（比如拖动、连着打字），前后都有停顿：这不是小窗。
  const busy = i => picture([20, 20, 120, 30], [160 + (i % 6) * 8, 60 + (i % 4) * 10, 60, 40]);
  const parts = [[6, () => home], [8, busy], [6, () => menu], [8, busy], [6, () => form]];
  const plain = readTwice(parts, {size: false}), watched = readTwice(parts);
  expect(watched.overlay).toBeNull();
  expect(watched.runs.map(run => [run.start, run.end])).toEqual(plain.runs.map(run => [run.start, run.end]));
  expect(watched.runs.every(run => run.ignore === null)).toBe(true);
  // 整个画面一直在变（比如全屏放视频）：那不是角落里的一小块，不能当没看见。
  const noise = i => { const gray = new Uint8Array(W * H); for (let k = 0; k < gray.length; k++) gray[k] = ((k * 7 + i * 53) % 5) * 50; return gray; };
  const film = readTwice([[30, noise]]);
  expect(film.overlay).toBeNull();
  expect(pickFrames(film.runs).frames).toHaveLength(0);
});

it("lets go of an area once it has been quiet for a long time", () => {
  // 小窗开了 30 秒后关掉，之后那块地方出现了新内容：过一阵要能看见。
  const shown = picture([20, 20, 120, 30], [220, 112, 88, 56]);
  const {runs} = readTwice([[30, i => withCam(home, i)], [40, () => home], [6, () => shown]]);
  const {frames} = pickFrames(runs);
  expect(frames.at(-1).start).toBe(70);
  expect(frames.at(-1).ignore).toBeNull();
});

const rates = [8, 4, 2, 1], at = (...given) => rates[readingRate(rates, ...given)];

it("reads fast and looks back often when looking back is cheap", () => {
  // 30 张每秒的小尺寸录屏，回头定位一次 70 毫秒，一半的格子在变。
  expect(at(1 / 30, .07, .5)).toBe(8);
  // 画面几乎不动：不管回头多贵，快进都划算。
  expect(at(1 / 30, .4, .02)).toBe(8);
});

it("slows down so that no picture is skipped when looking back is slow", () => {
  // 大尺寸录屏回头一次 0.4 秒：2 倍速下屏幕一秒 60 张正好一张不漏。
  expect(at(1 / 30, .4, .5)).toBe(2);
  expect(at(1 / 25, .4, .5)).toBe(2);
  // 60 张每秒的录屏，2 倍速也会漏一半，只有原速一张不漏。
  expect(at(1 / 60, .4, .6)).toBe(1);
});

it("stops playing and looks at every moment when nearly everything keeps changing", () => {
  const every = [0, ...rates], how = (...given) => every[readingRate(every, ...given)];
  // 小尺寸、噪点多的录屏：几乎每一格都得回头，快进白费。
  expect(how(1 / 25, .05, .85)).toBe(0);
  // 画面大半时间不动：快进。
  expect(how(1 / 25, .05, .2)).toBe(8);
  // 大尺寸：定位太慢，放慢着播。
  expect(how(1 / 30, .4, .85)).toBe(2);
});

it("never slows down when it cannot tell whether a picture was skipped", () => {
  // 画面间隔不均匀（不知道一张显示多久）：放慢也确认不了，照样得回头，那就快进。
  expect(at(0, .4, .5)).toBe(8);
  expect(at(0, .07, .9)).toBe(8);
});
