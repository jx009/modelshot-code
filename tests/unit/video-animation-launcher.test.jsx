// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnimationLauncher from "../../src/components/video/AnimationLauncher.jsx";
import { VideoDraftProvider } from "../../src/components/video/VideoDrafts.jsx";

const { api, push } = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/client-api", () => ({ api, requestKey: () => "request" }));
vi.mock("@/lib/studio/project-list", () => ({ invalidateProjectLists: vi.fn() }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ push }) }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({}) }));
vi.mock("@/components/video/VideoModes", () => ({ default: () => null }));
vi.mock("@/components/video/LauncherVoices", () => ({ default: () => null }));
vi.mock("@/components/animation/AnimationStyles", () => ({ default: () => null }));
vi.mock("@/components/video/FrameParameters", () => ({
  default: () => null, SoundParameter: () => null,
  FilmParameter: ({ variant, children }) => variant === "writing" ? children(() => {}) : null,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); api.mockReset(); vi.clearAllMocks(); });

async function open(mode = "Verbatim", enabled = true) {
  vi.stubGlobal("scrollTo", vi.fn());
  api.mockResolvedValueOnce({
    account: "a", backgroundEnabled: enabled, backgroundReady: false,
    models: [{ id: "director", label: "Director", terms: "v1", pricing: { estimatePerCall: [1, 2] }, audioInspection: true }],
    voices: [{ managed: true, provider: "v", defaultVoice: "speaker", voices: [{ id: "speaker" }], quote: "offer", cost: 1 }],
  }).mockResolvedValueOnce({ sessionId: "session" });
  render(<VideoDraftProvider userId="a">
    <AnimationLauncher account="a" mode="html" modes={["html"]} visible setBusy={vi.fn()} />
  </VideoDraftProvider>);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(mode) }));
  const editor = screen.getByLabelText("Manuscript");
  fireEvent.change(editor, { target: { value: "你好，欢迎来到来塔绘梦。" } });
  const share = await screen.findByRole("checkbox", { name: /Share Manuscript with Director/ });
  const background = screen.queryByRole("checkbox", { name: /Continue production and billing/ });
  return { editor, share, background, start: screen.getByRole("button", { name: "Start creating" }) };
}

it.each(["Verbatim", "Adapt"])("defaults both choices on for %s and only submits on explicit start", async mode => {
  const { share, background, start } = await open(mode);
  expect(share.checked).toBe(true);
  expect(background.checked).toBe(true);
  expect(start.disabled).toBe(false);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/animation/session"));
  expect(api.mock.calls[1][1].body).toMatchObject({
    background: true, autoApprove: false, manuscript: { consent: true, text: "你好，欢迎来到来塔绘梦。" },
  });
});

it("keeps explicit choices after editing and never sends a manuscript with sharing off", async () => {
  const { editor, share, background, start } = await open();
  fireEvent.click(share);
  fireEvent.click(background);
  fireEvent.change(editor, { target: { value: "修改后的稿件。" } });
  expect(share.checked).toBe(false);
  expect(background.checked).toBe(false);
  expect(start.disabled).toBe(true);
  fireEvent.click(start);
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(share);
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body).toMatchObject({ background: false, manuscript: { text: "修改后的稿件。" } });
});

it("does not enable background billing when disabled on the server", async () => {
  const { background, start } = await open("Verbatim", false);
  expect(background).toBeNull();
  fireEvent.click(start);
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body.background).toBe(false);
});

it("keeps visible labels attached to the right fields and matches the hints to the writing mode", async () => {
  const { editor } = await open();
  const notes = screen.getByRole("textbox", { name: "Production notes", description: /Optional.*Excluded from narration/ });
  expect(screen.getByText("Production notes").control).toBe(notes);
  expect(screen.getByText("Manuscript").control).toBe(editor);
  expect(screen.getByRole("textbox", { name: "Manuscript", description: "Required" })).toBe(editor);
  expect(editor.getAttribute("aria-required")).toBe("true");
  expect(notes.placeholder).not.toMatch(/summary/i);
  expect(editor.placeholder).toMatch(/exact narration/i);
  fireEvent.click(screen.getByRole("button", {name:/Summarize/}));
  expect(notes.placeholder).toMatch(/summary/i);
  expect(editor.placeholder).toMatch(/article/i);
  fireEvent.click(screen.getByRole("button", {name:/Expand outline/}));
  expect(editor.placeholder).toMatch(/outline/i);
  expect(editor.value).toBe("你好，欢迎来到来塔绘梦。");
  expect(api).toHaveBeenCalledOnce();
});

it("lets the writer split mixed copy inside the script box while preserving manual instructions",async()=>{
  const {editor}=await open("Summarize");
  const notes=screen.getByLabelText("Production notes");
  fireEvent.change(notes,{target:{value:"面向初学者"}});
  fireEvent.change(editor,{target:{value:"帮我总结这篇文章：\n\n我学画画时犯过一个错误。"}});
  expect(editor.value).toContain("帮我总结");
  fireEvent.click(screen.getByRole("button",{name:"Separate instructions"}));
  expect(notes.value).toBe("面向初学者\n帮我总结这篇文章");
  expect(editor.value).toBe("我学画画时犯过一个错误。");
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button",{name:/Verbatim/}));
  fireEvent.change(editor,{target:{value:"帮我总结这篇文章：\n\n我学画画时犯过一个错误。"}});
  expect(screen.queryByText("Separate instructions")).toBeNull();
  expect(editor.value).toContain("帮我总结");
});

it("lets the author review a typed brief before starting and undo the split",async()=>{
  const {start}=await open();
  fireEvent.click(screen.getByRole("button",{name:"Remove script"}));
  const field=screen.getByLabelText("Video prompt");
  const brief="请总结下文\n原文：非常短的经历。";
  for (const c of brief) fireEvent.change(field,{target:{value:field.value+c}});
  expect(screen.getByLabelText("Video prompt")).toBe(field);
  fireEvent.click(start);
  expect(screen.getByLabelText("Manuscript").value).toBe("非常短的经历。");
  expect(api).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button",{name:"Use all as instructions"}));
  expect(screen.getByLabelText("Video prompt").value).toContain("非常短的经历。");
  fireEvent.click(start);
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body.manuscript).toBeUndefined();
});

it("splits pasted instructions, keeps both fields when changing the goal and never reads the instructions",async()=>{
  await open();
  fireEvent.click(screen.getByRole("button",{name:"Remove script"}));
  const notes="帮我把这篇文章做成视频，总结优化，而不是原封不动按照原文";
  const text="大家好，我是小 Love。我的经历只代表个人观察。";
  fireEvent.paste(screen.getByLabelText("Video prompt"),{clipboardData:{getData:()=>notes+"：\n\n"+text}});
  const field=screen.getByLabelText("Production notes");
  expect(field.value).toBe(notes);
  expect(screen.getByLabelText("Manuscript").value).toBe(text);
  fireEvent.change(field,{target:{value:"严格按稿，一字不改。"}});
  expect(screen.getByLabelText("Production notes")).toBe(field);
  expect(screen.queryByText(/Detected as/)).toBeNull();
  expect(screen.getByText(/AI reads the source after submission/)).toBeTruthy();
  expect(api).toHaveBeenCalledOnce();
  fireEvent.change(field,{target:{value:notes}});
  expect(screen.getByLabelText("Manuscript").value).toBe(text);
  fireEvent.click(screen.getByRole("button",{name:"Start creating"}));
  await waitFor(()=>expect(push).toHaveBeenCalledOnce());
  expect(api.mock.calls[1][1].body).toMatchObject({prompt:notes,storyPass:true,autoApprove:false,manuscript:{text,level:"auto"}});
});
