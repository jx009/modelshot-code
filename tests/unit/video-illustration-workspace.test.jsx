// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AnimationHome from "@/components/animation/AnimationHome";
import { WorkspaceHeaderProvider, WorkspaceHeaderSlot } from "@/components/creation/WorkspaceHeader";
import { VideoDraftProvider } from "@/components/video/VideoDrafts";
import { api } from "@/lib/client-api";

vi.mock("next-intl", () => ({ useLocale: () => "zh" }));
vi.mock("@/lib/client-api", () => ({ api: vi.fn(), requestKey: () => "unused" }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({}) }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({}) }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: () => null }));
vi.mock("@/components/animation/DirectorSound", () => ({ default: () => null }));
vi.mock("@/components/animation/AnimationPreview", () => ({ default: () => null }));
vi.mock("@/components/video/VideoProjectManager", () => ({ default: () => null, useVideoProjects: () => ({}) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps the studio title, gallery and open inspector on the selected format without navigating or creating a job", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  api.mockResolvedValueOnce({
    account: "a", backgroundReady: true,
    models: [{ id: "director", label: "动画模型", audioInspection: true, styles: [], pricing: {inputTokensPer1M: 100, cachedInputTokensPer1M: 50, outputTokensPer1M: 300} }],
    voices: [{ managed: true, provider: "v", defaultVoice: "s", quote: "v1", cost: 1, voices: [{id:"s",label:"知性女声"}] }],
  });
  const navigate = vi.fn();
  render(<VideoDraftProvider userId="a"><WorkspaceHeaderProvider>
    <div className="cr-topbar"><WorkspaceHeaderSlot name="title" /></div>
    <AnimationHome kind="html" modes={["html", "svg"]} onMode={navigate} />
  </WorkspaceHeaderProvider></VideoDraftProvider>);
  await screen.findByRole("button", {name:"动画模型"});
  const modes = within(screen.getByRole("group", {name:"视频创作方式"}));
  const choose = name => fireEvent.click(modes.getByRole("button", {name}));
  const prompt = screen.getByLabelText("创作需求");
  const story = "雨天的车站，女孩捡到一把黄伞。用一组插画讲述她寻找失主的故事。";
  fireEvent.change(prompt, {target:{value:story}});
  choose("插画视频");
  expect(screen.getByText("插画视频 · 新项目")).toBeTruthy();
  expect(screen.getByRole("button", {name:"开始创作"}).disabled).toBe(false);
  expect(screen.queryByText("查看示例时间轴")).toBeNull();
  expect(screen.getByText(/约 6 秒一幅/)).toBeTruthy();
  const gallery = within(screen.getByRole("region", {name:"插画风格"}));
  expect(gallery.getAllByRole("button")).toHaveLength(8);
  const pill = screen.getByRole("button", {name:"写实手绘漫画", expanded:false});
  fireEvent.click(pill);
  const panel = within(screen.getByRole("complementary", {name:"风格"}));
  fireEvent.click(panel.getByRole("button", {name:/精致/}));
  fireEvent.click(panel.getByRole("button", {name:"粉彩插画"}));
  expect(screen.getByText(/约 4 秒一幅/)).toBeTruthy();
  expect(gallery.getByRole("button", {pressed:true}).textContent).toBe("粉彩插画");
  expect(pill.textContent).toBe("粉彩插画");
  choose("HTML 视频");
  expect(screen.getByText("HTML · 新项目")).toBeTruthy();
  expect(panel.queryByRole("group", {name:"画面密度"})).toBeNull();
  expect(screen.queryByRole("region", {name:"插画风格"})).toBeNull();
  choose("插画视频");
  expect(panel.getByRole("button", {name:/精致/,pressed:true})).toBeTruthy();
  expect(panel.getByRole("button", {name:"粉彩插画",pressed:true})).toBeTruthy();
  fireEvent.keyDown(window, {key:"Escape"});
  await waitFor(() => expect(pill.getAttribute("aria-expanded")).toBe("false"));
  expect(prompt.value).toBe(story);
  expect(navigate).not.toHaveBeenCalled();
  expect(api.mock.calls.map(([url]) => url)).toEqual(["/api/animation/agent?catalog=1"]);
});
