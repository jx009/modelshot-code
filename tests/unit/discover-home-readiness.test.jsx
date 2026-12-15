// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { VideoDraftProvider } from "../../src/components/video/VideoDrafts.jsx";
import { VideoAccessProvider } from "../../src/components/video/VideoAccess.jsx";
import DiscoverHome from "../../src/components/discover/DiscoverHome.jsx";
import CreativePages, { CreativePageContent } from "../../src/components/discover/CreativePages.jsx";
import { PageVisibilityContext, useLocalNavigation } from "../../src/components/ui/LocalNavigation.jsx";

const mocks = vi.hoisted(() => ({ read: vi.fn(), clear: vi.fn(), open: vi.fn(), api: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/studio/image-capabilities-client", () => ({ readImageCapabilities: mocks.read, clearImageCapabilities: mocks.clear }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ open: mocks.open }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: { user: { id: "user-a" } } }) }));
vi.mock("next-intl", () => ({ useLocale: () => "zh" }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));
vi.mock("../../src/components/discover/CreativeShell", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("../../src/components/discover/CreativeProjects", () => ({ default: () => <h1>项目页面</h1> }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/client-api", () => ({ api: mocks.api, requestKey: () => "test-key" }));
vi.mock("@/components/studio/AssetImage", () => ({ default: ({ alt }) => <span>{alt}</span> }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock("@/components/ui/ModelPicker", () => ({ default: ({ models, emptyLabel }) => <span>{models[0]?.label || emptyLabel}</span> }));
vi.mock("@/components/ui/ImageSizePicker", async importOriginal => ({ ...await importOriginal(), default: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="gallery-shell" /> }));
beforeEach(() => {
  mocks.read.mockReset(); mocks.clear.mockReset(); sessionStorage.clear();
  mocks.api.mockReset().mockResolvedValue({ poster: true, slides: true, document: true, sheet: true, web: true, languageUnitCost: 2 });
  window.history.replaceState(null, "", "/zh");
});
afterEach(cleanup);

function PageLinks() {
  const navigation = useLocalNavigation();
  return <nav><button onClick={() => navigation.visit("/projects", { scroll: false })}>查看项目</button><button onClick={() => navigation.visit("/", { scroll: false })}>回到首页</button></nav>;
}

test("keeps the actual composer visible through local navigation while models are pending", async () => {
  mocks.read.mockImplementation(() => new Promise(() => {}));
  render(<CreativePages><PageLinks /><CreativePageContent><h1>旧的服务端路由内容</h1></CreativePageContent></CreativePages>);
  const composer = screen.getByRole("textbox", { name: "描述你的创意" });
  fireEvent.change(composer, { target: { value: "切回来仍然可以继续写" } });
  expect(screen.getByRole("button", { name: "开始创作" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "旧的服务端路由内容" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "查看项目" }));
  await screen.findByRole("heading", { name: "项目页面" });
  expect(screen.queryByRole("textbox", { name: "描述你的创意" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "回到首页" }));
  expect(screen.getByRole("textbox", { name: "描述你的创意" })).toBe(composer);
  expect(composer.value).toBe("切回来仍然可以继续写");
  expect(screen.getByRole("button", { name: "开始创作" })).toBeTruthy();
});

test("renders the editable composer and gallery shell without waiting for models or an idle timer", async () => {
  let resolve;
  mocks.read.mockImplementation(() => new Promise(done => { resolve = done; }));
  render(<DiscoverHome />);
  fireEvent.change(screen.getByLabelText("描述你的创意"), { target: { value: "先写提示词" } });
  expect(screen.getByLabelText("描述你的创意").value).toBe("先写提示词");
  expect(screen.getByText("正在加载模型…")).toBeTruthy();
  expect(screen.getByTestId("gallery-shell")).toBeTruthy();
  const data = { imageProvider: "model-a", imageModels: [{ id: "model-a", label: "模型 A", creditCost: 18 }], tools: [] };
  mocks.read.mockResolvedValue(data);
  await act(async () => resolve(data));
  expect(screen.getByText("模型 A")).toBeTruthy();
  expect(screen.getByLabelText("描述你的创意").value).toBe("先写提示词");
});

test("reports model load failures separately and retries without replacing the composer", async () => {
  mocks.read.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ imageProvider: null, imageModels: [], tools: [] });
  render(<DiscoverHome />);
  await screen.findByRole("button", { name: "重试加载模型" });
  fireEvent.change(screen.getByLabelText("描述你的创意"), { target: { value: "保留输入" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "重试加载模型" })));
  expect(mocks.clear).toHaveBeenCalledOnce();
  expect(mocks.read).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("描述你的创意").value).toBe("保留输入");
});

test("shows only individually enabled creation tabs", async () => {
  mocks.read.mockImplementation(() => new Promise(() => {}));
  mocks.api.mockResolvedValue({ launcherVisibility: { image: true, motion: false, video: false, slides: true } });
  render(<DiscoverHome />);
  expect(await screen.findByRole("tab", { name: "PPT" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "图片" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "电商套图" })).toBeTruthy();
  await waitFor(() => {
    expect(screen.queryByRole("tab", { name: "视频" })).toBeNull();
  });
  expect(document.querySelector(".lh-kinds")).toBeTruthy();
});

test("does not start a model read for a retained hidden homepage", () => {
  render(<PageVisibilityContext.Provider value={false}><DiscoverHome /></PageVisibilityContext.Provider>);
  expect(mocks.read).not.toHaveBeenCalled();
});

test.each(["PPT"])("opens the %s form synchronously and preserves its draft while optional chunks are unavailable", async type => {
  mocks.read.mockImplementation(() => new Promise(() => {}));
  render(<DiscoverHome />);
  await act(async () => {});
  fireEvent.click(screen.getByRole("tab", { name: type }));
  // next/dynamic is stubbed above: no optional chunk can resolve in this test.
  const composer = screen.getByRole("textbox", { name: "创作需求" });
  expect(composer.disabled).toBe(false);
  expect(screen.getByRole("button", { name: "添加参考图片" })).toBeTruthy();
  fireEvent.change(composer, { target: { value: "切换后继续编辑" } });
  fireEvent.click(screen.getByRole("tab", { name: "图片" }));
  expect(screen.getByRole("textbox", { name: "描述你的创意" })).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: type }));
  expect(screen.getByRole("textbox", { name: "创作需求" }).value).toBe("切换后继续编辑");
  expect(mocks.api.mock.calls.map(([url]) => url)).toEqual(["/api/creation/capabilities"]);
});


test("the video restriction overrides stale capabilities and hides the scene shortcut", async () => {
  mocks.api.mockImplementation(async url => url === "/api/creation/video-access" ? { visible: false } : { video: true, animation: true });
  render(<VideoAccessProvider path="/"><DiscoverHome /></VideoAccessProvider>);
  await act(async () => {});
  expect(screen.queryByRole("tab", { name: "视频" })).toBeNull();
  expect(screen.queryByText("视频创作")).toBeNull();
  expect(screen.getByRole("tab", { name: "图片" })).toBeTruthy();
});

test("keeps HTML and SVG briefs when the video model shortcut is hidden and never sends a prompt in the URL", async () => {
  mocks.read.mockImplementation(() => new Promise(() => {}));
  mocks.api.mockResolvedValue({ visible: true, items: [], animation: true, video: true, launcherVisibility: { video: false, motion: false } });
  render(<VideoAccessProvider path="/"><VideoDraftProvider userId="user-a"><DiscoverHome /></VideoDraftProvider></VideoAccessProvider>);
  const tab = await screen.findByRole("tab", { name: "视频" });
  await waitFor(() => expect(tab.disabled).toBe(false));
  fireEvent.click(tab);
  expect(screen.queryByRole("button", { name: /单镜头视频/ })).toBeNull();
  const editor = () => screen.getByRole("textbox", { name: "视频创意" });
  fireEvent.change(editor(), { target: { value: "private HTML script" } });
  fireEvent.click(screen.getByRole("button", { name: /SVG 动画/ }));
  expect(editor().value).toBe("");
  fireEvent.change(editor(), { target: { value: "private SVG loop" } });
  const open = name => fireEvent.click(screen.getByRole("button", { name }));
  open("画幅比例");
  open("9:16");
  open("完成");
  open("视频时长");
  const duration = () => within(screen.getByRole("dialog", {name:"视频时长"}));
  const slider = duration().getByRole("slider", {name:"调整时长"});
  expect(slider.max).toBe("120");
  expect(duration().queryByRole("switch")).toBeNull();
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: "95" } });
  expect(duration().getByRole("spinbutton").value).toBe("95");
  expect(screen.getByRole("button", {name:"视频时长"}).textContent).toBe("6s");
  fireEvent.pointerUp(slider);
  expect(screen.getByRole("button", {name:"视频时长"}).textContent).toBe("95s");
  fireEvent.change(duration().getByRole("spinbutton"), { target: { value: "121" } });
  expect(duration().getByRole("button", {name:"完成"}).disabled).toBe(true);
  open("120s");
  open("完成");
  open("声音设计");
  open("仅画面");
  fireEvent.click(screen.getByRole("button", { name: /HTML 视频/ }));
  expect(editor().value).toBe("private HTML script");
  open("视频时长");
  const input = duration().getByRole("spinbutton"), suggested = input.value;
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.change(input, { target: { value: suggested } });
  fireEvent.keyDown(input, { key:"Enter" });
  expect(screen.getByRole("button", {name:"视频时长"}).textContent).toBe(`${suggested}s`);
  open("视频时长");
  open("90s");
  expect(screen.getByRole("switch", {name:"自动时长"}).getAttribute("aria-checked")).toBe("false");
  fireEvent.click(screen.getByRole("switch", {name:"自动时长"}));
  expect(screen.getByRole("button", {name:"视频时长"}).textContent).toBe("自动时长");
  open("视觉风格");
  fireEvent.click(screen.getByRole("radio", {name:"水墨长卷"}));
  expect(screen.getByRole("button", {name:"视觉风格"}).textContent).toBe("水墨长卷");
  fireEvent.click(screen.getByRole("button", { name: /SVG 动画/ }));
  expect(editor().value).toBe("private SVG loop");
  expect(screen.getByLabelText("画幅比例").textContent).toBe("9:16");
  expect(screen.getByLabelText("视频时长").textContent).toBe("120s");
  expect(screen.getByLabelText("声音设计").textContent).toBe("仅画面");
  fireEvent.click(screen.getByRole("button", { name: "进入工作台" }));
  expect(mocks.push).toHaveBeenCalledWith("/video?mode=svg");
  expect(mocks.api.mock.calls.map(([path]) => path).sort()).toEqual(["/api/animation/templates", "/api/creation/capabilities", "/api/creation/video-access"]);
});
