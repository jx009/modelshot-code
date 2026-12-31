// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AnimationLauncher from "../../src/components/video/AnimationLauncher.jsx";
import { VideoDraftProvider } from "../../src/components/video/VideoDrafts.jsx";

const { api, push, uploadImage, open } = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn(), uploadImage: vi.fn(), open: vi.fn() }));
vi.mock("@/lib/client-api", () => ({ api, requestKey: () => "request" }));
vi.mock("@/lib/upload-image", () => ({ uploadImage }));
vi.mock("@/lib/studio/project-list", () => ({ invalidateProjectLists: vi.fn() }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push }) }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ open }) }));
vi.mock("@/components/video/LauncherVoices", () => ({ default: () => null }));
vi.mock("@/components/animation/AnimationStyles", () => ({ default: () => null }));
vi.mock("@/components/video/FrameParameters", () => ({ default: () => null, SoundParameter: () => null, FilmParameter: () => null }));

const catalog = {
  account: "a", backgroundEnabled: false, backgroundReady: false,
  models: [{ id: "director", label: "Director", terms: "v1", vision: true, pricing: { estimatePerCall: [1, 2] }, audioInspection: true }],
  voices: [{ managed: true, provider: "v", defaultVoice: "speaker", voices: [{ id: "speaker" }], quote: "offer", cost: 1 }],
};
const png = name => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
const paste = (files, text = "") => fireEvent.paste(document.body, { clipboardData: { files, getData: () => text } });
let uploaded;

beforeEach(() => {
  uploaded = 0;
  // 测试环境的文件对象不带 arrayBuffer，真实浏览器都有。
  Blob.prototype.arrayBuffer ||= function () {
    return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsArrayBuffer(this); });
  };
  vi.stubGlobal("scrollTo", vi.fn());
  URL.createObjectURL = vi.fn(file => "blob:" + file.name);
  URL.revokeObjectURL = vi.fn();
  uploadImage.mockImplementation(async file => ({ assetId: `asset_${String(++uploaded).padStart(16, "0")}`, name: file.name }));
  api.mockImplementation(async (url, options) => url.includes("catalog=1") ? catalog
    : url === "/api/upload/remote" ? { assetId: "asset_remote_00000001", url: options.body.url }
    : { sessionId: "session" });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function mount(account = "a") {
  return render(<VideoDraftProvider userId={account}>
    <AnimationLauncher account={account} mode="html" modes={["html"]} visible setBusy={vi.fn()} />
  </VideoDraftProvider>);
}

it("turns pasted screenshots into a film request without any typed text", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("image.png")]);
  paste([png("image.png")]);
  expect(await screen.findByText("2 screenshots")).toBeTruthy();
  await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
  // 把第二张挪到最前面：编号就是讲解顺序。
  fireEvent.click(screen.getByRole("button", { name: "Move screenshot 2 earlier" }));
  expect(screen.getByRole("checkbox", { name: /Share 2 screenshots with Director/ }).checked).toBe(true);
  const start = screen.getByRole("button", { name: "Start creating" });
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  const { body } = api.mock.calls.find(call => call[0].includes("action=create"))[1];
  expect(body.screens).toEqual({ consent: true, items: [
    { id: "asset_0000000000000002", name: "image.png" }, { id: "asset_0000000000000001", name: "image.png" },
  ] });
  expect(body.prompt).toMatch(/step-by-step tutorial/);
  expect(body.writing.consent).toBe(true);
});

it("keeps pasted text as text and ignores the picture that travels with it", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("cells.png")], "从表格复制的文字");
  expect(screen.queryByText(/\d screenshot/)).toBeNull();
  expect(uploadImage).not.toHaveBeenCalled();
});

it("imports a markdown article, reports the missing picture and fills it when the file arrives", async () => {
  const { container } = mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText("Video prompt"), { target: { value: "重点讲合同类型怎么选" } });
  const article = new File(["# 新建合同\n\n先打开首页。\n\n![首页](./img/step1.png)\n\n再选择类型。\n\n![](img/step2.png)\n\n最后提交。\n\n![](https://cdn.example.com/step3.png)\n"], "教程.md");
  fireEvent.change(container.querySelector('input[type="file"][accept*=".zip"]'), { target: { files: [article, png("step1.png")] } });
  const editor = await screen.findByLabelText("Manuscript");
  expect(editor.value).toBe("# 新建合同\n\n先打开首页。\n\n再选择类型。\n\n最后提交。");
  expect(screen.getByLabelText("Production notes").value).toBe("重点讲合同类型怎么选");
  expect(screen.getByText("3 screenshots")).toBeTruthy();
  expect(screen.getByText(/1 image from the document is still missing: step2\.png/)).toBeTruthy();
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/upload/remote", expect.objectContaining({ body: { url: "https://cdn.example.com/step3.png" } })));
  await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
  // 缺的那张后来拖进来，按文件名自动对上，位置不变。
  fireEvent.drop(container.querySelector(".vx-launch"), { dataTransfer: { types: ["Files"], files: [png("step2.png")] } });
  await waitFor(() => expect(screen.queryByText(/still missing/)).toBeNull());
  await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
  expect(screen.getByText("3 screenshots")).toBeTruthy();
  const start = screen.getByRole("button", { name: "Start creating" });
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  const { body } = api.mock.calls.find(call => call[0].includes("action=create"))[1];
  expect(body.manuscript.text).toBe(editor.value);
  expect(body.screens.items.map(item => item.id)).toEqual(["asset_0000000000000001", "asset_0000000000000002", "asset_remote_00000001"]);
  expect(body.screens.items[0]).toMatchObject({ name: "step1.png", alt: "首页", heading: "新建合同" });
  expect(body.screens.items[1].prefix.endsWith("再选择类型。")).toBe(true);
  expect(body.screens.items[1].suffix.startsWith("最后提交。")).toBe(true);
});

it("lets the author keep a document's screenshots and drop its text", async () => {
  const { container } = mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText("Video prompt"), { target: { value: "这是我自己写的讲稿。" } });
  const article = new File(["文档里的说明\n\n![](a.png)\n"], "截图合集.md");
  fireEvent.change(container.querySelector('input[type="file"][accept*=".zip"]'), { target: { files: [article, png("a.png")] } });
  await screen.findByLabelText("Manuscript");
  fireEvent.click(screen.getByRole("button", { name: "Keep only its screenshots" }));
  expect(screen.queryByLabelText("Manuscript")).toBeNull();
  expect(screen.getByLabelText("Video prompt").value).toBe("这是我自己写的讲稿。");
  expect(screen.getByText("1 screenshot")).toBeTruthy();
});

it("blocks the start while an upload has failed and recovers on retry", async () => {
  uploadImage.mockRejectedValueOnce(new Error("network"));
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText("Video prompt"), { target: { value: "讲一下登录流程" } });
  paste([png("login.png")]);
  expect((await screen.findAllByText(/failed to upload/)).length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Start creating" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Start creating" }).disabled).toBe(false));
});

it("holds a guest's screenshots locally and asks them to sign in", async () => {
  mount(null);
  paste([png("shot.png")]);
  expect(await screen.findByText("1 screenshot")).toBeTruthy();
  expect(screen.getByText("Uploads after sign-in")).toBeTruthy();
  expect(uploadImage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start creating" }));
  expect(open).toHaveBeenCalled();
});
