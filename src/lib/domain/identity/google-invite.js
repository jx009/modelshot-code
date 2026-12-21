import { createHash } from "node:crypto";
import { resolveInvite, registrationInvite } from "./invite-codes.js";

const hashState = state => createHash("sha256").update(state).digest("hex");

// Do not put referrals in Google URLs or alter NextAuth's state / PKCE checks.
export async function saveGoogleInvite(db, response, refCode) {
  if (!refCode || typeof refCode !== "string") return;
  const redirect = response.headers.get("location") || (await response.clone().json().catch(() => null))?.url;
  if (!redirect) return;
  const url = new URL(redirect);
  if (url.origin !== "https://accounts.google.com") return;
  const state = url.searchParams.get("state");
  if (!state) return;
  const invite = await resolveInvite(db, refCode);
  if (invite.inviterId) await db.pendingGoogleInvite.create({ data: {
    stateHash: hashState(state), ...invite, expiresAt: new Date(Date.now() + 15 * 60_000),
  } });
}

// Called exclusively from the adapter's createUser after Google sign-in succeeds.
export async function takeGoogleInvite(tx, state, email) {
  if (!state) return {};
  const where = { stateHash: hashState(state) };
  const row = await tx.pendingGoogleInvite.findUnique({ where });
  if (!row || row.expiresAt <= new Date()) return {};
  if (!(await tx.pendingGoogleInvite.deleteMany({ where })).count) return {};
  return registrationInvite(tx, null, email, row, "google");
}
