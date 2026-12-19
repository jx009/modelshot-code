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

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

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
