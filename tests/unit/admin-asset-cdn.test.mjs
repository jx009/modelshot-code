import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), asset: vi.fn(), audit: vi.fn(), auditOnce: vi.fn(), delivery: vi.fn(), get: vi.fn(), stream: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { asset: { findUnique: mocks.asset }, adminAuditLog: { create: mocks.audit, createMany: mocks.auditOnce } } }));
vi.mock("@/lib/domain/assets/cos-delivery", () => ({ assetDeliveryUrl: mocks.delivery }));
vi.mock("@/lib/infra/storage/s3", () => ({ objectStorage: () => ({ get: mocks.get, stream: mocks.stream }) }));
import { GET } from "../../src/app/api/admin/assets/[id]/route.js";

const asset = { id: "image", userId: "owner", status: "active", contentType: "image/png", objectKey: "letaidraw/originals/owner/image.png" };
const context = { params: Promise.resolve({ id: asset.id }) };
beforeEach(() => {
  mocks.auth.mockResolvedValue({ user: { id: "admin" } });
  mocks.asset.mockResolvedValue(asset);
  mocks.delivery.mockResolvedValue(`https://ai-cdn.iamshuaidi.com/${asset.objectKey}`);
  mocks.get.mockResolvedValue(Buffer.from("image"));
});

test("authorizes and audits before redirecting administrator previews to CDN", async () => {
  const response = await GET(new Request("https://example.test/api/admin/assets/image"), context);
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(`https://ai-cdn.iamshuaidi.com/${asset.objectKey}`);
  expect(mocks.audit).toHaveBeenCalledOnce();
  expect(mocks.get).not.toHaveBeenCalled();
});

test("does not return CDN links to an unauthorized visitor", async () => {
  mocks.auth.mockResolvedValueOnce({ response: new Response("Denied", { status: 403 }) });
  const response = await GET(new Request("https://example.test/api/admin/assets/image"), context);
  expect(response.status).toBe(403);
  expect(mocks.delivery).not.toHaveBeenCalled();
  expect(mocks.get).not.toHaveBeenCalled();
});

test("retains explicit source proxy access", async () => {
  const response = await GET(new Request("https://example.test/api/admin/assets/image?delivery=proxy"), context);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("image");
  expect(mocks.delivery).not.toHaveBeenCalled();
});

const video = { id: "film", userId: "owner", status: "active", contentType: "video/mp4", objectKey: "owner/original/film.mp4", bytes: 1000 };
const open = range => GET(new Request("https://example.test/api/admin/assets/film", { headers: range ? { range } : {} }), { params: Promise.resolve({ id: video.id }) });

test("streams administrator videos by range and audits the file once an hour", async () => {
  mocks.asset.mockResolvedValue(video);
  mocks.stream.mockImplementation(async () => "part");
  const whole = await open();
  expect(whole.status).toBe(200);
  expect(whole.headers.get("accept-ranges")).toBe("bytes");
  expect(whole.headers.get("content-length")).toBe("1000");
  const part = await open("bytes=200-");
  expect(part.status).toBe(206);
  expect(part.headers.get("content-range")).toBe("bytes 200-999/1000");
  expect(part.headers.get("content-length")).toBe("800");
  expect(mocks.stream).toHaveBeenLastCalledWith(video.objectKey, "bytes=200-999", expect.any(AbortSignal));
  expect((await open("bytes=1000-")).status).toBe(416);
  expect(mocks.stream).toHaveBeenCalledTimes(2);
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.delivery).not.toHaveBeenCalled();
  for (const [entry] of mocks.auditOnce.mock.calls) expect(entry).toMatchObject({ skipDuplicates: true,
    data: [{ adminId: "admin", action: "READ_ASSET", targetUserId: "owner", businessKey: expect.stringMatching(/^read-asset:admin:film:\d+$/) }] });
  expect(mocks.auditOnce).toHaveBeenCalledTimes(3);
});

test("does not read a video when the audit entry cannot be written", async () => {
  mocks.asset.mockResolvedValue(video);
  mocks.auditOnce.mockRejectedValueOnce(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await open()).status).toBe(500);
  expect(mocks.stream).not.toHaveBeenCalled();
});
