// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AnimationLauncher from "../../src/components/video/AnimationLauncher.jsx";
import { VideoDraftProvider } from "../../src/components/video/VideoDrafts.jsx";

const { api, push, uploadImage, open, reader } = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn(), uploadImage: vi.fn(), open: vi.fn(),
  reader: { openClip: vi.fn(), readClip: vi.fn(), exportFrames: vi.fn(), currentFrame: vi.fn() } }));
vi.mock("@/lib/client-api", () => ({ api, requestKey: () => "request" }));
vi.mock("@/lib/upload-image", () => ({ uploadImage }));
vi.mock("@/lib/studio/project-list", () => ({ invalidateProjectLists: vi.fn() }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push }) }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ open }) }));
vi.mock("@/components/video/LauncherVoices", () => ({ default: () => null }));
vi.mock("@/components/animation/AnimationStyles", () => ({ default: () => null }));
vi.mock("@/components/video/FrameParameters", () => ({ default: () => null, SoundParameter: () => null, FilmParameter: () => null }));
// 测试环境放不了视频：读录屏的部分换成假的，挑画面的算法用真的。
vi.mock("@/lib/video/recording-reader", () => {
  class ClipError extends Error { constructor(code, detail) { super(code); this.code = code; Object.assign(this, detail); } }
  return { ClipError, ...reader };
});

const catalog = {
  account: "a", backgroundEnabled: false, backgroundReady: false,
  models: [{ id: "director", label: "Director", terms: "v1", vision: true, pricing: { estimatePerCall: [1, 2] }, audioInspection: true }],
  voices: [{ managed: true, provider: "v", defaultVoice: "speaker", voices: [{ id: "speaker" }], quote: "offer", cost: 1 }],
};
const png = name => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
const video = name => new File([new Uint8Array([0, 0, 0, 24])], name, { type: "video/mp4" });
const paste = files => fireEvent.paste(document.body, { clipboardData: { files, getData: () => "" } });
// 三段停留，画面各不相同：每段末尾取一张。
const still = (start, end, shade) => ({ start, end, at: end - .25, gray: new Uint8Array(640 * 360).fill(shade) });
const runs = [still(0, 4, 0), still(4.25, 9, 100), still(9.25, 15, 200)];
let uploaded;

beforeEach(() => {
  uploaded = 0;
  vi.stubGlobal("scrollTo", vi.fn());
  URL.createObjectURL = vi.fn(file => "blob:" + file.name);
  URL.revokeObjectURL = vi.fn();
  uploadImage.mockImplementation(async file => ({ assetId: `asset_${String(++uploaded).padStart(16, "0")}`, name: file.name }));
  api.mockImplementation(async url => url.includes("catalog=1") ? catalog : { sessionId: "session" });
  reader.openClip.mockImplementation(async file => ({ file, seconds: 15, w: 1366, h: 768, close: vi.fn() }));
  reader.readClip.mockImplementation(async (clip, { onProgress }) => {
    onProgress({ time: 9, found: 2, frame: { at: 3.75, src: "data:thumb" } });
    return { runs, w: 640, h: 360 };
  });
  reader.exportFrames.mockImplementation(async (clip, frames, size, { onProgress }) => frames.map((frame, i) => {
    onProgress({ saved: i + 1 });
    return { at: frame.at, file: png(`demo ${i}.jpg`), change: i ? [.5, .25, .2, .1] : null };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function mount(account = "a") {
  return render(<VideoDraftProvider userId={account}>
    <AnimationLauncher account={account} mode="html" modes={["html"]} visible setBusy={vi.fn()} />
  </VideoDraftProvider>);
}

it("explains what a demonstration is and offers screenshots or a recording from one button", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  const entry = screen.getByRole("button", { name: "Demonstrate" });
  expect(screen.queryByRole("button", { name: "Add screenshots" })).toBeNull();
  expect(screen.getByRole("button", { name: /Import script/ })).toBeTruthy();
  fireEvent.click(entry);
  expect(screen.getByText("Demonstrate real steps in your film")).toBeTruthy();
  expect(screen.getByText(/rebuilds them and walks the viewer through each step/)).toBeTruthy();
  expect(screen.getByText(/One picture per step, up to 30/)).toBeTruthy();
  expect(screen.getByText(/Up to 3 minutes. Only the picture is used, never the sound/)).toBeTruthy();
  // 两个选项各开各的文件选择框。
  const clicked = [];
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function () { clicked.push(this.accept); });
  fireEvent.click(screen.getByText("Use screenshots"));
  fireEvent.click(screen.getByText("Use a screen recording"));
  expect(clicked).toHaveLength(2);
  expect(clicked[0]).not.toContain("video");
  expect(clicked[1]).toContain("video/*");
  click.mockRestore();
});

it("reads a recording on the device, lists its pictures and sends where each came from", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([video("demo.mp4")]);
  expect(await screen.findByText(/3 steps picked\. The recording only supplies the steps/)).toBeTruthy();
  expect(reader.openClip).toHaveBeenCalledTimes(1);
  expect(reader.exportFrames.mock.calls[0][1].map(frame => frame.at)).toEqual([3.75, 8.75, 14.75]);
  expect(screen.getByText("3 pictures to demonstrate")).toBeTruthy();
  expect(screen.getByText("0:15")).toBeTruthy();
  await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(3));
  // 录屏本身没有上传：传上去的只有挑出的三张画面。
  expect(uploadImage.mock.calls.every(call => call[0].type === "image/png")).toBe(true);
  expect(screen.getByText(/Recordings are never uploaded/)).toBeTruthy();
  const start = screen.getByRole("button", { name: "Start creating" });
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  const { body } = api.mock.calls.find(call => call[0].includes("action=create"))[1];
  expect(body.screens.items).toEqual([
    { id: "asset_0000000000000001", name: "demo 0.jpg", clip: 1, at: 3.75 },
    { id: "asset_0000000000000002", name: "demo 1.jpg", clip: 1, at: 8.75, change: [500, 250, 200, 100] },
    { id: "asset_0000000000000003", name: "demo 2.jpg", clip: 1, at: 14.75, change: [500, 250, 200, 100] },
  ]);
  expect(body.prompt).toMatch(/recording/i);
});

it("shows the progress while reading, blocks the start, and lets the author cancel", async () => {
  let finish;
  reader.readClip.mockImplementation((clip, { onProgress, signal }) => new Promise((resolve, reject) => {
    onProgress({ time: 9, found: 2, frame: { at: 3.75, src: "data:thumb" } });
    finish = () => resolve({ runs, w: 640, h: 360 });
    signal.addEventListener("abort", () => reject(Object.assign(new Error("stopped"), { code: "stopped" })));
  }));
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("shot.png"), video("demo.mp4")]);
  expect(await screen.findByText(/Watching 0:09 \/ 0:15 · 2 steps found/)).toBeTruthy();
  expect(screen.getByText(/The recording is never uploaded and its sound is not used/)).toBeTruthy();
  expect(screen.getByText("Start becomes available when the recording has been analysed.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Start creating" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByText("demo.mp4")).toBeNull());
  // 取消以后，一起加的那张截图还在。
  expect(screen.getByText("1 screenshot")).toBeTruthy();
  expect(finish).toBeTypeOf("function");
});

it("says why a recording cannot be used, in terms the author can act on", async () => {
  reader.openClip.mockImplementation(async () => { throw Object.assign(new Error("long"), { code: "long", seconds: 252 }); });
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([video("long.mp4")]);
  expect(await screen.findByText("This recording is 4 min 12 s long. The limit is 3 minutes. Trim it, or record only the part to demonstrate.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  await waitFor(() => expect(screen.queryByText("long.mp4")).toBeNull());
  reader.openClip.mockImplementation(async () => { throw Object.assign(new Error("format"), { code: "format" }); });
  paste([video("odd.mkv")]);
  expect(await screen.findByText(/Export it as MP4 \(H\.264\) and try again/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  // 画面几乎不动的录屏：没有可演示的步骤。
  reader.openClip.mockImplementation(async file => ({ file, seconds: 15, w: 1366, h: 768, close: vi.fn() }));
  reader.readClip.mockImplementation(async () => ({ runs: runs.slice(0, 1), w: 640, h: 360 }));
  paste([video("still.mp4")]);
  expect(await screen.findByText(/No operation was found in this recording/)).toBeTruthy();
  expect(uploadImage).not.toHaveBeenCalled();
});

it("reads again without a camera picture that keeps moving, and says so", async () => {
  let release;
  reader.readClip.mockImplementation((clip, { onProgress }) => new Promise(resolve => {
    onProgress({ time: 12, found: 1, frame: { at: 3.75, src: "data:thumb" } });
    onProgress({ time: 0, found: 0, again: true });
    onProgress({ time: 6, found: 0 });
    release = () => resolve({ runs, w: 640, h: 360, ignored: [.675, .62, .3, .38], restless: .1 });
  }));
  reader.exportFrames.mockImplementation(async (clip, frames) => frames.map((frame, i) => ({ at: frame.at, file: png(`demo ${i}.jpg`), change: null, cam: [.675, .62, .3, .38] })));
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([video("talk.mp4")]);
  expect(await screen.findByText(/An area keeps moving, such as a camera picture\. Analysing again without it 0:06 \/ 0:15/)).toBeTruthy();
  release();
  expect(await screen.findByText(/The area that keeps moving, such as a camera picture, was not counted as an operation/)).toBeTruthy();
  const start = screen.getByRole("button", { name: "Start creating" });
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  const { body } = api.mock.calls.find(call => call[0].includes("action=create"))[1];
  expect(body.screens.items.every(item => item.cam.join() === "675,620,300,380")).toBe(true);
});

it("tells a recording that never stops moving from one that never changes", async () => {
  reader.readClip.mockImplementation(async () => ({ runs: [], w: 640, h: 360, ignored: null, restless: .98 }));
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([video("film.mp4")]);
  expect(await screen.findByText(/never stops moving, so the steps cannot be told apart\. Pause for a second or two after each step/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  reader.readClip.mockImplementation(async () => ({ runs: runs.slice(0, 1), w: 640, h: 360, ignored: [.675, .62, .3, .38], restless: .02 }));
  paste([video("talking-head.mp4")]);
  expect(await screen.findByText(/apart from the area that keeps moving, such as a camera picture, the screen hardly changes/)).toBeTruthy();
});

it("removes a recording together with its pictures, and asks phones to use a computer", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("shot.png"), video("demo.mp4")]);
  expect(await screen.findByText("4 pictures to demonstrate")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove recording" }));
  expect(await screen.findByText("1 screenshot")).toBeTruthy();
  expect(screen.queryByText("demo.mp4")).toBeNull();
  vi.stubGlobal("navigator", { ...navigator, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile", userAgentData: undefined, clipboard: navigator.clipboard });
  paste([video("phone.mp4")]);
  expect(await screen.findByText(/Add recordings from a desktop browser/)).toBeTruthy();
  expect(reader.openClip).toHaveBeenCalledTimes(1);
});
