import { randomInt } from "node:crypto";
import { AppError } from "../../http.js";
import { readInviteSettings } from "./invite-settings.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateInviteCode() {
  return Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

// All code issuers take the same transaction lock before checking the unique index.
export async function allocateInviteCode(tx, generate = generateInviteCode) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('invite-code-allocation', 0))::text`;
  for (let attempt = 0; attempt < 32; attempt++) {
    const code = generate();
    if (!await tx.user.findUnique({ where: { inviteCode: code }, select: { id: true } }) &&
        !await tx.inviteCodeAlias.findUnique({ where: { code }, select: { userId: true } })) return code;
  }
  throw new AppError("INVITE_CODE_UNAVAILABLE", 503, true);
}

export async function findInviter(tx, refCode) {
  const code = String(refCode || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,32}$/.test(code)) return null;
  const select = { id: true, status: true, email: true, multiInviteCodeEnabled: true };
  const direct = await tx.user.findUnique({ where: { inviteCode: code }, select });
  if (direct) return direct;
  const alias = await tx.inviteCodeAlias.findUnique({ where: { code } });
  if (!alias || alias.isActive === false) return null;
  const owner = await tx.user.findUnique({ where: { id: alias.userId }, select });
  return alias.managed && !owner?.multiInviteCodeEnabled ? null : owner;
}

// Resolve the original owner again at signup. A disabled or reassigned code
// cannot silently turn a pending registration into another user's referral.
export async function resolveInvite(tx, refCode, email, snapshot) {
  const inviteCodeUsed = (snapshot?.inviteCodeUsed || refCode || "").trim().toUpperCase();
  if (!inviteCodeUsed) return {};
  const user = await findInviter(tx, inviteCodeUsed);
  if (user?.status !== "active" || (snapshot?.inviterId && snapshot.inviterId !== user.id)) return {};
  if (email && user.email?.trim().toLowerCase() === email.trim().toLowerCase()) return {};
  if (!(await readInviteSettings(tx)).enabled) return {};
  return { inviterId: user.id, inviteCodeUsed };
}

export async function registrationInvite(tx, refCode, email, snapshot, source = "email") {
  const invite = await resolveInvite(tx, refCode, email, snapshot);
  const inviteSource = source === "google" ? "google" : snapshot?.inviterId ? "email_code" : "email_signup";
  return invite.inviterId ? { ...invite, inviteSource, invitedAt: new Date() } : {};
}

export function changeInviteCode(db, userId, input) {
  return db.$transaction(tx => mutateInviteCode(tx, userId, input));
}

export async function mutateInviteCode(tx, userId, { action, code, active }) {
  code = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(code)) throw new AppError("INVALID_INVITE_CODE");
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (user?.status !== "active" || !(await readInviteSettings(tx)).enabled) throw new AppError("INVITE_DISABLED", 403);
  if (action !== "primary" && !user.multiInviteCodeEnabled) throw new AppError("MULTI_INVITE_DENIED", 403);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('invite-code-allocation', 0))::text`;
  const alias = await tx.inviteCodeAlias.findUnique({ where: { code } });
  if (action === "toggle") {
    if (!alias?.managed || alias.userId !== userId || code === user.inviteCode) throw new AppError("INVALID_INVITE_CODE");
    await tx.inviteCodeAlias.update({ where: { code }, data: { isActive: active } });
    return { code };
  }
  if (code === user.inviteCode && action === "primary") return { code };
  if (await tx.user.findUnique({ where: { inviteCode: code }, select: { id: true } }) ||
      (alias && (action !== "primary" || alias.userId !== userId))) throw new AppError("INVITE_CODE_TAKEN", 409);
  if (action === "add") {
    await tx.inviteCodeAlias.create({ data: { code, userId, managed: true } });
  } else {
    if (alias) await tx.inviteCodeAlias.delete({ where: { code } });
    // Keep ownership of retired codes so links cannot be taken over by others.
    if (user.inviteCode) await tx.inviteCodeAlias.create({ data: {
      code: user.inviteCode, userId, managed: true, isActive: user.multiInviteCodeEnabled,
    } });
    await tx.user.update({ where: { id: userId }, data: { inviteCode: code, customInviteCode: true } });
  }
  return { code };
}
