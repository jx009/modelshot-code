// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SharedFilm from "../../src/app/[locale]/share/SharedFilm";

const mocks = vi.hoisted(() => ({ open: vi.fn(), push: vi.fn(), signedIn: false, load: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next-auth/react", () => ({ useSession: () => mocks.signedIn
  ? { data: { user: { id: "visitor" } }, status: "authenticated" } : { status: "unauthenticated" } }));
vi.mock("../../src/components/auth/AuthProvider", () => ({ useAuth: () => ({ open: mocks.open }) }));
vi.mock("next/dynamic", () => ({ default: () => function Player({ tracks }) {
  return <div data-testid="shared-animation">{tracks[0]?.src}</div>;
} }));

const token = "a".repeat(64);
beforeEach(() => {
  mocks.signedIn = false;
  vi.stubGlobal("fetch", mocks.load);
  history.replaceState(null, "", `/zh/share#run.${token}`);
  mocks.load.mockResolvedValue({ ok: true, json: async () => ({ kind: "html", width: 1280, height: 720, duration: 4,
    preview: "<p>not part of the public DOM</p>", tracks: [{ input: 0, length: 4, type: "audio/mpeg" }], audio: ["AAAA"] }) });
});
afterEach(() => {
  cleanup(); history.replaceState(null, "", "/"); vi.unstubAllGlobals(); vi.clearAllMocks();
});

it("loads the mix for guests before asking them to sign in, with no share token in the callback", async () => {
  render(<SharedFilm locale="zh"/>);
  expect((await screen.findByTestId("shared-animation")).textContent).toBe("data:audio/mpeg;base64,AAAA");
  expect(mocks.load).toHaveBeenCalledWith("/api/animation/share", expect.objectContaining({ method: "POST" }));
  expect(mocks.load.mock.calls[0][1].body.get("link")).toBe(`run.${token}`);
  expect(mocks.open).not.toHaveBeenCalled();
  expect(screen.queryByText("not part of the public DOM")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "我也来做一个" }));
  expect(mocks.open).toHaveBeenCalledWith({ callbackUrl: "/zh/video" });
  expect(mocks.push).not.toHaveBeenCalled();
});

it("preserves public playback without a creation entry during an admin-only rollout", async () => {
  render(<SharedFilm locale="zh" canCreate={false}/>);
  await screen.findByTestId("shared-animation");
  expect(screen.queryByRole("button", { name: "我也来做一个" })).toBeNull();
});

it("opens the video workspace directly for a signed-in visitor", async () => {
  mocks.signedIn = true;
  render(<SharedFilm locale="en"/>);
  await screen.findByTestId("shared-animation");
  fireEvent.click(screen.getByRole("button", { name: "Make my own" }));
  expect(mocks.push).toHaveBeenCalledWith("/en/video");
  expect(mocks.open).not.toHaveBeenCalled();
});

it("does not mount a player or login wall for an expired or revoked link", async () => {
  mocks.load.mockResolvedValueOnce({ ok: false, status: 404 });
  render(<SharedFilm locale="zh"/>);
  expect((await screen.findByRole("alert")).textContent).toContain("已过期");
  expect(screen.queryByTestId("shared-animation")).toBeNull();
  expect(mocks.open).not.toHaveBeenCalled();
});
