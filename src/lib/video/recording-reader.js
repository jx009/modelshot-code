// 在用户自己的浏览器里读一段操作录屏：每隔 0.25 秒看一眼录屏上显示的画面，挑出每一步的画面，再把这些画面按原尺寸存成图片。
// 同一段录屏不管读多少次，看到的都是同样的画面，挑出来的也就一样。
// 录屏本身不上传，声音不用。只依赖 recording.js，不依赖页面上的其他代码。
import {analysisSize, both, changeBox, ignoredBox, CLIP_SECONDS, createPicker, frameName, grayOf, identical, readingRate, SAMPLE} from "./recording.js";

// 播放的速度，从快到慢。用哪个看哪个最省时间（readingRate）；这台电脑跟不上就放慢。
const RATES = [8, 4, 2, 1];
// 不播、一格一格定位着读的时候，每读这么多格重新算一次该怎么读。
const STRIDE = 40;
// 看的时刻比格子靠后一点点：很多录屏的画面正好落在 0.25 秒的整数倍上，踩在边上时“这一刻显示的是哪张”说不准。
const NUDGE = .005;
// 攒够这么多秒需要回头看的格子就回头看一次。比“看够多久才认定有一块一直在动”长，免得白看。
const CHUNK = 24;
// 两张画面之间隔了这么久、浏览器又丢了画面，中间每隔几格抽一格回头看。
const LONG = 1, PROBE = 4;
// 每回头看这么多格，重新算一次“接着回头看”和“放慢重读”哪个划算。
const TRIAL = 4;
// 相邻两张画面的间隔不超过“一张画面的时长”的这么多倍，中间就没有漏掉的画面。
const NEXT = 1.2;
// 导出的画面最长边。再大对看清界面没有帮助，只会让上传变慢。
const OUTPUT_SIDE = 2560;
const THUMB = 192;

// code：format 浏览器读不了这种录屏；long 超过时长上限（seconds 是实际长度）；
//       still 从头到尾画面没变；stuck 读到一半读不下去；stopped 用户取消。
export class ClipError extends Error {
  constructor(code, detail) { super(code); this.name = "ClipError"; this.code = code; Object.assign(this, detail); }
}

function heard(target, name, ms) {
  return new Promise((resolve, reject) => {
    const done = () => { clear(); resolve(true); }, fail = () => { clear(); reject(new ClipError("format")); };
    const timer = setTimeout(() => { clear(); resolve(false); }, ms);
    const clear = () => { clearTimeout(timer); target.removeEventListener(name, done); target.removeEventListener("error", fail); };
    target.addEventListener(name, done);
    target.addEventListener("error", fail);
  });
}
const sheet = (w, h) => Object.assign(document.createElement("canvas"), {width: w, height: h});
const visible = () => document.visibilityState !== "hidden";
function untilVisible(signal) {
  if (visible()) return Promise.resolve();
  return new Promise(resolve => {
    const check = () => { if (visible() || signal?.aborted) { document.removeEventListener("visibilitychange", check); signal?.removeEventListener("abort", check); resolve(); } };
    document.addEventListener("visibilitychange", check);
    signal?.addEventListener("abort", check);
  });
}

// 跳到某一刻，等那一刻的画面真的出来。返回那张画面开始显示的时刻（不知道就是 null）。
function seekTo(video, time) {
  return new Promise((resolve, reject) => {
    let shown = false, landed = false, grace = 0, handle = 0, frame = null;
    const clear = () => { clearTimeout(timer); clearTimeout(grace); video.removeEventListener("seeked", seeked); video.removeEventListener("error", broke); if (handle) video.cancelVideoFrameCallback?.(handle); };
    const end = () => { clear(); resolve(frame); };
    const broke = () => { clear(); reject(new ClipError("format")); };
    // 到位时画面通常已经出来了；没出来就再等一下。
    const seeked = () => {
      landed = true;
      if (shown) end();
      else if (video.requestVideoFrameCallback) grace = setTimeout(end, 120);
      else requestAnimationFrame(() => requestAnimationFrame(end));
    };
    const timer = setTimeout(() => { clear(); reject(new ClipError("stuck")); }, 20000);
    if (video.requestVideoFrameCallback) handle = video.requestVideoFrameCallback((now, info) => {
      handle = 0; shown = true;
      // 这张画面开始显示的时刻。跳之前残留的通知不算。
      if (info.mediaTime <= time + .001 && info.mediaTime > time - 1) frame = info.mediaTime;
      if (landed) end();
    });
    video.addEventListener("seeked", seeked);
    video.addEventListener("error", broke);
    video.currentTime = time;
  });
}

// 打开一段录屏，确认浏览器读得了、没有超过时长。用完必须调 close()。
export async function openClip(file, limit = CLIP_SECONDS) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  Object.assign(video, {muted: true, defaultMuted: true, playsInline: true, preload: "auto", disableRemotePlayback: true});
  // 要放在页面上浏览器才会真的出画面，但不需要让人看见。
  video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1";
  video.setAttribute("aria-hidden", "true");
  document.body.append(video);
  const close = () => { try { video.pause(); video.removeAttribute("src"); video.load(); } catch {} video.remove(); URL.revokeObjectURL(url); };
  try {
    const loaded = heard(video, "loadeddata", 20000);
    video.src = url;
    if (!await loaded && video.readyState < 1) throw new ClipError("format");
    if (!video.videoWidth || !video.videoHeight) throw new ClipError("format");
    let seconds = video.duration;
    if (!Number.isFinite(seconds)) {
      // 浏览器自己录的 WebM 文件头里常常没写总长，跳到很后面才知道。
      await seekTo(video, 1e7).catch(() => {});
      seconds = Number.isFinite(video.duration) ? video.duration : video.currentTime;
      await seekTo(video, 0);
    }
    if (!(seconds > 0)) throw new ClipError("format");
    if (seconds > limit + 1) throw new ClipError("long", {seconds});
    return {video, file, seconds, w: video.videoWidth, h: video.videoHeight, close};
  } catch (error) {
    close();
    throw error instanceof ClipError ? error : new ClipError("format");
  }
}

// 这段录屏一张画面显示多久。原速播一小会儿，这时浏览器一张都不漏；间隔不均匀（有的录屏画面不动时不存画面）就返回 0。
function frameGap(video) {
  if (!visible()) return Promise.resolve(0);
  return new Promise(resolve => {
    const gaps = [];
    let before = null, done = false;
    const end = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { video.pause(); } catch {}
      const least = Math.min(...gaps), most = Math.max(...gaps);
      resolve(gaps.length >= 5 && most <= least * 1.25 ? least : 0);
    };
    const timer = setTimeout(end, 900);
    const each = (now, info) => {
      if (done) return;
      if (before !== null && info.mediaTime > before) gaps.push(info.mediaTime - before);
      before = info.mediaTime;
      if (gaps.length >= 10) end(); else video.requestVideoFrameCallback(each);
    };
    video.requestVideoFrameCallback(each);
    video.playbackRate = 1;
    video.play().catch(end);
  });
}

// 给每个格子（每 0.25 秒一格）定下“这一刻录屏上显示的画面”，一格一格交给 take。
// 快进播放时浏览器会跳过很多画面，每次跳过哪些并不固定；如果看到哪张就用哪张，同一段录屏每次读出来的结果都不一样，
// 停得短的步骤时有时无。所以每一格都要是“这一刻真正显示的那张”：
// 一个格子前后看到的两张画面相同，中间也就是这张，直接用；两张紧挨着、中间没有别的画面，前一张就是，也直接用；
// 否则说明画面正在变、中间还有没看到的，这一格要回头精确定位去看（定位到同一刻，得到的总是同一张）。
// 定位便宜的录屏快进着读、多回头；定位贵的（大尺寸）慢点读、一张不漏、少回头。
// look() 看一眼此刻的画面；thumb() 留一张此刻的小图；same(a, b) 两张画面是不是同一张；
// take(gray, time, thumb) 收下一格，返回 false 表示不用往下读了（要换个读法从头再来）；
// scout(gray, time) 快进时看到的先过一遍（还没核对过），返回 false 同 take。
async function gridRead(video, seconds, {look, thumb, same, take, scout, signal, onPause}) {
  const total = Math.max(1, Math.ceil((seconds - .05) / SAMPLE)), moment = k => k * SAMPLE + NUDGE;
  const dropped = () => video.getVideoPlaybackQuality?.().droppedVideoFrames;
  let next = 0, level = 0, slowest = 0, prev = null, gap = 0, cost = 0, timed = 0, crossed = 0, differed = 0, scouted = 0;
  const settle = async () => {
    if (!visible()) { onPause(true); await untilVisible(signal); onPause(false); }
    if (signal?.aborted) throw new ClipError("stopped");
  };
  const jump = async time => {
    const began = performance.now(), landed = await seekTo(video, time);
    // 定位有快有慢（看离上一个完整画面多远），取平均。
    cost = (cost * timed + (performance.now() - began) / 1000) / ++timed;
    return landed;
  };
  const exact = async k => { await jump(moment(k)); return {gray: look(), thumb: thumb()}; };
  // 接下来怎么读：定下播放的速度 level；返回 true 表示不播了，一格一格定位更快。
  const choose = () => {
    const best = readingRate([0, ...RATES], frame, cost, crossed > 40 ? differed / crossed : .5);
    if (best) level = Math.max(slowest, best - 1);
    return !best;
  };
  // 先量两样东西：回头定位一次要多久，一张画面显示多久。
  // 定位要量挨着的几格（读的时候就是这样一格一格回头看的）；先跳过去的那一下很慢，不算。
  await settle();
  await seekTo(video, seconds * .4);
  for (const step of [1, 2, 3]) await jump(Math.max(0, Math.min(seconds * .4 + step * SAMPLE, seconds - .1)));
  await seekTo(video, 0);
  let frame = await frameGap(video);
  // 从 prev 那张画面开始播，一格一格往下定。能直接定下来的当场交给 take；
  // 遇到要回头看的就先攒着，攒够一段（或者播完）停下。返回 {items: 攒着的格子, halted: take 说不用读了}。
  const play = () => new Promise((resolve, reject) => {
    const items = [], from = prev.t;
    let done = false, halted = false, position = -1, moved = performance.now(), frames = 0;
    const finish = error => {
      if (done) return;
      done = true;
      clearInterval(watch);
      document.removeEventListener("visibilitychange", seen);
      signal?.removeEventListener("abort", stop);
      video.removeEventListener("ended", ended);
      video.removeEventListener("error", broke);
      try { video.pause(); } catch {}
      // 这台电脑跟不上这个速度（两张画面之间隔得太久），之后放慢。
      if (!error && frames > 8 && (prev.t - from) / frames > 2 * SAMPLE && slowest < RATES.length - 1) slowest++;
      error ? reject(error) : resolve({items, halted});
    };
    const halt = () => { halted = true; finish(); return false; };
    const start = () => {
      video.playbackRate = RATES[level];
      moved = performance.now();
      video.play().catch(() => { if (!done && visible()) finish(new ClipError("format")); });
    };
    // 落在 prev 和刚看到的这张（until）之间的格子：那一刻显示的是 prev。
    // sure：这是确定的；group：不那么确定，同一组里抽几格回头看。
    const assign = (until, sure, group) => {
      while (next < total && moment(next) < until) {
        const item = {k: next++, gray: prev.gray, thumb: prev.thumb, sure, group};
        // 放慢重读的那几格已经先过了一遍，不再来。
        if (item.k >= scouted) { scouted = item.k + 1; if (scout(item.gray, item.k * SAMPLE) === false) return halt(); }
        if (sure && !items.length) { if (take(item.gray, item.k * SAMPLE, item.thumb) === false) return halt(); }
        else items.push(item);
      }
      return true;
    };
    const each = (now, info) => {
      if (done) return;
      video.requestVideoFrameCallback(each);
      const t = info.mediaTime;
      moved = performance.now();
      if (t <= prev.t) return;
      const gray = look(), drops = dropped(), alike = same(prev.gray, gray);
      frames++;
      // 比量出来的间隔还短：这段录屏的画面间隔并不均匀，按最短的算。
      if (frame && prev.at !== null && t - prev.at < frame / 1.25) frame = t - prev.at;
      // 两张紧挨着，中间没有别的画面。
      const close = frame > 0 && prev.at !== null && t - prev.at <= frame * NEXT;
      // 隔了很久、浏览器又确实丢了画面：两头一样也不放心。
      const long = t - prev.t > LONG && (drops === undefined || drops > prev.drops);
      if (moment(next) < t) { crossed++; if (!alike) differed++; }
      if (!assign(t, close || (alike && !long), alike && long && !close ? ++gap : 0)) return;
      // 画面没变就接着拿原来那张比：这样一点一点的渐变累计起来也看得出来。
      prev = alike ? {...prev, t, at: t, drops} : {t, at: t, gray, thumb: thumb(), drops};
      // 读着读着情况变了（画面动得多了或少了），换个更合适的速度。
      if (frames % 120 === 0) { const before = level; choose(); if (level !== before) video.playbackRate = RATES[level]; }
      if (next >= total || (items.length && (next - items[0].k) * SAMPLE >= CHUNK)) finish();
    };
    // 片尾：最后看到的那张之后也许还有没看到的画面，抽几格回头看。
    const tail = () => { if (!done && assign(Infinity, false, ++gap)) finish(); };
    const ended = () => setTimeout(tail, 60);
    const broke = () => finish(new ClipError("format"));
    const stop = () => finish(new ClipError("stopped"));
    // 页面切到后台时浏览器不再出画面，先停下，回来接着读。
    const seen = () => {
      if (done) return;
      if (!visible()) { video.pause(); onPause(true); }
      else { onPause(false); start(); }
    };
    const watch = setInterval(() => {
      if (done || !visible()) { moved = performance.now(); return; }
      if (video.currentTime !== position) { position = video.currentTime; moved = performance.now(); return; }
      if (performance.now() - moved < 15000) return;
      // 有的文件到了结尾不报“播完了”。
      if (video.currentTime >= seconds - 1.5) tail(); else finish(new ClipError("stuck"));
    }, 1000);
    video.addEventListener("ended", ended);
    video.addEventListener("error", broke);
    document.addEventListener("visibilitychange", seen);
    signal?.addEventListener("abort", stop);
    if (signal?.aborted) return stop();
    video.requestVideoFrameCallback(each);
    if (visible()) start(); else onPause(true);
  });
  let last = null;
  while (next < total) {
    await settle();
    // 画面几乎一直在变、定位又便宜：不播了，一格一格定位着读一小段，再看情况。
    if (next && choose()) {
      for (let n = 0; n < STRIDE && next < total; n++) {
        await settle();
        const k = next++, real = await exact(k);
        if (last) { crossed++; if (!same(last, real.gray)) differed++; }
        last = real.gray;
        if (k >= scouted) { scouted = k + 1; if (scout(real.gray, k * SAMPLE) === false) return; }
        if (take(real.gray, k * SAMPLE, real.thumb) === false) return;
      }
      continue;
    }
    last = null;
    // 回到上一格（刚开始就是开头）：那一刻的画面是确定的，从它接着播。
    const at = Math.max(0, next - 1), landed = await jump(moment(at));
    prev = {t: moment(at), at: landed, gray: look(), thumb: thumb(), drops: dropped()};
    if (!next) {
      next = scouted = 1;
      if (scout(prev.gray, 0) === false || take(prev.gray, 0, prev.thumb) === false) return;
      if (next >= total) return;
    }
    const {items, halted} = await play();
    if (halted) return;
    // 抽查：不那么确定的那几组，每隔一秒回头看一格；有一格不一样，整组都要看。
    const groups = new Map();
    for (const item of items) if (item.group) groups.set(item.group, [...(groups.get(item.group) || []), item]);
    for (const members of groups.values()) {
      let clean = true;
      for (const [i, item] of members.entries()) {
        if (i % PROBE !== PROBE - 1 && i !== members.length - 1) continue;
        await settle();
        const real = await exact(item.k);
        if (!same(item.gray, real.gray)) clean = false;
        Object.assign(item, real, {sure: true});
        if (!clean) break;
      }
      if (clean) for (const item of members) item.sure = true;
    }
    const played = level;
    let tried = 0;
    for (const item of items) {
      if (!item.sure) {
        // 回头看了几格，发现这段录屏定位很慢、不如放慢重读划算：剩下的不一格一格看了，从这里放慢重读。
        if (tried && tried % TRIAL === 0 && !choose() && level > played) { next = item.k; break; }
        await settle();
        Object.assign(item, await exact(item.k), {sure: true});
        tried++;
      }
      if (take(item.gray, item.k * SAMPLE, item.thumb) === false) return;
    }
  }
}

// 浏览器不支持“每出一张画面就通知”时的慢办法：每一格都精确定位去看。
async function seekRead(video, seconds, {look, thumb, take, signal, onPause}) {
  for (let k = 0; k * SAMPLE < seconds - .05; k++) {
    if (!visible()) { onPause(true); await untilVisible(signal); onPause(false); }
    if (signal?.aborted) throw new ClipError("stopped");
    await seekTo(video, k * SAMPLE + NUDGE);
    if (take(look(), k * SAMPLE, thumb()) === false) return;
  }
}

// 把整段录屏读一遍，返回分好的时段（交给 pickFrames 去挑）。
// onProgress({time, found, paused, frame, again})：读到第几秒、已经找到几个画面；刚找到一个画面时带它的小图 frame: {at, src}。
// 录屏里有一块一直在动（摄像头小窗）时会从头再读一遍、不看那一块：这时先报一次 again: true，之前报的画面作废。
// 返回的 ignored 是那一块的位置 [左, 上, 宽, 高]（没有就是 null）；restless 是画面有多大比例的时间停不下来。
export async function readClip(clip, {signal, onProgress = () => {}} = {}) {
  const {video, seconds} = clip, {w, h} = analysisSize(clip.w, clip.h);
  const canvas = sheet(w, h), ctx = canvas.getContext("2d", {willReadFrequently: true});
  const tw = Math.min(THUMB, w), th = Math.max(1, Math.round(h / w * tw));
  const small = sheet(tw, th), pen = small.getContext("2d", {willReadFrequently: true});
  let picker = createPicker(w, h), first = createPicker(w, h), overlay = null;
  let found = 0, told = 0, time = 0, before = null;
  const tell = extra => { told = performance.now(); onProgress({time, found, ...extra}); };
  const look = () => { ctx.drawImage(video, 0, 0, w, h); return grayOf(ctx.getImageData(0, 0, w, h).data); };
  // 此刻画布上那张画面的小图。
  const thumb = () => { pen.drawImage(canvas, 0, 0, tw, th); return pen.getImageData(0, 0, tw, th); };
  const take = (gray, at, picture) => {
    time = at;
    const ended = picker.push(gray, at);
    if (!overlay && picker.overlay) { overlay = picker.overlay; return false; }
    // before 是上一格的小图，也就是刚结束的那一段最后的样子。
    if (ended && before) {
      pen.putImageData(before, 0, 0);
      found++;
      tell({frame: {at: ended.at, src: small.toDataURL("image/jpeg", .7)}});
    }
    else if (performance.now() - told > 150) tell();
    before = picture;
  };
  // 第一遍读的时候，快进看到的画面先过一遍，尽早发现“有一块一直在动”，免得白白回头去核对。
  const scout = (gray, at) => {
    if (overlay || !first) return;
    first.push(gray, at);
    if (first.overlay) { overlay = first.overlay; return false; }
  };
  const options = {look, thumb, take, scout, signal, same: (a, b) => identical(a, b, picker.ignore),
    onPause: paused => tell({paused})};
  const pass = async () => video.requestVideoFrameCallback ? gridRead(video, seconds, options) : seekRead(video, seconds, options);
  await pass();
  let runs = overlay ? null : picker.finish(seconds);
  // 读到一半（或读完才）发现有一块一直在动：不看它，从头再读一遍。
  if (!overlay && picker.overlay) overlay = picker.overlay;
  if (overlay && (!runs || picker.overlay)) {
    picker = createPicker(w, h, overlay);
    found = 0; time = 0; before = null;
    onProgress({time: 0, found: 0, again: true});
    first = null;
    await pass();
    runs = picker.finish(seconds);
  }
  time = seconds;
  tell();
  const quiet = runs.reduce((sum, run) => sum + (run.end - run.start >= 1 ? run.end - run.start : 0), 0);
  return {runs, w, h, ignored: ignoredBox(runs.findLast(run => run.ignore)?.ignore ?? null), restless: Number((1 - Math.min(1, quiet / seconds)).toFixed(3))};
}

// 把视频此刻的画面按原尺寸存成一张图片。
async function snapshot(video, clipName, time) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) throw new ClipError("stuck");
  const scale = Math.min(1, OUTPUT_SIDE / Math.max(w, h));
  const canvas = sheet(Math.round(w * scale), Math.round(h * scale));
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .92));
  if (!blob) throw new ClipError("stuck");
  return new File([blob], frameName(clipName, time) + ".jpg", {type: "image/jpeg"});
}
async function still(clip, time) {
  // 和分析时看的是同一刻，存下来的才是挑中的那张。
  await seekTo(clip.video, Math.min(Math.max(0, time + NUDGE), Math.max(0, clip.seconds - .001)));
  return snapshot(clip.video, clip.file.name, time);
}

// 把挑好的画面按原尺寸存成图片。frames 是 pickFrames 的结果；size 是 readClip 返回的分析尺寸。
// 返回 [{at, file, change}]：change 是它和上一张相比变了的那一块（比例），没有就是 null。
export async function exportFrames(clip, frames, size, {signal, onProgress = () => {}} = {}) {
  const out = [];
  for (const [i, frame] of frames.entries()) {
    await untilVisible(signal);
    if (signal?.aborted) throw new ClipError("stopped");
    out.push({at: frame.at, file: await still(clip, frame.at), change: i ? changeBox(frames[i - 1].gray, frame.gray, size.w, size.h, both(frames[i - 1].ignore, frame.ignore)) : null,
      ...(frame.ignore ? {cam: ignoredBox(frame.ignore)} : {})});
    onProgress({saved: i + 1, total: frames.length});
  }
  return out;
}

// 作者在“找回漏掉的画面”里自己停在某一刻：把那个播放器此刻的画面存下来。
export const currentFrame = (video, clipName) => snapshot(video, clipName, video.currentTime);
