// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const pasteArticle = (field, text, files = [], html = "") => fireEvent.paste(field, {
  clipboardData: { files, getData: type => type === "text/plain" ? text : type === "text/html" ? html : "" },
});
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

function mount(account = "a", zh = false) {
  return render(<VideoDraftProvider userId={account}>
    <AnimationLauncher account={account} mode="html" modes={["html"]} zh={zh} visible setBusy={vi.fn()} />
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

it("keeps a verbatim script intact when adding it after the screenshot", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("image.png")]);
  await screen.findByRole("button",{name:"View screenshot 1"});
  const intro="下面是我的稿子，根据我的稿子生成视频：";
  const script="大家好，今天来画一张图。";
  expect(pasteArticle(screen.getByLabelText("Video prompt"),intro+script)).toBe(false);
  expect(screen.getByRole("button",{name:"Verbatim",pressed:true})).toBeTruthy();
  expect(screen.getByLabelText("Production notes").value).toBe(intro);
  expect(screen.getByLabelText("Manuscript").value).toBe(script);
  const start=screen.getByRole("button",{name:"Start creating"});
  await waitFor(()=>expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  const {body}=api.mock.calls.find(([url])=>url.includes("action=create"))[1];
  expect(body).toMatchObject({prompt:intro,storyPass:true,autoApprove:false,writing:{consent:true},
    manuscript:{text:script,mode:"exact",level:"rewrite"},screens:{items:[{id:"asset_0000000000000001"}]}});
});

it.each([true,false])("imports a complete narration alongside a screenshot, respecting an explicit brief choice: %s",async explicit=>{
  const {container}=mount();
  const mode=screen.getByRole("button",{name:"Write from brief",pressed:true});
  if (explicit) fireEvent.click(mode);
  const text="大家好，今天我们演示如何新建一张图。";
  const files=[new File([text],"口播稿.txt"),png("step1.png")];
  fireEvent.change(container.querySelector('input[type="file"][accept*=".zip"]'),{target:{files}});
  expect((await screen.findByLabelText("Manuscript")).value).toBe(text);
  expect(screen.getByRole("button",{name:explicit?"Write from brief":"Verbatim",pressed:true})).toBeTruthy();
  expect(!!screen.queryByRole("button",{name:"Edit script"})).toBe(!explicit);
  await screen.findByRole("button",{name:"View screenshot 1"});
  const start=screen.getByRole("button",{name:"Start creating"});
  await waitFor(()=>expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  const {body}=api.mock.calls.find(([url])=>url.includes("action=create"))[1];
  expect(body.manuscript).toMatchObject({text,mode:explicit?"guided":"exact",level:explicit?"auto":"rewrite"});
  expect(body.writing.consent).toBe(true);
});

it("imports a production brief as instructions even when it contains numbered example scenes",async()=>{
  const {container}=mount();
  const text="视频制作总提示词：图表教程\n一、视频制作定位\n请你扮演一名专业导演。\n场景一：创建表格\n场景二：选择数据";
  fireEvent.change(container.querySelector('input[type="file"][accept*=".zip"]'),{target:{files:[new File([text],"要求.txt")]}});
  await waitFor(()=>expect(screen.getByLabelText("Video prompt").value).toBe(text));
  expect(screen.queryByLabelText("Manuscript")).toBeNull();
  expect(screen.queryByText(/storyboard cues found/)).toBeNull();
  expect(screen.queryByRole("button",{name:"Edit script"})).toBeNull();
});

it("keeps pasted text as text and ignores the picture that travels with it", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  paste([png("cells.png")], "从表格复制的文字");
  expect(screen.queryByRole("region", { name: "Screenshots" })).toBeNull();
  expect(uploadImage).not.toHaveBeenCalled();
});

it("shows the cleaned script before submitting and never uploads or submits missing pictures",async()=>{
  mount();
  await waitFor(()=>expect(api).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button",{name:"Verbatim"}));
  const editor=screen.getByLabelText("Manuscript");
  const raw="先打开画板。[图片][image]\n![image-123]\n再点击[导出]。";
  expect(pasteArticle(editor,raw)).toBe(false);
  expect(editor.value).toBe("先打开画板。\n再点击[导出]。");
  expect(screen.getByText(/Skipped 3 image placeholders/)).toBeTruthy();
  expect(screen.queryByRole("region",{name:"Screenshots"})).toBeNull();
  expect(uploadImage).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledOnce();
  const start=screen.getByRole("button",{name:"Start creating"});
  await waitFor(()=>expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  const {body}=api.mock.calls.find(([url])=>url.includes("action=create"))[1];
  expect(body.manuscript).toMatchObject({mode:"exact",text:editor.value});
  expect(JSON.stringify(body)).not.toMatch(/图片|image-123|\[image\]|scriptCleanup/);
  expect(body.screens).toBeUndefined();
});

it("cleans imported copy only in Verbatim and lets the author undo without losing notes",async()=>{
  const {container}=mount();
  const raw="甲[图片][IMAGE]乙，读一下 https://example.test。";
  fireEvent.click(screen.getByRole("button",{name:"Write from brief"}));
  fireEvent.change(container.querySelector('input[type="file"][accept*=".zip"]'),{target:{files:[new File([raw],"文章.md")]}});
  const editor=await screen.findByLabelText("Manuscript");
  expect(editor.value).toBe(raw);
  const notes=screen.getByLabelText("Production notes");
  fireEvent.change(notes,{target:{value:"保留[图片]提示"}});
  const verbatim=screen.getByRole("button",{name:"Verbatim"});
  fireEvent.click(verbatim);
  expect(editor.value).toBe("甲乙，读一下。");
  fireEvent.click(screen.getByRole("button",{name:"Write from brief"}));
  expect(editor.value).toBe(raw);
  fireEvent.click(verbatim);
  fireEvent.click(screen.getByRole("button",{name:"Undo cleanup"}));
  expect(editor.value).toBe(raw);
  expect(notes.value).toBe("保留[图片]提示");
  expect(verbatim.getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button",{name:"Undo cleanup"})).toBeNull();
});

it("limits cleanup to the pasted selection, keeps locks, and ignores placeholders alone",async()=>{
  mount();
  fireEvent.click(screen.getByRole("button",{name:"Verbatim"}));
  const editor=screen.getByLabelText("Manuscript");
  expect(pasteArticle(editor,"[图片][image]")).toBe(false);
  expect(editor.value).toBe("");
  expect(screen.getByRole("button",{name:"Start creating"}).disabled).toBe(true);
  const original="网址 https://example.test 旧内容结尾。";
  fireEvent.change(editor,{target:{value:original}});
  editor.setSelectionRange(0,2);
  fireEvent.select(editor);
  fireEvent.click(screen.getByRole("button",{name:"Lock selection"}));
  const at=original.indexOf("旧内容");
  editor.setSelectionRange(at,at+3);
  expect(pasteArticle(editor,"[图片]")).toBe(false);
  expect(editor.value).toBe(original);
  editor.setSelectionRange(at,at+3);
  expect(pasteArticle(editor,"新[image]内容")).toBe(false);
  expect(editor.value).toBe(original.replace("旧内容","新内容"));
  expect(screen.getByRole("button",{name:"Unlock passage 1"}).textContent).toBe("网址");
  fireEvent.change(editor,{target:{value:editor.value+"补充。"}});
  expect(screen.queryByRole("button",{name:"Undo cleanup"})).toBeNull();
});

it("extracts the available screenshot while skipping orphan image labels in the same paste",async()=>{
  mount();
  await waitFor(()=>expect(api).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button",{name:"Verbatim"}));
  const editor=screen.getByLabelText("Manuscript");
  const text="### 导出\n打开[画板](https://example.test/board)。[图片]\n![画板](https://cdn.example.test/board.png)\n点击**导出**。![image-23]";
  expect(pasteArticle(editor,text)).toBe(false);
  expect(await screen.findByText("1 screenshot")).toBeTruthy();
  expect(editor.value).toBe("导出\n打开画板。\n\n点击导出。");
  expect(screen.getByText(/Skipped 2 image placeholders/)).toBeTruthy();
  expect(api.mock.calls.filter(([url])=>url==="/api/upload/remote").map(([,o])=>o.body.url)).toEqual(["https://cdn.example.test/board.png"]);
});

it("pastes an article straight into the prompt and sends screenshots in reading order without the links", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  const field = screen.getByLabelText("Video prompt");
  fireEvent.change(field, {target: {value: "保留步骤，替换这里讲给新人听。"}});
  field.setSelectionRange(5, 9);
  const urls = [10, 4, 7, 3, 1].map(n => "https://cdn.example.com/" + n + ".png");
  const ids = urls.map((_, i) => "asset_remote_0000000" + i);
  for (const assetId of ids) api.mockResolvedValueOnce({assetId});
  const article = [
    "今天演示[画板](https://example.com/?ref=article)的用法。",
    "### 第一步", "打开画板。", "![画板](" + urls[0] + ")",
    "### 第二步", "打开工具栏。", "![](" + urls[1] + ")",
    "### 第三步", "选择颜色。", "![](" + urls[2] + ")",
    "### 第四步", "选择格式。", "![](" + urls[3] + ")", "点击导出。", "![](" + urls[4] + ")",
    "## 常见问题", "如何修改画布大小？",
  ].join("\n\n");
  expect(pasteArticle(field, article, [png("preview.png")])).toBe(false);
  const editor = await screen.findByLabelText("Manuscript");
  expect(screen.getByLabelText("Production notes").value).toBe("保留步骤，讲给新人听。");
  expect(editor.value).toContain("今天演示画板的用法。");
  expect(editor.value).toContain("如何修改画布大小？");
  expect(editor.value).not.toMatch(/https|!\[/);
  expect(screen.getByText("5 screenshots")).toBeTruthy();
  expect(screen.getByText(/Extracted 5 screenshots/)).toBeTruthy();
  const start = screen.getByRole("button", {name: "Start creating"});
  await waitFor(() => expect(start.disabled).toBe(false));
  expect(api.mock.calls.filter(([url]) => url === "/api/upload/remote").map(([, opts]) => opts.body.url)).toEqual(urls);
  expect(uploadImage).not.toHaveBeenCalled();
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  const {body} = api.mock.calls.find(([url]) => url.includes("action=create"))[1];
  expect(body.manuscript).toMatchObject({level: "auto", text: editor.value});
  expect(body.screens.items.map(item => item.id)).toEqual(ids);
  expect(body.screens.items.map(item => item.heading)).toEqual(["第一步", "第二步", "第三步", "第四步", "第四步"]);
  expect(body.screens.items[3].suffix.startsWith("点击导出。")).toBe(true);
  expect(body.screens.items[4].prefix.endsWith("点击导出。")).toBe(true);
  expect(JSON.stringify(body.screens)).not.toContain("example.com");
});

it("extracts article pictures from rich clipboard data only when its visible text matches", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  const field = screen.getByLabelText("Video prompt");
  const html = '<h2>第一步</h2><p>打开<a href="https://example.com/page">画板</a>。</p>' +
    '<script>ignore()</script><div style="display:none">隐藏内容<img src="https://cdn.example.com/hidden.png"></div>' +
    '<img src="https://cdn.example.com/icon.png" width="16"><img src="https://cdn.example.com/pixel.png" height="1">' +
    '<a href="https://example.com"><img alt="画板" src="https://cdn.example.com/board.png?a=1&amp;b=2"></a>' +
    '<p>选择颜色。</p>';
  expect(pasteArticle(field, "其他文字", [], html)).toBe(true);
  expect(api).toHaveBeenCalledOnce();
  expect(pasteArticle(field, "第一步\n打开画板。\n选择颜色。", [], html)).toBe(false);
  const editor = await screen.findByLabelText("Manuscript");
  expect(editor.value).toBe("## 第一步\n\n打开画板。\n\n选择颜色。");
  expect(screen.getByText("1 screenshot")).toBeTruthy();
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
  expect(api.mock.calls[1][1].body.url).toBe("https://cdn.example.com/board.png?a=1&b=2");
});

it("replaces the manuscript selection and lets the author supply an unavailable remote image in place", async () => {
  const {container} = mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", {name: "Add script"}));
  const editor = screen.getByLabelText("Manuscript");
  const notes = screen.getByLabelText("Production notes");
  const text = "打开画板。\n![画板](https://cdn.example.com/a.png)";
  expect(pasteArticle(notes, text)).toBe(true);
  fireEvent.change(notes, {target: {value: "配上解说"}});
  fireEvent.change(editor, {target: {value: "开头。旧内容结尾。"}});
  editor.setSelectionRange(3, 6);
  api.mockRejectedValueOnce(new Error("IMAGE_DOWNLOAD_REJECTED"));
  expect(pasteArticle(editor, text)).toBe(false);
  expect(await screen.findByText("Could not fetch")).toBeTruthy();
  expect(editor.value).toBe("开头。打开画板。结尾。");
  expect(notes.value).toBe("配上解说");
  fireEvent.click(screen.getByRole("button", {name: "Add the file for screenshot 1: a.png"}));
  fireEvent.change(container.querySelector('.sc-tray input[type="file"]'), {target: {files: [png("new.png")]}});
  expect(await screen.findByRole("button", {name: "View screenshot 1"})).toBeTruthy();
  expect(uploadImage).toHaveBeenCalledOnce();
  expect(screen.getByText("1 screenshot")).toBeTruthy();
});

it("limits simultaneous article requests and retries only missing URLs without disturbing the edited manuscript or screenshot order", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Verbatim" }));
  const field = screen.getByLabelText("Manuscript");
  const urls = [1, 2, 3, 4, 5].map(n => "https://screens-1234567890.cos.ap-guangzhou.myqcloud.com/img/" + n + ".png");
  const article = urls.map((url, i) => "第 " + (i + 1) + " 步。\n![image-" + i + "](" + url + ")").join("\n");
  const ids = urls.map((_, i) => "asset_remote_0000000" + i);
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  const requests = () => api.mock.calls.filter(([url]) => url === "/api/upload/remote").map(([, options]) => options.body.url);
  api.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    .mockResolvedValueOnce({assetId: ids[2]}).mockResolvedValueOnce({}).mockResolvedValueOnce({assetId: ids[4]});
  pasteArticle(field, article);
  await waitFor(() => expect(requests()).toEqual(urls.slice(0, 2)));
  const edited = field.value + "\n最后保存。";
  fireEvent.change(field, { target: { value: edited } });
  await act(async () => {
    first.reject(Object.assign(new Error(), {code: "IMAGE_DNS_FAILED", status: 502}));
    second.resolve({assetId: ids[1]});
  });
  expect(await screen.findByText("DNS failed")).toBeTruthy();
  expect(await screen.findByText("Bad response")).toBeTruthy();
  expect(requests()).toEqual(urls);
  api.mockResolvedValueOnce({assetId: ids[0]}).mockResolvedValueOnce({assetId: ids[3]});
  fireEvent.click(screen.getByRole("button", {name: /Retry fetching 2 images/}));
  await screen.findByRole("button", {name: "View screenshot 4"});
  expect(requests()).toEqual([...urls, urls[0], urls[3]]);
  expect(screen.queryByText(/Retry fetching/)).toBeNull();
  expect(field.value).toBe(edited);
  fireEvent.click(screen.getByRole("button", {name: "Start creating"}));
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  const {body} = api.mock.calls.find(([url]) => url.includes("action=create"))[1];
  expect(body.screens.items.map(item => item.id)).toEqual(ids);
  expect(body.manuscript.text).toBe(edited);
  expect(JSON.stringify(body)).not.toMatch(/myqcloud|IMAGE_DNS_FAILED/);
});

it.each([
  ["IMAGE_ACCESS_DENIED", "图床拒绝访问"],
  ["UNSAFE_IMAGE_URL", "图片地址受限"],
])("retries all five unavailable pictures in a pasted Chinese article in one click after %s", async (code, message) => {
  mount("a", true);
  await waitFor(() => expect(api).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "逐字照稿" }));
  const editor = screen.getByLabelText("视频原稿");
  const urls = [120, 2040, 3767, 5133, 8492].map(n => "https://screens-1234567890.cos.ap-guangzhou.myqcloud.com/img/" + n + ".png");
  const article = urls.map((url, i) => "步骤 " + (i + 1) + "。\n![image-" + i + "]\\(" + url.replace(":", "\\:") + ")").join("\n");
  for (const _url of urls) api.mockRejectedValueOnce(Object.assign(new Error(), { code, status: 400 }));
  pasteArticle(editor, article);
  const retry = await screen.findByRole("button", { name: "重试取图（5 张）" });
  expect(screen.getAllByText(message)).toHaveLength(5);
  expect(screen.getAllByTitle(code + " · HTTP 400")).toHaveLength(5);
  const edited = editor.value + "\n保留这句修改。";
  fireEvent.change(editor, { target: { value: edited } });
  fireEvent.click(retry);
  await waitFor(() => expect(screen.getAllByRole("button", { name: /查看第 \d 张截图/ })).toHaveLength(5));
  expect(api.mock.calls.filter(([url]) => url === "/api/upload/remote").map(([, options]) => options.body.url)).toEqual([...urls, ...urls]);
  expect(editor.value).not.toMatch(/http|image-/);
  expect(editor.value).toBe(edited);
  expect(uploadImage).not.toHaveBeenCalled();
});

it.each(["success", "failure"])("ignores a late remote %s after manually replacing a screenshot", async outcome => {
  const {container} = mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  const pending = Promise.withResolvers();
  api.mockReturnValueOnce(pending.promise);
  pasteArticle(screen.getByLabelText("Video prompt"), "打开画板。\n![画板](https://cdn.example.test/step.png)");
  await screen.findByText("Fetching");
  fireEvent.click(screen.getByRole("button", {name: "Add the file for screenshot 1: step.png"}));
  fireEvent.change(container.querySelector('.sc-tray input[type="file"]'), {target: {files: [png("manual.png")]}});
  await screen.findByRole("button", { name: "View screenshot 1" });
  await act(async () => {
    if (outcome === "success") pending.resolve({assetId: "asset_remote_00000001"});
    else pending.reject(new Error("failed"));
  });
  expect(screen.queryByText(/Retry fetching/)).toBeNull();
  expect(screen.getByRole("button", {name: "View screenshot 1"}).style.backgroundImage).toContain("manual.png");
  fireEvent.click(screen.getByRole("button", {name: "Start creating"}));
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  const {body} = api.mock.calls.find(([url]) => url.includes("action=create"))[1];
  expect(body.screens.items.map(item => item.id)).toEqual(["asset_0000000000000001"]);
});

it("checks the final manuscript before fetching pictures and never counts link length as narration", async () => {
  mount();
  await waitFor(() => expect(api).toHaveBeenCalled());
  const field = screen.getByLabelText("Video prompt");
  const images = Array.from({length: 6}, (_, i) => "![](https://cdn.example.com/" + i + ".png?q=" + "x".repeat(1850) + ")").join("\n");
  expect(pasteArticle(field, "正文。\n" + images)).toBe(false);
  const editor = await screen.findByLabelText("Manuscript");
  expect(editor.value).toBe("正文。");
  await waitFor(() => expect(api).toHaveBeenCalledTimes(7));
  editor.setSelectionRange(3, 3);
  expect(pasteArticle(editor, "文".repeat(6998) + "\n![](https://cdn.example.com/extra.png)")).toBe(false);
  expect(screen.getByRole("alert").textContent).toContain("7000");
  expect(editor.value).toBe("正文。");
  expect(api).toHaveBeenCalledTimes(7);
  expect(screen.getByText("6 screenshots")).toBeTruthy();
});

it("holds a pasted article locally until sign-in", async () => {
  mount(null);
  expect(pasteArticle(screen.getByLabelText("Video prompt"), "打开工具栏。\n![](https://cdn.example.com/step.png)")).toBe(false);
  expect(await screen.findByText("Fetches after sign-in")).toBeTruthy();
  expect(screen.getByLabelText("Manuscript").value).toBe("打开工具栏。");
  fireEvent.click(screen.getByRole("button", {name: "Remove screenshot 1"}));
  expect(screen.queryByRole("region", {name: "Screenshots"})).toBeNull();
  expect(screen.getByLabelText("Manuscript").value).toBe("打开工具栏。");
  expect(api).not.toHaveBeenCalled();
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
