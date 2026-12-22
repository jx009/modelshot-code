import { IMAGE_REQUEST_TIMEOUT_MS, imageFetch } from "../image-request.js";

function normalizeBaseURL(value) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    // Admins often paste the complete generations URL from a gateway's docs.
    // The SDK appends /images/edits itself, so keep only the API prefix.
    url.pathname = url.pathname.replace(/\/images\/(?:generations|edits)\/?$/, "");
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.replace(/\/$/, "");
  }
}

function providerError(response, payload) {
  const detail = payload?.error?.message || payload?.error || payload?.message || response.statusText || "Provider rejected request";
  const error = new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  error.status = response.status;
  error.code = payload?.error?.code;
  error.error = payload?.error;
  return error;
}

export async function editThroughCompatibleGateway({ baseURL, apiKey, images, mask, model, prompt, size, quality, signal, onResponse, fetcher = imageFetch }) {
  const form = new FormData();
  form.append("model", model);
  form.append("prompt", prompt);
  if (size) form.append("size", size);
  if (quality) form.append("quality", quality);
  for (const image of images) form.append("image", image, image.name);
  if (mask) form.append("mask", mask, mask.name);
  const response = await fetcher(`${normalizeBaseURL(baseURL)}/images/edits`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    body: form,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(IMAGE_REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(IMAGE_REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { message: text }; }
  const candidate = response.headers.get("x-request-id") || response.headers.get("request-id") || payload?.request_id;
  const requestId = typeof candidate === "string" && /^[a-zA-Z0-9_.:-]{1,256}$/.test(candidate) ? candidate : null;
  await onResponse?.({ status: response.status, requestId, hasImage: Boolean(payload?.data?.[0]?.b64_json || payload?.data?.[0]?.url),
    responseType: payload?.data?.[0]?.b64_json ? "base64" : payload?.data?.[0]?.url ? "url" : "no-image" });
  if (!response.ok) throw providerError(response, payload);
  return payload;
}
