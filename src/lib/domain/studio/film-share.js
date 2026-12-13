import { createHash, randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret } from "../../crypto.js";

const digest = token => createHash("sha256").update(token).digest("hex");

// The digest alone authorizes playback, including links issued before the viewer
// existed. Only the owner endpoint needs the encrypted copy to resend a link.
export function issueFilmShare() {
  const token = randomBytes(32).toString("hex");
  return { shareHash: digest(token), shareCipher: encryptSecret(token), shareUntil: Date.now() + 7 * 86400000 };
}

export function validFilmShare(record, token) {
  return record?.shareUntil > Date.now() && /^[a-f0-9]{64}$/.test(token) && record.shareHash === digest(token);
}

export function ownerFilmShare(record, target) {
  if (!record?.shareHash || !(record.shareUntil > Date.now())) return { link: null, expiresAt: null };
  let token;
  try { token = decryptSecret(record.shareCipher); } catch { /* A previous vault key may have been retired. */ }
  // Never rotate an outstanding, hash-only link without an explicit revoke.
  const link = validFilmShare(record, token) ? `/share#${target}.${token}` : null;
  return { link, expiresAt: record.shareUntil };
}
