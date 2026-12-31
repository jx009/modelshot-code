import {expect, it} from "vitest";
import {cleanReplay, replayFrame, replayImages, replayLabel, replayScene, replayTimes, switchReplay} from "../../src/lib/video/replay-scene.js";
import {visualSources, referencedIds} from "../../src/lib/video/clip-sources.js";

const A = "asset_aaaaaaaaaaaaaaaa", B = "asset_bbbbbbbbbbbbbbbb", LONG = "asset_cccccccccccccccc";
const screens = {[A]: {w: 1280, h: 800, device: "desktop"}, [B]: {w: 1280, h: 800, device: "desktop"}, [LONG]: {w: 1280, h: 4000, device: "desktop"}};
const pictures = {[A]: "data:a", [B]: "data:b", [LONG]: "data:c"};
const scene = (steps, extra = {}) => ({duration: 8, narration: "先点击合同类型，再选择类型B。", replay: {screens, steps}, ...extra});
const cues = [{text: "先点击合同类型，", start: 0, end: 3}, {text: "再选择类型B。", start: 3, end: 6}];
const at = (tracks, target) => tracks.filter(track => track.target === target);

it("keeps only playable replay data", () => {
  expect(cleanReplay({screens, steps: [{image: A, box: [.1, .2, .3, .1], action: "drag", label: " 提交 ", extra: 1}]}))
    .toEqual({screens: {[A]: screens[A]}, steps: [{image: A, box: [.1, .2, .3, .1], action: "click", label: "提交"}]});
  expect(cleanReplay({screens, steps: [{image: A, box: [.9, .2, .3, .1]}]})).toBeNull();
  expect(cleanReplay({screens, steps: [{image: "missing_0000000000000"}]})).toBeNull();
  expect(cleanReplay({screens, steps: []})).toBeNull();
  expect(cleanReplay({screens, steps: Array(9).fill({image: A})})).toBeNull();
});

it("clicks when the narration names the control and switches screen after the click", () => {
  const result = replayScene(scene([
    {image: A, box: [.5, .25, .1, .04], label: "合同类型", say: "合同类型"},
    {image: B, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"},
  ]), 1280, 720, pictures, cues);
  expect(result.tourLayers).toEqual({replay0: A, replay1: B});
  const rings = result.tracks.filter(track => /^#r\d$/.test(track.target) && track.duration === .5);
  // “合同类型”在第一句的 3/8 处，“类型B”在第二句的 3/7 处。
  expect(rings[0].start).toBeCloseTo(3 * 3 / 8 + .12, 1);
  expect(rings[1].start).toBeCloseTo(3 + 3 * 3 / 7 + .12, 1);
  const second = at(result.tracks, "#s1").find(track => track.to.opacity === 1);
  expect(second.start).toBeCloseTo(rings[0].start + .08, 2);
  expect(result.html).toContain('data-film="replay1"');
  expect(result.html).toContain('class="bar"');
  // 镜头推近到控件：缩放大于 1，且控件中心落在画面内。
  const push = at(result.tracks, "#cam").find(track => track.to.scale > 1);
  expect(push.to.scale).toBeGreaterThan(1.2);
  const frame = replayFrame(screens[A], 1280, 720), x = frame.left + .55 * frame.width;
  expect(x * push.to.scale + push.to.x).toBeGreaterThan(0);
  expect(x * push.to.scale + push.to.x).toBeLessThan(1280);
});

it("spreads the steps evenly when the narration never names them", () => {
  const times = replayTimes([{}, {}, {}], [{text: "这里什么也没提到", start: 0, end: 8}], 8);
  expect(times).toHaveLength(3);
  expect(times[0]).toBeGreaterThanOrEqual(.8);
  expect(times[2]).toBeLessThanOrEqual(7.45);
  expect(times[1] - times[0]).toBeGreaterThanOrEqual(.85);
  expect(replayTimes(Array(8).fill({}), [], 2)).toBeNull();
});

it("scrolls a long page to the control and shows a screen without a cursor when there is nothing to click", () => {
  const long = replayScene(scene([{image: LONG, box: [.1, .8, .2, .01], label: "提交"}], {duration: 6}), 1280, 720, pictures, []);
  const frame = replayFrame(screens[LONG], 1280, 720);
  expect(frame.pageH).toBeGreaterThan(frame.viewH * 2);
  const scroll = at(long.tracks, "#g0").at(-1);
  expect(-scroll.to.y).toBeCloseTo(.805 * frame.pageH - frame.viewH * .45, 0);
  const still = replayScene(scene([{image: A}, {image: B}], {duration: 6}), 1280, 720, pictures, []);
  expect(still.html).not.toContain('id="cursor"');
  expect(at(still.tracks, "#s1").some(track => track.to.opacity === 1 && track.start > 0)).toBe(true);
});

it("fits phone and partial screenshots and falls back when a picture is missing or the shot is switched off", () => {
  const phone = replayFrame({w: 1170, h: 2532, device: "phone"}, 1280, 720);
  expect(phone.height).toBeLessThanOrEqual(720 * .9 + 1);
  expect(phone.bar).toBe(0);
  const partial = replayFrame({w: 300, h: 200, device: "partial"}, 1280, 720);
  expect(partial.scale).toBeLessThanOrEqual(1.6);
  const portrait = replayScene({duration: 5, replay: {screens: {[A]: {w: 1170, h: 2532, device: "phone"}}, steps: [{image: A, box: [.4, .5, .2, .05]}]}}, 720, 1280, pictures, []);
  expect(portrait.html).toContain("cursor tap");
  const one = scene([{image: A, box: [.5, .25, .1, .04]}]);
  expect(replayScene(one, 1280, 720, {}, cues)).toBeNull();
  expect(replayScene({...one, replay: switchReplay(one.replay, false)}, 1280, 720, pictures, cues)).toBeNull();
  expect(replayScene({...one, replay: switchReplay(switchReplay(one.replay, false), true)}, 1280, 720, pictures, cues)).not.toBeNull();
});

it("lists its screenshots as film media and describes the steps for people", () => {
  const shot = scene([{image: A, box: [.5, .25, .1, .04], label: "合同类型"}, {image: B, box: [.5, .4, .1, .04], label: "类型B", action: "type"}, {image: B}]);
  expect(replayImages(shot)).toEqual([A, B]);
  expect(visualSources(shot).map(source => source.imageId).filter(Boolean)).toEqual([A, B]);
  expect(referencedIds({scenes: [shot, {duration: 2, imageId: "asset_dddddddddddddddd"}]})).toEqual([A, B, "asset_dddddddddddddddd"]);
  expect(replayImages({...shot, replay: {...shot.replay, off: true}})).toEqual([]);
  expect(replayLabel(shot.replay)).toBe("点击「合同类型」 → 输入「类型B」");
  expect(replayLabel(shot.replay, false)).toBe("Click “合同类型” → Type in “类型B”");
});

// 截图重画成页面以后。
const page = {w: 1280, h: 800, html: '<div class="hd"><div class="f" data-c="1">请输入合同名称</div><div class="s" data-c="2">请选择</div></div>', css: ".hd{position:absolute;left:0;top:0}",
  crops: [[20, 10, 184, 36], [1100, 12, 32, 32]], controls: {1: [.3734, .3025, .1844, .03], 2: [.575, .3025, .1844, .03]},
  styles: {1: {paper: "#ffffff", size: 14, pad: 8, line: [487, 245, 98, 22]}, 2: {paper: "#1f2329", size: 14}}};

it("keeps a rebuilt page with the replay and drops one that is not shaped right", () => {
  const steps = [{image: A, box: [.5, .25, .1, .04], c: 1, action: "type", text: "年度设计服务合同"}, {image: B, c: 3}];
  const kept = cleanReplay({screens, steps, pages: {[A]: {...page, extra: 1, controls: {...page.controls, 0: [0, 0, 1, 1], 7: [.9, .9, .5, .5]}}, [B]: {...page, crops: [[1, 2, 3]]}, [LONG]: page}});
  expect(kept.pages).toEqual({[A]: page});
  expect(kept.steps[0].c).toBe(1);
  // 没有点击位置的一步不记控件。
  expect(kept.steps[1]).toEqual({image: B});
  expect(cleanReplay({screens, steps, pages: {[A]: {...page, html: ""}}}).pages).toBeUndefined();
});

it("plays the rebuilt page: real elements, the screenshot only through its windows, the pointer on the element itself", () => {
  const steps = [{image: A, box: [.1, .1, .1, .04], c: 2, label: "合同类型", say: "合同类型"}, {image: B, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"}];
  const result = replayScene(scene(steps, {replay: {screens, steps, pages: {[A]: page}}}), 1280, 720, pictures, cues);
  const frame = replayFrame(screens[A], 1280, 720);
  expect(result.html).toContain(`<div class="page" id="g0" style="height:${frame.pageH}px"><div class="rp-fit" style="transform:scale(${Number((frame.width / 1280).toFixed(5))})"><div class="pg pg0"><div class="screen"><div class="hd">`);
  // 原截图只填进两个窗口，不再铺满整页。另一张截图没有重画，照旧整张播放。
  expect(result.html.match(/data-film="replay0"/g)).toHaveLength(2);
  expect(result.html).toContain('<div class="page" id="g1" data-film="replay1"');
  expect(result.tourLayers).toEqual({replay0: A, replay1: B});
  expect(result.css).toContain(".pg0{position:absolute;left:0;top:0;width:1280px;height:800px");
  expect(result.css).toContain(".hd{position:absolute;left:0;top:0}");
  // 鼠标点的是页面上那个元素的位置，不是看图时估的位置。
  const click = at(result.tracks, "#cursor").find(track => track.duration > .1 && track.to.x);
  expect(click.to.x).toBeCloseTo(frame.left + (.575 + .1844 / 2) * frame.width, 0);
  expect(click.to.y).toBeCloseTo(frame.top + frame.bar + (.3025 + .015) * frame.pageH, 0);
});

it("types into a field one letter at a time and waits for the last letter before the screen changes", () => {
  const steps = [{image: A, box: [.37, .3, .18, .03], c: 1, action: "type", text: "年度<设计>合同", label: "合同名称", say: "合同类型"}, {image: B, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"}];
  const result = replayScene(scene(steps, {replay: {screens, steps, pages: {[A]: page}}}), 1280, 720, pictures, cues);
  // 字写在提示文字开始的地方，先盖住提示文字。
  expect(result.html).toContain('<div class="rp-ty" id="t0" style="left:485px;top:244px;min-width:104px;max-width:226.98px;height:20px;line-height:20px;font-size:14px;background:#ffffff;color:#1f2329">');
  expect(result.html).toContain('<span id="t0_2">&lt;</span>');
  const letters = result.tracks.filter(track => /^#t0_\d$/.test(track.target) && track.to.opacity === 1 && track.from.opacity === 0 && track.start > 0);
  expect(letters).toHaveLength(8);
  const click = result.tracks.find(track => track.target === "#r0" && track.duration === .5).start;
  expect(letters[0].start).toBeCloseTo(click + .28, 2);
  expect(letters.every((track, i) => !i || track.start > letters[i - 1].start)).toBe(true);
  // 打完最后一个字，下一张截图才出现；下一步操作仍在它之后。
  const second = at(result.tracks, "#s1").find(track => track.to.opacity === 1);
  expect(second.start).toBeGreaterThan(letters.at(-1).start + .2);
  const nextClick = result.tracks.find(track => track.target === "#r1" && track.duration === .5).start;
  expect(nextClick).toBeGreaterThan(second.start);
  // 深色输入框用浅色字。截图没重画时不打字，和以前一样点一下就走。
  const dark = [{...steps[0], c: 2}];
  expect(replayScene(scene(dark, {replay: {screens, steps: dark, pages: {[A]: page}}}), 1280, 720, pictures, cues).html).toContain("background:#1f2329;color:#f2f3f5");
  expect(replayScene(scene(steps), 1280, 720, pictures, cues).html).not.toContain("rp-ty");
});

// 点开菜单或弹窗：多出来的那一块单独弹出来。
it("pops the opened menu out of the control that was clicked, then settles on the next screenshot", () => {
  const change = {after: A, box: [.48, .2, .3, .3], appears: true};
  const steps = [{image: A, box: [.5, .22, .2, .04], label: "合同类型", say: "合同类型"}, {image: B, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"}];
  const opened = (extra = {}, list = steps) => replayScene(scene(list, {replay: {screens: {[A]: screens[A], [B]: {...screens[B], change: {...change, ...extra.change}}}, steps: list, ...extra.replay}}), 1280, 720, pictures, cues);
  const result = opened();
  const frame = replayFrame(screens[A], 1280, 720);
  // 弹出的那一块露出下一张截图的同一位置，从点击的地方长出来。
  expect(result.html).toContain(`<div class="rp-pop" id="p0" style="left:${Number((frame.left + .48 * frame.width).toFixed(2))}px;top:${Number((frame.top + frame.bar + .2 * frame.pageH).toFixed(2))}px;`);
  expect(result.html).toContain('<div class="rp-whole" data-film="replay1"></div>');
  expect(result.html).toMatch(/transform-origin:[\d.]+px [\d.]+px"/);
  const click = result.tracks.find(track => track.target === "#r0" && track.duration === .5).start;
  const pop = at(result.tracks, "#p0").find(track => track.to.opacity === 1 && track.duration > .1);
  expect(pop.start).toBeCloseTo(click + .08, 2);
  expect(pop.from.scale).toBeLessThan(1);
  // 整张图稍后才换，换完弹出的那一块就收掉。
  const second = at(result.tracks, "#s1").find(track => track.to.opacity === 1);
  expect(second.start).toBeCloseTo(pop.start + .2, 2);
  expect(at(result.tracks, "#p0").find(track => track.to.opacity === 0 && track.start > second.start)).toBeTruthy();
  // 重画过的页面：弹出的那一块里放的也是页面。
  const page = {w: 1280, h: 800, html: '<div class="m">类型A</div>', css: "", crops: [], controls: {}, styles: {}};
  expect(opened({replay: {pages: {[B]: page}}}).html).toContain('<div class="rp-fit" style="transform:scale(' + Number((frame.width / 1280).toFixed(5)) + ')"><div class="pg pg1"><div class="screen"><div class="m">类型A</div>');
  // 东西是收起来的、变的主要是被点的那个控件本身、不是上一张的下一个状态：都照旧整张切换。
  expect(opened({change: {appears: false}}).html).not.toContain("rp-pop");
  expect(opened({change: {box: [.49, .21, .22, .06]}}).html).not.toContain("rp-pop");
  expect(opened({change: {after: LONG}}).html).not.toContain("rp-pop");
  expect(cleanReplay({screens: {[A]: screens[A], [B]: {...screens[B], change: {...change, box: [.9, .9, .5, .5]}}}, steps}).screens[B].change).toBeUndefined();
  expect(cleanReplay({screens: {[A]: screens[A], [B]: {...screens[B], change}}, steps}).screens[B].change).toEqual(change);
});

it("draws no second pointer over a picture from a recording, and brings ours back on a rebuilt page", () => {
  const own = {[A]: {...screens[A], pointer: true}, [B]: screens[B]};
  expect(cleanReplay({screens: own, steps: [{image: A, box: [.5, .25, .1, .04]}]}).screens[A]).toEqual({w: 1280, h: 800, device: "desktop", pointer: true});
  // 只有录屏原画面：推近和高亮框照常，没有演示鼠标的移动和按下。
  const alone = replayScene({duration: 8, narration: "先点击合同类型。", replay: {screens: own, steps: [{image: A, box: [.5, .25, .1, .04], label: "合同类型", say: "合同类型"}]}}, 1280, 720, pictures, cues);
  expect(at(alone.tracks, "#cursor")).toEqual([]);
  expect(alone.html).toContain('class="mark"');
  expect(at(alone.tracks, "#cam").some(track => track.to.scale > 1.2)).toBe(true);
  expect(alone.tracks.some(track => /^#r\d$/.test(track.target))).toBe(true);
  // 第一步是录屏原画面，第二步是普通截图：演示鼠标先藏着，到第二步才出现并移过去。
  const mixed = replayScene({duration: 8, narration: "先点击合同类型，再选择类型B。", replay: {screens: own, steps: [
    {image: A, box: [.5, .25, .1, .04], label: "合同类型", say: "合同类型"}, {image: B, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"}]}}, 1280, 720, pictures, cues);
  const [hidden, ...cursor] = at(mixed.tracks, "#cursor");
  expect(hidden).toMatchObject({start: 0, to: {opacity: 0}});
  const appear = cursor.find(track => track.to.opacity === 1), move = cursor.find(track => track.to.x !== undefined);
  expect(appear.start).toBeGreaterThan(3);
  expect(move.start).toBeGreaterThanOrEqual(appear.start);
  expect(cursor.some(track => track.to.opacity === 0)).toBe(false);
  // 反过来：先在普通截图上点，再到录屏原画面，演示鼠标在那张画面出现时淡出。
  const back = replayScene({duration: 8, narration: "先点击合同类型，再选择类型B。", replay: {screens: {[B]: screens[B], [A]: own[A]}, steps: [
    {image: B, box: [.5, .25, .1, .04], label: "合同类型", say: "合同类型"}, {image: A, box: [.5, .4, .1, .04], label: "类型B", say: "类型B"}]}}, 1280, 720, pictures, cues);
  expect(at(back.tracks, "#cursor")[0].to.opacity).toBeUndefined();
  const gone = at(back.tracks, "#cursor").filter(track => track.to.opacity === 0);
  expect(gone).toHaveLength(1);
  expect(gone[0].start).toBeGreaterThan(1);
});
