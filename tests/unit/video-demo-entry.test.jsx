// @vitest-environment jsdom
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react";
import DemoEntry from "../../src/components/video/DemoEntry.jsx";
import {onPhone} from "../../src/components/video/useScreens";

vi.mock("../../src/components/video/useScreens", () => ({onPhone: vi.fn()}));

beforeEach(() => {
  onPhone.mockReturnValue(false);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
});

it("compares the same artwork in the editor and the demo, and keeps both pickers independent", () => {
  const onShots = vi.fn(), onClip = vi.fn();
  render(<DemoEntry zh onShots={onShots} onClip={onClip}/>);
  const open = screen.getByRole("button", {name: "操作演示"});
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(open);
  const dialog = screen.getByRole("dialog", {name: "在视频里演示真实操作"});
  const still = within(dialog).getByRole("img", {name: /海岸插画编辑器/});
  const live = within(dialog).getByRole("img", {name: /鼠标点击导出/});
  expect(still.querySelector("image").getAttribute("href")).toBe(live.querySelector("image").getAttribute("href"));
  expect(still.querySelector(".de-pointer")).toBeNull();
  expect(live.querySelector(".de-pointer")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name: /^用截图/}));
  expect(onShots).toHaveBeenCalledTimes(1);
  expect(onClip).not.toHaveBeenCalled();
  expect(dialog.open).toBe(false);
  fireEvent.click(open);
  fireEvent.click(screen.getByRole("button", {name: /^用录屏/}));
  expect(onClip).toHaveBeenCalledTimes(1);
  expect(dialog.open).toBe(false);
});

it("dismisses the automatically opened dialog only when the click is outside its bounds", () => {
  const onAsked = vi.fn();
  render(<DemoEntry zh={false} ask onAsked={onAsked}/>);
  const dialog = screen.getByRole("dialog", {name: "Demonstrate real steps in your film"});
  dialog.getBoundingClientRect = () => ({left: 160, right: 864, top: 60, bottom: 640});
  fireEvent.click(dialog, {clientX: 168, clientY: 110});
  expect(dialog.open).toBe(true);
  expect(onAsked).not.toHaveBeenCalled();
  fireEvent.click(dialog, {clientX: 100, clientY: 110});
  expect(dialog.open).toBe(false);
  expect(onAsked).toHaveBeenCalledTimes(1);
});

it("keeps the recording hint inside the dialog on mobile and resets it on reopen", () => {
  onPhone.mockReturnValue(true);
  const onClip = vi.fn();
  render(<DemoEntry zh onClip={onClip}/>);
  const open = screen.getByRole("button", {name: "操作演示"});
  fireEvent.click(open);
  fireEvent.click(screen.getByRole("button", {name: /^用录屏/}));
  expect(onClip).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toContain("录屏要在电脑浏览器里添加");
  fireEvent.click(screen.getByRole("button", {name: "关闭"}));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(open);
  expect(screen.getByRole("status").textContent).toContain("还没有录屏");
});
