import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueFilmShare, ownerFilmShare, validFilmShare } from "../../src/lib/domain/studio/film-share.js";
import { manageVideoShare, sharedVideo } from "../../src/lib/domain/studio/video-share.js";
import { animationFeedback, sharedAnimation } from "../../src/lib/domain/studio/animation-agent.js";
import { publicUsage, nextUsage } from "../../src/lib/domain/studio/animation-project.js";

const { db, prepare } = vi.hoisted(() => ({ db: {}, prepare: vi.fn() }));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: db }));
vi.mock("../../src/lib/creation/access.js", () => ({ getCreationEnv: vi.fn(), assertCreationAccess: vi.fn() }));
vi.mock("../../src/lib/domain/studio/animation-render.js", () => ({ sharedDocument: prepare, animationEngine: vi.fn(), renderProject: vi.fn(), rendererEnabled: () => false }));

beforeEach(() => {
  vi.stubEnv("ENCRYPTION_KEY_VERSION", "1");
  vi.stubEnv("ENCRYPTION_KEY_1", "ab".repeat(32));
  prepare.mockReset().mockResolvedValue({ preview: "film", tracks: [], audio: [] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("resends the original link without extending it and keeps old hash-only links playable", () => {
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now);
  const record = issueFilmShare();
  const { link, expiresAt } = ownerFilmShare(record, "film");
  const token = link.split(".").at(-1);
  expect(link).toMatch(/^\/share#film\.[a-f0-9]{64}$/);
  expect(JSON.stringify(record)).not.toContain(token);
  expect(expiresAt).toBe(now + 7 * 86400000);
  expect(ownerFilmShare(record, "film")).toEqual({ link, expiresAt });
  const old = { shareHash: record.shareHash, shareUntil: expiresAt };
  expect(validFilmShare(old, token)).toBe(true);
  expect(ownerFilmShare(old, "film")).toEqual({ link: null, expiresAt });
  expect(validFilmShare(record, "0".repeat(64))).toBe(false);
  vi.mocked(Date.now).mockReturnValue(expiresAt);
  expect(validFilmShare(record, token)).toBe(false);
  expect(ownerFilmShare(record, "film")).toEqual({ link: null, expiresAt: null });
});

it("pins the saved animation, keeps sharing out of later versions, and revokes without another render", async () => {
  const session = { kind: "html", promptRatio: "16:9", promptDuration: 30 };
  const run = { userId: "owner", session, updatedAt: new Date(), tokenUsage: { ratio: "9:16", duration: 6 } };
  db.animationRun = {
    findFirst: vi.fn(async () => run),
    updateMany: vi.fn(async ({ data }) => { Object.assign(run, data); return { count: 1 }; }),
  };
  db.animationFile = { findMany: vi.fn(async () => []) };
  db.animationSession = { findUnique: vi.fn(async () => session) };
  const manage = share => animationFeedback("owner", { sessionId: "project", runId: "saved", share });
  expect(await manage("status")).toEqual({ link: null, expiresAt: null });
  expect(db.animationRun.updateMany).not.toHaveBeenCalled();
  const first = await manage(true);
  expect(db.animationRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "saved", userId: "owner", sessionId: "project", status: "completed" } }));
  expect(await manage(true)).toEqual(first);
  expect(await manage("status")).toEqual(first);
  expect(prepare).toHaveBeenCalledTimes(1);
  for (const projected of [publicUsage(run.tokenUsage), nextUsage(run.tokenUsage, run.tokenUsage, 8)]) {
    for (const field of ["shareHash", "shareCipher", "shareUntil"]) expect(projected).not.toHaveProperty(field);
  }
  const token = first.link.split(".").at(-1);
  await sharedAnimation("saved", token, { playback: true });
  expect(prepare).toHaveBeenLastCalledWith("owner", { kind: "html", promptRatio: "9:16", promptDuration: 6 }, expect.any(Map), { playback: true });
  await manage(false);
  await expect(sharedAnimation("saved", token)).rejects.toMatchObject({ status: 404 });
  expect(prepare).toHaveBeenCalledTimes(2);
});

it.each(["video", "motion-render"])("only serves a verified %s output while its link is active", async tool => {
  const asset = { userId: "owner", references: [{ entityId: "job" }], objectKey: "private", bytes: 1200 };
  let row = null;
  db.asset = { findFirst: vi.fn(async ({ where }) => where.userId && where.userId !== "owner" ? null : asset) };
  db.tryOn = { findFirst: vi.fn(async () => ({ snapshot: { tool }, resultData: { assets: [{ id: "movie" }] } })) };
  db.processingStep = {
    findUnique: vi.fn(async () => row),
    createMany: vi.fn(async ({ data }) => { row = { id: "entry", ...data[0] }; return { count: 1 }; }),
    deleteMany: vi.fn(async () => { row = null; return { count: 1 }; }),
  };
  await expect(manageVideoShare("other", "movie", true)).rejects.toMatchObject({ status: 404 });
  await expect(manageVideoShare("owner", "upload", true)).rejects.toMatchObject({ status: 404 });
  const first = await manageVideoShare("owner", "movie", true);
  expect(first.link).toMatch(/^\/share#mp4\.movie\.[a-f0-9]{64}$/);
  expect(await manageVideoShare("owner", "movie", true)).toEqual(first);
  expect(db.processingStep.createMany).toHaveBeenCalledTimes(1);
  const token = first.link.split(".").at(-1);
  expect(await sharedVideo("movie", token)).toEqual(asset);
  db.asset.findFirst.mockResolvedValueOnce(null);
  await expect(sharedVideo("movie", token)).rejects.toMatchObject({ status: 404 });
  await manageVideoShare("owner", "movie", false);
  await expect(sharedVideo("movie", token)).rejects.toMatchObject({ status: 404 });
});
