const storageKey = "letaidraw.invitation";
let fallback = "";

function normalize(raw) {
  const code = (raw || "").trim().toUpperCase();
  return /^[A-Z0-9]{4,32}$/.test(code) ? code : "";
}

export function captureInvite() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("ref") && !url.searchParams.has("aff")) return;
  const code = normalize(url.searchParams.get("ref")) || normalize(url.searchParams.get("aff"));
  if (code) {
    try { window.localStorage.setItem(storageKey, code); fallback = ""; }
    catch { fallback = code; }
  }
  url.searchParams.delete("ref");
  url.searchParams.delete("aff");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

export function storedInvite() {
  if (fallback) return fallback;
  try { return normalize(window.localStorage.getItem(storageKey)); }
  catch { return ""; }
}

export function clearInvite() {
  fallback = "";
  try { window.localStorage.removeItem(storageKey); } catch { /* private browsing */ }
}
