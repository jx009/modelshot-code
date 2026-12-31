// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import ScreenReview from "../../src/components/animation/ScreenReview.jsx";

afterEach(cleanup);
// 测试环境没有指针事件，用鼠标事件代替，坐标照常带上。
if (!window.PointerEvent) window.PointerEvent = class extends MouseEvent {
  constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId; }
};
const A = "asset_aaaaaaaaaaaaaaaa", B = "asset_bbbbbbbbbbbbbbbb", C = "asset_cccccccccccccccc";
const info = {w: 1280, h: 800, device: "desktop"};
const plan = {
  writing: {stage: "approval", screens: [{image: 1, id: A, name: "01.png", page: "新建合同", kind: "interface", used: true, w: 1280, h: 800},
    {image: 2, id: B, name: "02.png", page: "新建合同", kind: "interface", used: true, w: 1280, h: 800}, {image: 3, id: C, name: "03.png", page: "列表", kind: "interface", used: false, w: 390, h: 844}]},
  scenes: [
    {shotId: "s1", narration: "先点击合同类型。", replay: {screens: {[A]: info, [B]: info}, steps: [{image: A, box: [.5, .25, .1, .05], action: "click", label: "合同类型"}, {image: B}]}},
    {shotId: "s2", narration: "这一段只讲道理。"},
  ],
};
const rows = [{shotId: "s1", narration: "先点击合同类型。"}, {shotId: "s2", narration: "这一段只讲道理。"}];
const edits = (update, extra) => ({finished: false, disabled: false, history: {rows}, update, ...extra});

it("lists the shots that play screenshots, the steps and the unused screenshots", () => {
  render(<ScreenReview plan={plan} scenes={rows} edits={edits(vi.fn())} zh/>);
  expect(screen.getByText(/1 段旁白会播放你的真实截图/)).toBeTruthy();
  expect(screen.getByText("第 1 镜")).toBeTruthy();
  expect(screen.queryByText("第 2 镜")).toBeNull();
  expect(screen.getByText("点击「合同类型」")).toBeTruthy();
  expect(screen.getByText("展示这个画面")).toBeTruthy();
  expect(screen.getByText("1 张截图没有用上")).toBeTruthy();
  const target = screen.getByRole("button", {name: /点击位置：合同类型/});
  expect(target.parentElement.style.left).toBe("50%");
  expect(target.parentElement.style.top).toBe("25%");
});

it("nudges the target with the keyboard and reports only what changed", () => {
  const update = vi.fn();
  render(<ScreenReview plan={plan} scenes={rows} edits={edits(update)} zh/>);
  fireEvent.keyDown(screen.getByRole("button", {name: /点击位置/}), {key: "ArrowRight"});
  expect(update).toHaveBeenCalledWith([{shotId: "s1", narration: "先点击合同类型。", replay: {boxes: [[.51, .25, .1, .05], null]}}, rows[1]]);
});

it("drags the target inside the screenshot and never lets it leave", () => {
  const update = vi.fn();
  render(<ScreenReview plan={plan} scenes={rows} edits={edits(update)} zh/>);
  const target = screen.getByRole("button", {name: /点击位置/});
  target.closest(".sr-shot").getBoundingClientRect = () => ({left: 0, top: 0, width: 340, height: 212.5});
  target.setPointerCapture = () => {};
  fireEvent.pointerDown(target, {clientX: 100, clientY: 50, button: 0, pointerId: 1});
  fireEvent.pointerMove(target, {clientX: 134, clientY: 71.25, pointerId: 1});
  expect(target.parentElement.style.left).toBe("60%");
  fireEvent.pointerUp(target, {pointerId: 1});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {boxes: [[.6, .35, .1, .05], null]}}), rows[1]]);
  fireEvent.pointerDown(target, {clientX: 100, clientY: 50, button: 0, pointerId: 1});
  fireEvent.pointerMove(target, {clientX: 900, clientY: 900, pointerId: 1});
  fireEvent.pointerUp(target, {pointerId: 1});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {boxes: [[.9, .95, .1, .05], null]}}), rows[1]]);
});

it("switches a shot back to a drawn picture and counts its screenshots as unused", () => {
  const update = vi.fn();
  const {rerender} = render(<ScreenReview plan={plan} scenes={rows} edits={edits(update)} zh/>);
  fireEvent.click(screen.getByLabelText("播放真实截图"));
  expect(update).toHaveBeenCalledWith([{...rows[0], replay: {off: true}}, rows[1]]);
  const changed = update.mock.calls[0][0];
  rerender(<ScreenReview plan={plan} scenes={changed} edits={edits(update, {history: {rows: changed}})} zh/>);
  expect(screen.getByText(/这一版没有播放截图的段落/)).toBeTruthy();
  expect(screen.queryByRole("button", {name: /点击位置/})).toBeNull();
  expect(screen.getByText("3 张截图没有用上")).toBeTruthy();
  expect(screen.getByLabelText("播放真实截图").checked).toBe(false);
});

it("is read-only once the script is approved, and stays out of the way without screenshots", () => {
  const {container, rerender} = render(<ScreenReview plan={plan} scenes={rows} edits={edits(vi.fn(), {disabled: true})} zh/>);
  expect(screen.getByRole("button", {name: /点击位置/}).disabled).toBe(true);
  expect(screen.getByLabelText("播放真实截图").disabled).toBe(true);
  rerender(<ScreenReview plan={{writing: {stage: "approval"}, scenes: [{shotId: "s2"}]}} scenes={[rows[1]]} edits={edits(vi.fn())} zh/>);
  expect(container.innerHTML).toBe("");
});

it("resizes the target from its corner, by dragging or with the arrow keys", () => {
  const update = vi.fn();
  render(<ScreenReview plan={plan} scenes={rows} edits={edits(update)} zh/>);
  const corner = screen.getByRole("button", {name: /点击框的大小：合同类型/});
  corner.closest(".sr-shot").getBoundingClientRect = () => ({left: 0, top: 0, width: 340, height: 212.5});
  corner.setPointerCapture = () => {};
  fireEvent.pointerDown(corner, {clientX: 200, clientY: 60, button: 0, pointerId: 1});
  fireEvent.pointerMove(corner, {clientX: 234, clientY: 81.25, pointerId: 1});
  expect(corner.parentElement.style.width).toBe("20%");
  fireEvent.pointerUp(corner, {pointerId: 1});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {boxes: [[.5, .25, .2, .15], null]}}), rows[1]]);
  // 再大也不出截图，再小也还点得到。
  fireEvent.pointerDown(corner, {clientX: 200, clientY: 60, button: 0, pointerId: 1});
  fireEvent.pointerMove(corner, {clientX: 2000, clientY: -900, pointerId: 1});
  fireEvent.pointerUp(corner, {pointerId: 1});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {boxes: [[.5, .25, .5, .012], null]}}), rows[1]]);
  fireEvent.keyDown(corner, {key: "ArrowRight"});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {boxes: [[.5, .25, .11, .05], null]}}), rows[1]]);
});

it("swaps a step to another screenshot, changes what the step does and what is typed", () => {
  const update = vi.fn();
  const view = render(<ScreenReview plan={plan} scenes={rows} edits={edits(update)} zh/>);
  const [firstShot, secondShot] = screen.getAllByLabelText("截图");
  expect([...firstShot.options].map(option => option.textContent)).toEqual(["第 1 张 · 新建合同", "第 2 张 · 新建合同", "第 3 张 · 列表"]);
  expect(secondShot.value).toBe(B);
  fireEvent.change(firstShot, {target: {value: C}});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {images: [C, null]}}), rows[1]]);
  const [firstAction, secondAction] = screen.getAllByLabelText("这一步");
  expect([firstAction.value, secondAction.value]).toEqual(["click", "show"]);
  // 给只展示的画面加上指示：框先放在中间。
  fireEvent.change(secondAction, {target: {value: "point"}});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {actions: [null, "point"], boxes: [null, [.4, .44, .2, .12]]}}), rows[1]]);
  // 改过的内容显示出来：换上去的截图按它自己的比例画，改成输入就多一个填字的框。
  const edited = [{...rows[0], replay: {images: [C, null], actions: ["type", null], texts: ["年度合同", null]}}, rows[1]];
  view.rerender(<ScreenReview plan={plan} scenes={edited} edits={edits(update, {history: {rows: edited}})} zh/>);
  expect(screen.getByText("输入「合同类型」，输入“年度合同”")).toBeTruthy();
  const shot = screen.getByRole("button", {name: /点击位置：合同类型/}).closest(".sr-shot");
  expect(shot.style.backgroundImage).toContain(C);
  expect(shot.style.width).toBe("106px");
  // 第 3 张用上了，换下来的第 1 张变成没用上的。
  expect(screen.getByTitle("01.png")).toBeTruthy();
  expect(screen.queryByTitle("03.png")).toBeNull();
  fireEvent.change(screen.getByLabelText("输入的内容"), {target: {value: "年度设计合同"}});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: {images: [C, null], actions: ["type", null], texts: ["年度设计合同", null]}}), rows[1]]);
  fireEvent.change(screen.getAllByLabelText("这一步")[0], {target: {value: "show"}});
  expect(update).toHaveBeenLastCalledWith([expect.objectContaining({replay: expect.objectContaining({actions: ["show", null]})}), rows[1]]);
});

it("points out the steps of a recording the system was unsure about, until the author touches them", () => {
  const recorded = {...plan, writing: {...plan.writing, screens: [
    {...plan.writing.screens[0], clip: 1, at: 4.5, doubt: true}, {...plan.writing.screens[1], clip: 1, at: 9}, {...plan.writing.screens[2], clip: 1, at: 71}]}};
  const view = render(<ScreenReview plan={recorded} scenes={rows} edits={edits(vi.fn())} zh/>);
  expect(screen.getByText(/1 段旁白会演示你录屏里的操作/)).toBeTruthy();
  expect(screen.getByText(/有 1 步系统拿不准/)).toBeTruthy();
  expect(screen.getByRole("button", {name: "第 1 镜第 1 步"})).toBeTruthy();
  expect(screen.getByText(/这一步系统拿不准，请看一眼/)).toBeTruthy();
  expect(screen.getByText("1 个画面没有用上")).toBeTruthy();
  expect(screen.getAllByRole("option", {name: /录屏 1:11/}).length).toBeGreaterThan(0);
  view.unmount();
  // 作者拖过这一步的框以后，就不再提醒。
  const touched = [{...rows[0], replay: {boxes: [[.4, .2, .1, .05], null]}}, rows[1]];
  render(<ScreenReview plan={recorded} scenes={touched} edits={edits(vi.fn(), {history: {rows: touched}})} zh/>);
  expect(screen.queryByText(/系统拿不准/)).toBeNull();
});

it("says so when a recording shows no software screen", () => {
  const photos = {...plan, scenes: [plan.scenes[1]], writing: {...plan.writing, screens: plan.writing.screens.map((item, i) => ({...item, kind: "picture", used: false, clip: 1, at: i * 5}))}};
  render(<ScreenReview plan={photos} scenes={[rows[1]]} edits={edits(vi.fn(), {history: {rows: [rows[1]]}})} zh/>);
  expect(screen.getByText(/没有认出软件或网站的界面/)).toBeTruthy();
});
