import { createHash } from "node:crypto";

export const LIMITS = Object.freeze({ activePerUser: 500, queue: 10000, leaseMs: 90_000, reconcileMs: 15 * 60_000 });
export const TERMINAL = ["succeeded", "failed", "cancelled"];
export const ACTIVE = ["queued", "running", "provider_pending", "reconciling", "cancel_requested"];

export function digestJson(value) {
  const canonical = item => Array.isArray(item) ? item.map(canonical) : item && typeof item === "object" ? Object.fromEntries(Object.keys(item).sort().map(key => [key, canonical(item[key])])) : item;
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}
