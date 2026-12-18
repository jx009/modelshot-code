// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import VideoEntry from "../../src/components/video/VideoEntry";
import { VideoDraftProvider, useVideoDrafts } from "../../src/components/video/VideoDrafts";
import { videoModes, videoDestination, ANIMATION_RATIOS } from "../../src/lib/video/entry-modes";
import { ANIMATION_RATIOS as accepted } from "../../src/lib/domain/studio/animation-templates";

const mocks = vi.hoisted(() => ({ api: vi.fn(), query: "", replace: vi.fn(), user: "a" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mocks.query) }));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: mocks.user ? "authenticated" : "unauthenticated", data: { user: { id: mocks.user } } }) }));
vi.mock("@/lib/client-api", () => ({ api: mocks.api }));
vi.mock("@/components/ui/BrandLoader", () => ({ default: () => null }));
vi.mock("@/components/ui/NavigationLink", () => ({ default: ({ children }) => <span>{children}</span> }));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ open: vi.fn() }) }));
vi.mock("@/hooks/useNavigationRouter", () => ({ useNavigationRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/components/animation/AnimationHome", () => ({ default: ({ kind, modes, onMode }) => <button onClick={() => onMode("svg")}>{kind}:{modes.join(",")}</button> }));
vi.mock("@/components/video/VideoWorkspace", () => ({ default: ({ documentId, initialMode }) => <p>{initialMode}:{documentId || "new"}</p> }));

beforeEach(() => {
  mocks.user = "a"; mocks.query = ""; mocks.replace.mockReset();
  mocks.api.mockReset().mockResolvedValue({ video: true, motion: true, animation: true, launcherVisibility: { video: false } });
});
afterEach(cleanup);

function entry(legacyKind) {
  return <VideoDraftProvider userId={mocks.user}><VideoEntry legacyKind={legacyKind}/></VideoDraftProvider>;
}

it("defaults to HTML and keeps a hidden model out of both the selector and explicit creation URLs", async () => {
  render(entry());
  fireEvent.click(await screen.findByText("html:html,svg"));
  expect(mocks.replace).toHaveBeenCalledWith("/video?mode=svg", { scroll: false });
  expect(mocks.api.mock.calls.map(([url]) => url)).toEqual(["/api/creation/capabilities"]);
  expect(videoDestination({ requested: "video", modes: ["html", "svg"] })).toEqual({ error: "unavailable" });
  expect(ANIMATION_RATIOS).toEqual(accepted);
});

it("respects the legacy SVG link without loading the model workspace", async () => {
  render(entry("svg"));
  expect(await screen.findByText("svg:html,svg")).toBeTruthy();
});

it("opens existing video documents independently of creation shortcuts", async () => {
  mocks.query = "document=old_1&mode=svg";
  render(entry());
  expect(await screen.findByText("video:old_1")).toBeTruthy();
  expect(mocks.api).not.toHaveBeenCalled();
  expect(videoDestination({ documentId: "old_2", requested: "motion", modes: [] }).mode).toBe("motion");
  expect(videoDestination({ documentId: "bad/id", modes: [] }).error).toBe("invalid");
});

it("hides single-shot creation even when enabled for the account or saved as the preferred mode", () => {
  const modes = videoModes({ animation: true, video: true, launcherVisibility: { video: true } });
  expect(modes).toEqual(["html", "svg"]);
  expect(videoDestination({ modes, preferred: "video" })).toEqual({ mode: "html" });
  expect(videoDestination({ modes, requested: "video" })).toEqual({ error: "unavailable" });
  expect(videoDestination({ modes: videoModes({ video: true }) })).toEqual({ error: "unavailable" });
  expect(videoDestination({ modes: [], preferred: "svg" })).toEqual({ error: "unavailable" });
});

function Brief() {
  const drafts = useVideoDrafts();
  return <input aria-label="brief" value={drafts.draft("html").prompt} onChange={e => drafts.edit("html", { prompt: e.target.value })}/>;
}

it("passes guest text into sign-in but never between accounts or back to guest", () => {
  const at = userId => <VideoDraftProvider userId={userId}><Brief/></VideoDraftProvider>;
  const view = render(at(null)), input = () => screen.getByLabelText("brief");
  fireEvent.change(input(), { target: { value: "guest" } });
  view.rerender(at("a"));
  expect(input().value).toBe("guest");
  view.rerender(at("b"));
  expect(input().value).toBe("");
  fireEvent.change(input(), { target: { value: "private" } });
  view.rerender(at(null));
  expect(input().value).toBe("");
});
