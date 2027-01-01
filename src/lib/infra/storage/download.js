import https from "node:https";
import { lookup, Resolver } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { AppError } from "../../http.js";
import { IMAGE_LIMITS } from "../../domain/assets/service.js";
import { imageTransfers } from "../concurrency.js";

export function isPublicAddress(address) {
  try { return ipaddr.process(address).range() === "unicast"; } catch { return false; }
}

export async function downloadProviderImage(value, resolver = lookup) {
  return imageTransfers.run(() => downloadMedia(value, resolver, IMAGE_LIMITS.bytes, 60_000));
}

export async function downloadProviderVideo(value, resolver = lookup) {
  return downloadMedia(value, resolver, 100 * 1024 * 1024, 90_000);
}

// 公网回查只发送域名，不发送对象路径或签名。排除 IP、单标签主机和本地/保留后缀。
const localSuffix = /\.(?:localhost|local|localdomain|internal|lan|home|corp|private|arpa|test|invalid|example|onion|alt)$/;
function canQueryPublicDns(name) {
  return name.length <= 253 && name.includes(".") && !ipaddr.isValid(name) && !localSuffix.test(name)
    && name.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

// 同地域的 COS（含自定义域名）可解析到 169.254.0.x。这里只决定是否重新解析，
// 绝不连接内网地址。新记录仍由 downloadMedia 整批校验并固定到 HTTPS 请求。
const cloudLinkLocal = ipaddr.parseCIDR("169.254.0.0/24");
function cloudAddress({ address }) {
  try {
    const ip = ipaddr.process(address);
    return ["private", "carrierGradeNat", "uniqueLocal"].includes(ip.range())
      || (ip.kind() === "ipv4" && ip.match(cloudLinkLocal));
  } catch { return false; }
}
async function articleAddresses(hostname, options) {
  try {
    const name = hostname.replace(/\.$/, "");
    const fallback = canQueryPublicDns(name);
    const records = await lookup(hostname, options).catch(error => {
      if (fallback && error.code === "EAI_AGAIN") return [];
      throw error;
    });
    if (!fallback || !records.every(cloudAddress)) return records;
    const dns = new Resolver({ timeout: 2500, tries: 1 });
    dns.setServers(["119.29.29.29"]);
    const ipv4 = await dns.resolve4(name).catch(error => {
      if (error.code === "ENODATA") return [];
      throw error;
    });
    if (ipv4.length) return ipv4.map(address => ({ address, family: 4 }));
    return (await dns.resolve6(name)).map(address => ({ address, family: 6 }));
  } catch { throw new AppError("IMAGE_DNS_FAILED", 502, true); }
}

export async function downloadArticleImage(value) {
  return imageTransfers.run(() => downloadMedia(value, articleAddresses, IMAGE_LIMITS.bytes, 60_000, { article: true }));
}

function articleResponseError(status) {
  if (status >= 300 && status < 400) return new AppError("IMAGE_REDIRECT");
  if (status === 401 || status === 403) return new AppError("IMAGE_ACCESS_DENIED");
  if (status === 404 || status === 410) return new AppError("IMAGE_NOT_FOUND");
  if (status === 429 || status >= 500) return new AppError("IMAGE_SOURCE_BUSY", 502, true);
  return new AppError("IMAGE_DOWNLOAD_REJECTED");
}

async function downloadMedia(value, resolver, limit, timeout, { article = false } = {}) {
  let url;
  try { url = new URL(value); } catch { throw new AppError("UNSAFE_IMAGE_URL"); }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new AppError("UNSAFE_IMAGE_URL");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = await resolver(hostname, { all: true });
  if (!addresses.length || addresses.some(record => !isPublicAddress(record.address))) throw new AppError("UNSAFE_IMAGE_URL");
  const target = addresses[0];
  // 固定本次已校验的地址，IPv4 和 IPv6 各最多两个候选。TLS 始终校验原域名。
  const targets = article ? [
    ...addresses.filter(record => record.family === target.family).slice(0, 2),
    ...addresses.filter(record => record.family !== target.family).slice(0, 2),
  ] : [target];
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      agent: false,
      signal: AbortSignal.timeout(timeout),
      ...(article ? { autoSelectFamily: true } : {}),
      lookup: (_host, options, callback) => options.all ? callback(null, targets) : callback(null, target.address, target.family),
    }, response => {
      if (response.statusCode !== 200 || Number(response.headers["content-length"]) > limit) {
        response.destroy();
        if (!article) reject(new AppError("IMAGE_DOWNLOAD_REJECTED"));
        else if (response.statusCode !== 200) reject(articleResponseError(response.statusCode));
        else reject(new AppError("INVALID_IMAGE_SIZE", 413));
        return;
      }
      let size = 0;
      const chunks = [];
      response.on("data", chunk => {
        size += chunk.length;
        if (size > limit) response.destroy(new AppError("INVALID_IMAGE_SIZE", 413));
        else chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    request.on("error", reject);
  });
}
