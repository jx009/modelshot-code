// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { VideoDraftProvider, useVideoDrafts } from "../../src/components/video/VideoDrafts.jsx";
import { VideoAccessProvider } from "../../src/components/video/VideoAccess.jsx";
import DiscoverHome from "../../src/components/discover/DiscoverHome.jsx";
import CreativePages, { CreativePageContent } from "../../src/components/discover/CreativePages.jsx";
import { PageVisibilityContext, useLocalNavigation } from "../../src/components/ui/LocalNavigation.jsx";

const mocks = vi.hoisted(() => ({ read: vi.fn(), clear: vi.fn(), open: vi.fn(), api: vi.fn(), push: vi.fn(), key: vi.fn() }));
vi.mock("@/lib/studio/image-capabilities-client", () => ({ readImageCapabilities: mocks.read, clearImageCapabilities: mocks.clear }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ open: mocks.open }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: { user: { id: "user-a" } } }) }));
vi.mock("next-intl", () => ({ useLocale: () => "zh" }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useSelectedLayoutSegments: () => [] }));
vi.mock("../../src/components/discover/CreativeShell", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("../../src/components/discover/CreativeProjects", () => ({ default: () => <h1>项目页面</h1> }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/client-api", () => ({ api: mocks.api, requestKey: mocks.key }));
vi.mock("@/components/studio/AssetImage", () => ({ default: ({ alt }) => <span>{alt}</span> }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock("@/components/ui/ModelPicker", () => ({ default: ({ models, emptyLabel }) => <span>{models[0]?.label || emptyLabel}</span> }));
vi.mock("@/components/ui/ImageSizePicker", async importOriginal => ({ ...await importOriginal(), default: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="gallery-shell" /> }));
beforeEach(() => {
  mocks.push.mockReset();
  mocks.key.mockReset().mockReturnValue("test-key");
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
  mocks.read.mockResolvedValue({imageModels:[]});
  mocks.api.mockImplementation(async url => url === "/api/creation/video-access" ? { visible: false } : { video: true, animation: true });
  render(<VideoAccessProvider path="/"><DiscoverHome /></VideoAccessProvider>);
  await act(async () => {});
  expect(screen.queryByRole("tab", { name: "视频" })).toBeNull();
  expect(screen.queryByText("视频创作")).toBeNull();
  expect(screen.getByRole("tab", { name: "图片" })).toBeTruthy();
});

const catalogUrl = "/api/animation/agent?catalog=1";
const createUrl = "/api/animation/agent?action=create";
const videoCatalog = {
  account: "user-a", backgroundReady: true,
  models: [{ id: "director", label: "动画模型", terms: "terms-1", audioInspection: true, maxOutputTokens: 8000,
    pricing: { inputTokensPer1M: 100, cachedInputTokensPer1M: 50, outputTokensPer1M: 300 } }],
  voices: [{ managed: true, provider: "speech", defaultVoice: "zh-1", quote: "voice-1", cost: 3, voices: [{ id: "zh-1" }] }],
};

function AttachNotes() {
  const drafts = useVideoDrafts();
  return <button onClick={() => drafts.edit("html", { material: { text: "资料正文", name: "notes.txt" } })}>添加资料</button>;
}

async function openVideo(submit, extra) {
  mocks.read.mockImplementation(() => new Promise(() => {}));
  mocks.api.mockImplementation(async (url, options) => {
    if (url === catalogUrl) return videoCatalog;
    if (url === createUrl) return submit(options);
    return { visible: true, items: [], animation: true, video: true, launcherVisibility: { video: false, motion: false } };
  });
  render(<VideoAccessProvider path="/"><VideoDraftProvider userId="user-a"><DiscoverHome />{extra}</VideoDraftProvider></VideoAccessProvider>);
  const tab = await screen.findByRole("tab", { name: "视频" });
  await waitFor(() => expect(tab.disabled).toBe(false));
  fireEvent.click(tab);
  await waitFor(() => expect(screen.getByRole("button", { name: "开始创作" }).disabled).toBe(false));
  return screen.getByRole("textbox", { name: "视频创意" });
}

test("shows one selected format and keeps the gallery, wall and settings in sync across all three choices", async () => {
  const submit = vi.fn();
  const input = await openVideo(submit);
  const brief = "小猫从屋顶望向远处的海";
  fireEvent.change(input, { target: { value: brief } });
  const formats = within(screen.getByRole("group", { name: "视频创作方式" }));
  expect(formats.getAllByRole("button")).toHaveLength(3);
  function choose(name) {
    fireEvent.click(formats.getByRole("button", { name }));
    expect(formats.getByRole("button", { pressed: true })).toBe(formats.getByRole("button", { name }));
  }
  choose("插画视频");
  const wall = document.querySelector(".lh-wall");
  expect(wall.querySelector("[data-style]")).toBeNull();
  expect(wall.querySelector("[data-art]")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "模板库" })).toBeNull();
  const gallery = within(screen.getByRole("region", { name: "插画风格" }));
  expect(gallery.getAllByRole("button")).toHaveLength(8);
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const settings = () => screen.getByRole("button", { name: "插画设置" });
  fireEvent.click(gallery.getByRole("button", { name: "国风水墨" }));
  await waitFor(() => expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: "instant" }));
  expect(document.activeElement).toBe(input);
  expect(settings().textContent).toBe("国风水墨");
  expect(settings().dataset.highlighted).toBe("true");
  fireEvent.click(settings());
  const panel = within(screen.getByRole("dialog", { name: "插画设置" }));
  expect(panel.getByRole("button", { name:"国风水墨", pressed:true })).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name:/精致/ }));
  fireEvent.click(panel.getByRole("button", { name:"治愈绘本" }));
  fireEvent.click(panel.getByRole("button", { name:"完成" }));
  expect(gallery.getByRole("button", { pressed: true }).textContent).toBe("治愈绘本");
  choose("SVG 动画");
  expect(wall.querySelector("[data-art]")).toBeNull();
  expect(screen.getByLabelText("视频创意").value).toBe("");
  choose("HTML 视频");
  expect(screen.getByLabelText("视频创意").value).toBe(brief);
  expect(screen.getByRole("region", { name:"模板库" })).toBeTruthy();
  choose("SVG 动画");
  choose("插画视频");
  expect(settings().textContent).toBe("治愈绘本");
  expect(screen.getByLabelText("视频创意").value).toBe(brief);
  expect(submit).not.toHaveBeenCalled();
});

test("keeps HTML and SVG briefs and opens the created SVG session without putting the prompt in the URL", async () => {
  const submit = vi.fn().mockResolvedValue({ sessionId: "svg-session" });
  await openVideo(submit);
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
  expect(suggested).toBe("60");
  expect(screen.getByRole("button", {name:"视频时长"}).textContent).toBe("1 分钟");
  open("视频时长");
  open("2 分钟");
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
  open("开始创作");
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/animation/svg-session"));
  expect(mocks.push).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][0]).toMatchObject({ method: "POST", key: "test-key", body: {
    kind: "svg", prompt: "private SVG loop", ratio: "9:16", duration: 120, autoSound: false, storyPass: false,
  } });
  expect(editor().value).toBe("");
  open("HTML 视频");
  expect(editor().value).toBe("private HTML script");
  expect(mocks.api.mock.calls.filter(([url]) => url === catalogUrl)).toHaveLength(1);
// About fifty role lookups against the whole home page take close to the
// default five seconds on their own, so this walk-through gets a longer limit.
}, 20000);

test("sends a single HTML brief directly from home, preserving the selected style, narration and script review", async () => {
  let finish;
  const submit = vi.fn(() => new Promise(resolve => { finish = resolve; }));
  const editor = await openVideo(submit);
  const start = screen.getByRole("button", { name: "开始创作" });
  fireEvent.change(editor, { target: { value: "  " } });
  fireEvent.click(start);
  expect(submit).not.toHaveBeenCalled();
  expect(mocks.push).not.toHaveBeenCalled();
  const prompt = "生成一段讲解中国王朝历史更替的知识讲解视频";
  fireEvent.change(editor, { target: { value: `  ${prompt}  ` } });
  fireEvent.click(screen.getByRole("button", { name: "视觉风格" }));
  fireEvent.click(screen.getByRole("radio", { name: "水墨长卷" }));
  fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(editor, { key: "Enter", isComposing: true });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.keyDown(editor, { key: "Enter" });
  fireEvent.click(start);
  expect(start.disabled).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
  // The server reads the whole prompt, so it arrives exactly as typed, with the
  // list of sound options the user set by hand (none here). Production carries
  // on after the page closes whenever the background worker is ready.
  expect(submit.mock.calls[0][0].body).toMatchObject({
    kind: "html", prompt: `  ${prompt}  `, ratio: "16:9", flexible: true, style: "scroll", model: "director", terms: "terms-1",
    storyPass: true, recommended: true, sound: { voice: { mode: "library", id: "zh-1", quote: "voice-1" } },
    writing: { consent: true, manual: [] },
    autoApprove: false, background: true, research: false,
  });
  expect(mocks.push).not.toHaveBeenCalled();
  await act(async () => finish({ sessionId: "new-film" }));
  expect(mocks.push.mock.calls).toEqual([["/animation/new-film"]]);
  expect(editor.value).toBe("");
});

test("preserves the prompt and reuses the request key after a lost creation response", async () => {
  const submit = vi.fn().mockRejectedValueOnce(new Error("REQUEST_TIMEOUT")).mockResolvedValue({ sessionId: "recovered" });
  const editor = await openVideo(submit);
  fireEvent.change(editor, { target: { value: "星空，无旁白" } });
  const start = screen.getByRole("button", { name: "开始创作" });
  fireEvent.click(start);
  expect((await screen.findByRole("alert")).textContent).toContain("请求超时");
  expect(editor.value).toBe("星空，无旁白");
  expect(mocks.push).not.toHaveBeenCalled();
  fireEvent.click(start);
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/animation/recovered"));
  expect(submit).toHaveBeenCalledTimes(2);
  expect(mocks.key).toHaveBeenCalledTimes(1);
  // Auto writing sends the full request to the director instead of parsing keywords on the client.
  expect(submit.mock.calls[1][0].body.prompt).toBe("星空，无旁白");
  expect(submit.mock.calls[1][0].body).toEqual(submit.mock.calls[0][0].body);
  const [first, retry] = submit.mock.calls.map(([options]) => options.body);
  expect(retry).toEqual(first);
  expect(retry.writing).toEqual({ consent: true, manual: [] });
});

test("names attached notes in the consent line and sends nothing once consent is withdrawn", async () => {
  const submit = vi.fn().mockResolvedValue({ sessionId: "with-notes" });
  const editor = await openVideo(submit, <AttachNotes />);
  fireEvent.change(editor, { target: { value: "讲解资料" } });
  fireEvent.click(screen.getByRole("button", { name: "添加资料" }));
  const start = screen.getByRole("button", { name: "开始创作" });
  // The consent box has started ticked since 2026-12-19. It lists what will be sent.
  const consent = screen.getByRole("checkbox", { name: /notes.txt/ });
  expect(consent.checked).toBe(true);
  fireEvent.click(consent);
  expect(start.disabled).toBe(true);
  fireEvent.keyDown(editor, { key: "Enter" });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(consent);
  fireEvent.click(start);
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/animation/with-notes"));
  expect(submit.mock.calls[0][0].body.material).toEqual({ name: "notes.txt", text: "资料正文", consent: true });
});
