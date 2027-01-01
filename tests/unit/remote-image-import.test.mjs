import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "../../src/app/api/upload/remote/route.js";
import { importPastedArticle } from "../../src/lib/video/manuscript-import.js";
import { downloadProviderImage } from "../../src/lib/infra/storage/download.js";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(), resolve4: vi.fn(), resolve6: vi.fn(), setServers: vi.fn(), get: vi.fn(),
  createImage: vi.fn(), rateLimit: vi.fn(),
}));
vi.mock("node:dns/promises", () => ({
  lookup: mocks.lookup,
  Resolver: class { setServers = mocks.setServers; resolve4 = mocks.resolve4; resolve6 = mocks.resolve6; },
}));
vi.mock("node:https", () => ({ default: { get: mocks.get } }));
vi.mock("@/lib/require-user", () => ({ requireUser: async () => ({ id: "author" }) }));
vi.mock("@/lib/domain/identity/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/lib/domain/assets/service", () => ({
  IMAGE_LIMITS: { bytes: 128 }, createImage: mocks.createImage, assetUrl: id => "/api/assets/" + id,
}));

const host = "article-screens-1234567890.cos.ap-guangzhou.myqcloud.com";
const url = "https://" + host + "/img/202612251240120.png";
const local = { address: "10.2.3.4", family: 4 };
const cosInternal = { address: "169.254.0.47", family: 4 };
const publicIp = { address: "8.8.8.8", family: 4 };
const bytes = Buffer.from([137, 80, 78, 71]);
function post(source = url) {
  return POST(new Request("https://editor.example.test/api/upload/remote", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: source }),
  }));
}
function response(statusCode = 200, headers = {}) {
  return (_url, _options, callback) => {
    const stream = Object.assign(Readable.from([bytes]), { statusCode, headers });
    callback(stream);
    return new EventEmitter();
  };
}
beforeEach(() => {
  mocks.lookup.mockResolvedValue([publicIp]);
  mocks.resolve4.mockResolvedValue([publicIp.address]);
  mocks.resolve6.mockResolvedValue([]);
  mocks.get.mockImplementation(response());
  mocks.createImage.mockResolvedValue({ id: "asset_000000000000001", width: 16, height: 8 });
});

it("imports an escaped COS article image through verified public DNS when the cloud only returns internal addresses", async () => {
  mocks.lookup.mockResolvedValue([local, { address: "100.64.0.1", family: 4 }]);
  const article = importPastedArticle("第一步，打开画板。\n![image-123]\\(https\\://" + host + "/img/202612251240120.png)");
  const result = await post(article.images[0].ref + "?v=1");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ assetId: "asset_000000000000001" });
  expect(mocks.setServers).toHaveBeenCalledWith(["119.29.29.29"]);
  expect(mocks.resolve4).toHaveBeenCalledExactlyOnceWith(host);
  expect(mocks.get).toHaveBeenCalledOnce();
  const [target, options] = mocks.get.mock.calls[0];
  expect(target.href).toBe(url + "?v=1");
  expect(options.agent).toBe(false);
  const callback = vi.fn();
  options.lookup(host, { all: true }, callback);
  expect(callback).toHaveBeenCalledWith(null, [publicIp]);
  options.lookup(host, {}, callback);
  expect(callback).toHaveBeenCalledWith(null, publicIp.address, 4);
  expect(mocks.createImage).toHaveBeenCalledWith("author", bytes);
});

it("re-resolves a same-region COS 169.254.0.x endpoint and pins only the public answers", async () => {
  const external = [publicIp, { address: "1.1.1.1", family: 4 }];
  mocks.lookup.mockResolvedValue([cosInternal]);
  mocks.resolve4.mockResolvedValue(external.map(record => record.address));
  const result = await post();
  expect(await result.json()).toMatchObject({ assetId: "asset_000000000000001" });
  expect(mocks.resolve4).toHaveBeenCalledExactlyOnceWith(host);
  expect(mocks.get).toHaveBeenCalledOnce();
  const [target, options] = mocks.get.mock.calls[0];
  expect(target.href).toBe(url);
  const callback = vi.fn();
  options.lookup(host, { all: true }, callback);
  expect(callback).toHaveBeenCalledWith(null, external);
  options.lookup(host, {}, callback);
  expect(callback).toHaveBeenLastCalledWith(null, external[0].address, 4);
});

it.each([
  ["other-9876543210.cos.ap-shanghai.myqcloud.com", { address: "169.254.0.65", family: 4 }],
  ["pictures.example.org", cosInternal],
  ["public-assets.oss-cn-hangzhou.aliyuncs.com", local],
  ["photos.example.net", { address: "fc00::1", family: 6 }],
])("uses a public answer for %s without sending the object path or query to DNS", async (name, record) => {
  mocks.lookup.mockResolvedValue([record]);
  const source = "https://" + name + "/path/photo.png?sign=example";
  expect((await post(source)).status).toBe(200);
  expect(mocks.resolve4).toHaveBeenCalledExactlyOnceWith(name);
  expect(mocks.resolve6).not.toHaveBeenCalled();
  const [target, options] = mocks.get.mock.calls[0];
  expect(target.href).toBe(source);
  const callback = vi.fn();
  options.lookup(name, { all: true }, callback);
  expect(callback).toHaveBeenCalledWith(null, [publicIp]);
});

it("accepts a public IPv6-only image host when the public resolver has no A record", async () => {
  mocks.lookup.mockResolvedValue([local]);
  mocks.resolve4.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENODATA" }));
  mocks.resolve6.mockResolvedValue(["2606:4700:4700::1111"]);
  expect((await post("https://cdn.example.org/picture.png")).status).toBe(200);
  expect(mocks.resolve6).toHaveBeenCalledExactlyOnceWith("cdn.example.org");
  const callback = vi.fn();
  mocks.get.mock.calls[0][1].lookup("cdn.example.org", {}, callback);
  expect(callback).toHaveBeenCalledWith(null, "2606:4700:4700::1111", 6);
});

it("bounds connection attempts and keeps an alternate address family without resolving again", async () => {
  const ipv6 = { address: "2606:4700:4700::1111", family: 6 };
  const other = { address: "2606:4700:4700::1001", family: 6 };
  mocks.lookup.mockResolvedValue([ipv6, other, { address: "2001:4860:4860::8888", family: 6 }, publicIp]);
  expect((await post()).status).toBe(200);
  const options = mocks.get.mock.calls[0][1];
  expect(options.autoSelectFamily).toBe(true);
  const callback = vi.fn();
  options.lookup(host, { all: true }, callback);
  expect(callback).toHaveBeenCalledWith(null, [ipv6, other, publicIp]);
  expect(mocks.lookup).toHaveBeenCalledOnce();
  expect(mocks.resolve4).not.toHaveBeenCalled();
});

it.each([
  ["https://images.example.test/a.png", [local]],
  ["https://images.example.test/a.png", [cosInternal]],
  ["https://images.local./a.png", [local]],
  ["https://assets.svc.cluster.local/a.png", [local]],
  ["https://images.internal/a.png", [local]],
  ["https://storage/a.png", [local]],
  ["https://169.254.0.47/a.png", [cosInternal]],
  ["https://[fc00::1]/a.png", [{ address: "fc00::1", family: 6 }]],
  ["https://" + host + ".example.test/a.png", [local]],
  [url, [publicIp, local]],
  [url, [publicIp, cosInternal]],
  [url, [{ address: "169.254.1.1", family: 4 }]],
  [url, [{ address: "127.0.0.1", family: 4 }]],
  [url, [{ address: "169.254.169.254", family: 4 }]],
  ["https://author@" + host + "/img.png", [publicIp]],
  ["https://" + host + ":8443/img.png", [publicIp]],
])("does not retry or connect for disallowed sources %s %j", async (source, records) => {
  mocks.lookup.mockResolvedValue(records);
  expect(await (await post(source)).json()).toMatchObject({ code: "UNSAFE_IMAGE_URL" });
  expect(mocks.resolve4).not.toHaveBeenCalled();
  expect(mocks.resolve6).not.toHaveBeenCalled();
  expect(mocks.get).not.toHaveBeenCalled();
});

it("never connects to the COS internal endpoint even if the public resolver returns it too", async () => {
  mocks.lookup.mockResolvedValue([cosInternal]);
  mocks.resolve4.mockResolvedValue([cosInternal.address]);
  expect(await (await post()).json()).toMatchObject({ code: "UNSAFE_IMAGE_URL" });
  await expect(downloadProviderImage(url)).rejects.toThrow("UNSAFE_IMAGE_URL");
  expect(mocks.resolve4).toHaveBeenCalledOnce();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.createImage).not.toHaveBeenCalled();
});

it("rejects mixed addresses even on the second lookup and keeps provider downloads isolated", async () => {
  mocks.lookup.mockResolvedValue([local]);
  mocks.resolve4.mockResolvedValue([publicIp.address, local.address]);
  expect(await (await post()).json()).toMatchObject({ code: "UNSAFE_IMAGE_URL" });
  await expect(downloadProviderImage(url)).rejects.toThrow("UNSAFE_IMAGE_URL");
  expect(mocks.resolve4).toHaveBeenCalledOnce();
  expect(mocks.get).not.toHaveBeenCalled();
});

it("does not use a private IPv6 fallback or save the image", async () => {
  mocks.lookup.mockResolvedValue([local]);
  mocks.resolve4.mockResolvedValue([]);
  mocks.resolve6.mockResolvedValue(["fc00::1"]);
  const result = await post("https://cdn.example.org/photo.png");
  expect(await result.json()).toMatchObject({ code: "UNSAFE_IMAGE_URL" });
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.createImage).not.toHaveBeenCalled();
});

it.each([
  [302, { location: "https://images.example.test/b.png" }, "IMAGE_REDIRECT"],
  [403, {}, "IMAGE_ACCESS_DENIED"],
  [404, {}, "IMAGE_NOT_FOUND"],
  [429, {}, "IMAGE_SOURCE_BUSY"],
  [200, { "content-length": "129" }, "INVALID_IMAGE_SIZE"],
])("reports the source error for HTTP %s without following redirects or saving the body", async (status, headers, code) => {
  mocks.get.mockImplementation(response(status, headers));
  expect(await (await post()).json()).toMatchObject({ code });
  expect(mocks.get).toHaveBeenCalledOnce();
  expect(mocks.createImage).not.toHaveBeenCalled();
});

it("distinguishes a DNS failure from a bad image and never echoes the URL", async () => {
  mocks.lookup.mockRejectedValue(Object.assign(new Error(url), { code: "EAI_AGAIN" }));
  const result = await post("https://images.example.test/photo.png");
  const data = await result.json();
  expect(data).toMatchObject({ code: "IMAGE_DNS_FAILED", retryable: true });
  expect(JSON.stringify(data)).not.toContain(host);
  expect(mocks.resolve4).not.toHaveBeenCalled();
  expect(mocks.get).not.toHaveBeenCalled();
});

it("recovers a transient COS lookup failure but stops if public resolution also fails", async () => {
  mocks.lookup.mockRejectedValue(Object.assign(new Error(), { code: "EAI_AGAIN" }));
  expect((await post()).status).toBe(200);
  mocks.resolve4.mockRejectedValueOnce(new Error("timeout"));
  expect(await (await post()).json()).toMatchObject({ code: "IMAGE_DNS_FAILED" });
  expect(mocks.get).toHaveBeenCalledOnce();
});

it.each([["ABORT_ERR", "IMAGE_DOWNLOAD_TIMEOUT"], ["ECONNRESET", "IMAGE_CONNECTION_FAILED"]])(
  "reports connection errors separately from a refusal by the source (%s)", async (code, expected) => {
    mocks.get.mockImplementation(() => {
      const request = new EventEmitter();
      queueMicrotask(() => request.emit("error", Object.assign(new Error(), { code })));
      return request;
    });
    expect(await (await post()).json()).toMatchObject({ code: expected, retryable: true });
    expect(mocks.createImage).not.toHaveBeenCalled();
  },
);
