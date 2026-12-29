// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SharedFilm from "../../src/app/[locale]/share/SharedFilm";
import SharePlayer from "../../src/app/[locale]/share/SharePlayer";
import { FILM_STREAM, streamFilm } from "../../src/lib/video/film-stream.js";

const mocks = vi.hoisted(() => ({ open: vi.fn(), push: vi.fn(), signedIn: false, load: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next-auth/react", () => ({ useSession: () => mocks.signedIn
  ? { data: { user: { id: "visitor" } }, status: "authenticated" } : { status: "unauthenticated" } }));
vi.mock("../../src/components/auth/AuthProvider", () => ({ useAuth: () => ({ open: mocks.open }) }));
vi.mock("next/dynamic", () => ({ default: () => function Player({ tracks, initialTime, reload }) {
  return <div data-testid="shared-animation" data-time={initialTime} onClick={() => reload(1.5)}>{tracks[0]?.bytes ? "stream" : tracks[0]?.src}</div>;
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

it("shows the streamed player before the first audio response and cancels pending delivery on navigation", async () => {
  let cancelled = false;
  mocks.load.mockImplementationOnce(async (_, { signal }) => new Response(streamFilm({
    kind: "html", width: 640, height: 360, duration: 2, preview: "film", audio: [null],
    tracks: [{ input: 0, length: 2, volume: 1 }],
  }, [cancel => new Promise(resolve => cancel.addEventListener("abort", () => {
    cancelled = true;
    resolve(new Uint8Array(2));
  }))], signal), { headers: { "Content-Type": FILM_STREAM } }));
  const { unmount } = render(<SharedFilm locale="zh"/>);
  expect((await screen.findByTestId("shared-animation")).textContent).toBe("stream");
  expect(mocks.load.mock.calls[0][1].headers["X-Film-Stream"]).toBe("1");
  unmount();
  expect(cancelled).toBe(true);
});

it("recovers via legacy JSON at the interrupted position without carrying it to another share", async () => {
  render(<SharedFilm locale="zh"/>);
  fireEvent.click(await screen.findByTestId("shared-animation"));
  expect((await screen.findByTestId("shared-animation")).dataset.time).toBe("1.5");
  expect(mocks.load.mock.calls[1][1].headers["X-Film-Stream"]).toBeUndefined();
  history.replaceState(null, "", "/zh/share#other." + token);
  act(() => window.dispatchEvent(new Event("hashchange")));
  expect((await screen.findByTestId("shared-animation")).dataset.time).toBeUndefined();
  expect(mocks.load.mock.calls[2][1].headers["X-Film-Stream"]).toBe("1");
});

function viewer(bytes, resume = vi.fn(async () => {}), initialTime = 0) {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const close = vi.fn(async () => {});
  vi.stubGlobal("AudioContext", class {
    resume = resume;
    state = "running";
    currentTime = 0;
    close = close;
    decodeAudioData = vi.fn(async () => ({duration: 3}));
  });
  const reload = vi.fn();
  const {container, unmount} = render(<SharePlayer zh width={640} height={360} duration={3} preview="<main/>"
    tracks={[{input:0,bytes,volume:1,start:0,duration:3}]} initialTime={initialTime} reload={reload}/>);
  const source = container.querySelector("iframe").contentWindow;
  const post = vi.spyOn(source, "postMessage");
  const report = (data, target = source) => act(() => {
    window.dispatchEvent(new MessageEvent("message",{source:target,data:{source:"animation-preview",...data}}));
  });
  report({type:"ready",controllable:true}, window);
  expect(screen.getByText("正在准备画面…")).toBeTruthy();
  act(() => window.dispatchEvent(new Event("pagehide")));
  expect(post).not.toHaveBeenCalledWith(expect.objectContaining({type:"seek"}),"*");
  report({type:"ready",controllable:true});
  const toggle = () => fireEvent.click(container.querySelector(".film-screen button"));
  return {toggle,post,report,unmount,resume,close,reload};
}

it("resumes after a slow picture during playback but stays paused on a hidden page or a failed image",async()=>{
  const {toggle,report,resume}=viewer(new Promise(()=>{}));
  toggle();
  expect(resume).toHaveBeenCalledOnce();
  report({type:"pictures",state:"loading"});
  expect(screen.getByText("正在准备画面…")).toBeTruthy();
  report({type:"pictures",state:"ready"});
  expect(resume).toHaveBeenCalledTimes(2);
  report({type:"pictures",state:"loading"});
  act(()=>window.dispatchEvent(new Event("pagehide")));
  report({type:"pictures",state:"ready"});
  expect(resume).toHaveBeenCalledTimes(2);
  toggle();
  report({type:"pictures",state:"loading"});
  report({type:"pictures",state:"failed"});
  report({type:"pictures",state:"ready"});
  await act(async()=>{});
  expect(resume).toHaveBeenCalledTimes(3);
  expect(screen.getAllByLabelText("播放")).toHaveLength(2);
});

it("unlocks audio on the tap and never restarts a pending take after pagehide or seek", async () => {
  let finish;
  const { toggle, resume, post, report, unmount, close } = viewer(new Promise(resolve => { finish = resolve; }));
  expect(resume).not.toHaveBeenCalled();
  toggle();
  expect(resume).toHaveBeenCalledOnce();
  await act(async () => {});
  expect(screen.getByText("正在缓冲声音…")).toBeTruthy();
  act(() => window.dispatchEvent(new Event("pagehide")));
  fireEvent.change(screen.getByRole("slider"),{target:{value:"1.5"}});
  report({type:"time", request:1});
  expect(post).toHaveBeenCalledWith(expect.objectContaining({type:"seek",time:1.5}),"*");
  await act(async () => { finish(new Uint8Array(4)); });
  expect(screen.getAllByLabelText("播放")).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
  unmount();
  expect(close).toHaveBeenCalledOnce();
});

it("offers reload for an interrupted clip and a silent path if the device refuses audio", async () => {
  const {toggle,reload,unmount,post} = viewer(Promise.resolve(null),undefined,1.25);
  expect(post).toHaveBeenCalledWith(expect.objectContaining({type:"seek",time:1.25}),"*");
  await act(async () => toggle());
  fireEvent.click(screen.getByText("重新加载"));
  expect(reload).toHaveBeenCalledWith(1.25);
  unmount();
  const refused = viewer(Promise.resolve(null), async () => { throw new Error("blocked"); });
  await act(async () => refused.toggle());
  expect(screen.getByRole("alert").textContent).toContain("点播放重试");
  fireEvent.click(screen.getByLabelText("静音"));
  refused.toggle();
  expect(screen.getAllByLabelText("暂停")).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
});
