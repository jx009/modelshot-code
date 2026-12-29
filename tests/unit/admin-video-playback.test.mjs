import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "../../src/app/api/admin/video-records/playback/route.js";
import { AppError } from "../../src/lib/http.js";
import { FILM_STREAM, readFilm, streamFilm } from "../../src/lib/video/film-stream.js";

const { db, auth, limit, prepare } = vi.hoisted(() => ({ db: {}, auth: vi.fn(), limit: vi.fn(), prepare: vi.fn() }));
vi.mock("../../src/lib/domain/assets/preview.js",()=>({imagePreview:async asset=>Buffer.from(asset.id)}));
vi.mock("../../src/lib/infra/storage/s3.js",()=>({objectStorage:()=>({})}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: db }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: auth }));
vi.mock("@/lib/domain/identity/rate-limit", () => ({ rateLimit: limit }));
vi.mock("../../src/lib/creation/access.js", () => ({ getCreationEnv: vi.fn(), assertCreationAccess: vi.fn() }));
vi.mock("../../src/lib/domain/studio/animation-render.js", () => ({ sharedDocument: prepare, animationEngine: async () => "engine", renderProject: vi.fn(), rendererEnabled: () => false }));

const session = { kind: "html", promptRatio: "16:9", promptDuration: 30 };
const film = { kind: "html", preview: "film", width: 720, height: 1280, duration: 6, tracks: [], audio: [], notices: "" };
let run, job, asset, files;
const open = (body = { id: "record" }, headers = {}) => POST(new Request("https://app.example.test/api/admin/video-records/playback", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
}));

beforeEach(() => {
  auth.mockResolvedValue({ user: { id: "admin", role: "admin" } });
  prepare.mockResolvedValue(film);
  run = { userId: "owner", status: "completed", session, tokenUsage: { ratio: "9:16", duration: 6 } };
  job = null; asset = null; files = [];
  db.animationRun = { findUnique: vi.fn(async () => run), findFirst: vi.fn(async () => run) };
  db.animationFile = { findMany: vi.fn(async () => files) };
  db.tryOn = { findFirst: vi.fn(async () => job) };
  db.asset = { findFirst: vi.fn(async () => asset) };
  db.adminAuditLog = { create: vi.fn(async () => ({})) };
});

it("rejects visitors and unexpected input before looking up a record", async () => {
  auth.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) });
  expect((await open()).status).toBe(403);
  expect((await open({ id: "record", userId: "owner" })).status).toBe(400);
  expect((await open(undefined, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect(db.animationRun.findUnique).not.toHaveBeenCalled();
  expect(db.adminAuditLog.create).not.toHaveBeenCalled();
});

it("authorizes and audits a numbered illustration without exposing a reference slot",async()=>{
  const body={id:"record",picture:0};
  auth.mockResolvedValueOnce({response:new Response(null,{status:403})});
  expect((await open(body)).status).toBe(403);
  expect(db.animationRun.findUnique).not.toHaveBeenCalled();
  db.adminAuditLog.createMany=vi.fn();
  const content=JSON.stringify({illustration:{anchors:{cast:"private-reference"}},scenes:[
    {panels:[{imageId:"displayed-illustration",illustration:{}}]}]});
  db.animationFile.findFirst=vi.fn(async()=>({content}));
  asset={id:"displayed-illustration"};
  const picture=await open(body);
  expect(picture.status).toBe(200);
  expect(picture.headers.get("content-type")).toBe("image/webp");
  expect(await picture.text()).toBe(asset.id);
  expect(db.adminAuditLog.createMany).toHaveBeenCalledWith({data:[expect.objectContaining({
    adminId:"admin",action:"READ_VIDEO",targetUserId:"owner",businessKey:expect.stringMatching(/^read-film-art:admin:record:/)
  })],skipDuplicates:true});
  expect((await open({...body,picture:1})).status).toBe(404);
  expect(db.asset.findFirst).toHaveBeenCalledOnce();
});

it("restores the pinned version without a share link and audits the read", async () => {
  const response = await open();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual(film);
  expect(prepare).toHaveBeenCalledWith("owner", { kind: "html", promptRatio: "9:16", promptDuration: 6 }, expect.any(Map), expect.objectContaining({ playback: true, stream: false }));
  expect(db.adminAuditLog.create).toHaveBeenCalledExactlyOnceWith({ data: { adminId: "admin", action: "READ_VIDEO", targetUserId: "owner",
    detail: JSON.stringify({ recordId: "record", reason: "generation_audit" }) } });
});

it("streams the mix in the player's format", async () => {
  prepare.mockImplementation(async (_owner, _session, _files, { signal }) => streamFilm(
    { ...film, audio: [null], tracks: [{ input: 0, length: 2, volume: 1 }] }, [async () => new Uint8Array([1, 2])], signal));
  const response = await open(undefined, { "x-film-stream": "1" });
  expect(response.headers.get("content-type")).toBe(FILM_STREAM);
  const result = await readFilm(response, new AbortController().signal);
  expect(result).toMatchObject({ preview: "film", tracks: [{ input: 0, duration: 2, volume: 1 }] });
  expect(await result.tracks[0].bytes).toEqual(new Uint8Array([1, 2]));
});

it("still plays early HTML films saved before the scene format", async () => {
  files = [{ path: "index.html", content: '<!DOCTYPE html><html><head></head><body><div id="stage">early film</div><script>window.mainTimeline = gsap.timeline({ paused: true }); window.mainTimeline.to("#stage", { opacity: 1 });</script></body></html>' }];
  const result = await (await open()).json();
  expect(result).toMatchObject({ kind: "html", width: expect.any(Number), duration: 6, tracks: [] });
  expect(result.preview).toContain("early film");
  expect(prepare).not.toHaveBeenCalled();
});

it("points finished jobs at the audited asset route and never at another account's file", async () => {
  run = null;
  job = { userId: "owner", status: "succeeded", resultData: { assets: [{ id: "movie" }] } };
  asset = { id: "movie", width: 1280, height: 720 };
  expect(await (await open()).json()).toEqual({ kind: "mp4", src: "/api/admin/assets/movie", width: 1280, height: 720 });
  expect(db.asset.findFirst.mock.calls[0][0].where).toEqual({ id: "movie", userId: "owner", status: "active", contentType: { startsWith: "video/" } });
  expect(db.adminAuditLog.create).toHaveBeenCalledOnce();
});

it("explains unfinished, deleted and unknown records without an audit entry", async () => {
  const code = async () => (await (await open()).json()).code;
  run.status = "running";
  expect(await code()).toBe("VIDEO_RECORD_UNFINISHED");
  run = null;
  expect(await code()).toBe("VIDEO_RECORD_NOT_FOUND");
  job = { userId: "owner", status: "failed", resultData: null };
  expect(await code()).toBe("VIDEO_RECORD_UNFINISHED");
  job = { userId: "owner", status: "succeeded", resultData: { assets: [{ id: "movie" }] } };
  expect(await code()).toBe("VIDEO_FILE_MISSING");
  expect(prepare).not.toHaveBeenCalled();
  expect(db.adminAuditLog.create).not.toHaveBeenCalled();
});

it("returns nothing when the limit is reached or the audit entry fails", async () => {
  limit.mockRejectedValueOnce(new AppError("RATE_LIMITED", 429, true));
  expect((await open()).status).toBe(429);
  expect(prepare).not.toHaveBeenCalled();
  db.adminAuditLog.create.mockRejectedValueOnce(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = await open();
  expect(failed.status).toBe(500);
  expect(await failed.text()).not.toContain("film");
});
