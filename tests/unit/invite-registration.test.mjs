import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueChallenge, changeIdentity } from "../../src/lib/domain/identity/verification.js";
import { registrationInvite, changeInviteCode, findInviter } from "../../src/lib/domain/identity/invite-codes.js";
import { saveGoogleInvite, takeGoogleInvite } from "../../src/lib/domain/identity/google-invite.js";
import { defaultInviteSettings } from "../../src/lib/domain/identity/invite-settings.js";

vi.mock("../../src/lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../../src/lib/site-config.js", () => ({ getSiteConfig: async () => "25" }));
vi.mock("bcryptjs", () => ({ default: { hash: async () => "mock" } }));

const email = "new@example.test";
const join = (db, code, refCode) => changeIdentity({ email, password: "test-password", code, refCode }, "REGISTER", db);
function fixture() {
  const owner = { id: "A", email: "owner@example.test", inviteCode: "MAIN", status: "active", multiInviteCodeEnabled: true };
  const other = { id: "B", inviteCode: "OTHER", status: "active" };
  const alias = { code: "FROM01", userId: "A", isActive: true, managed: true };
  const users = [owner, other], aliases = [alias];
  const db = {
    owner, alias, enabled: true,
    $transaction: fn => fn(db), $queryRaw: vi.fn(),
    systemConfig: { findUnique: () => ({ value: JSON.stringify({ ...defaultInviteSettings, enabled: db.enabled }) }) },
    user: {
      findUnique: ({ where }) => users.find(row => Object.entries(where).every(([k,v]) => row[k] === v)),
      create: ({ data }) => (db.created = { id: "new", ...data }),
      update: ({ data }) => Object.assign(owner, data),
    },
    inviteCodeAlias: {
      findUnique: ({ where }) => aliases.find(row => row.code === where.code),
      create: ({ data }) => aliases.push({isActive:true, ...data}),
      update: ({ where, data }) => Object.assign(aliases.find(row => row.code === where.code), data),
    },
    verificationCode: {
      findUnique: () => db.record,
      create: ({ data }) => (db.record = { ...data, createdAt: new Date(), attempts: 0 }),
      update: ({ data }) => { if (data.attempts) db.record.attempts++; else Object.assign(db.record, data); },
      deleteMany: () => { db.record = null; },
    },
    pendingGoogleInvite: {
      create: ({ data }) => (db.pending = data),
      findUnique: ({ where }) => db.pending?.stateHash === where.stateHash ? db.pending : null,
      deleteMany: () => { db.pending = null; return {count:1}; },
    },
    creditTransaction: { create: vi.fn() },
  };
  return db;
}
beforeEach(() => { vi.stubEnv("VERIFICATION_KEY_VERSION", "1"); vi.stubEnv("VERIFICATION_KEY_1", "x".repeat(32)); });
afterEach(() => vi.unstubAllEnvs());

it("reserves code and owner with the challenge and rejects a changed client attribution", async () => {
  const db = fixture();
  const { code } = await issueChallenge(email, "REGISTER", db, { refCode: "from01" });
  expect(db.record).toMatchObject({ inviterId: "A", inviteCodeUsed: "FROM01" });
  await expect(join(db, "000000")).rejects.toThrow("CODE_INVALID");
  await join(db, code, "OTHER");
  expect(db.created).toMatchObject({ inviterId: "A", inviteCodeUsed: "FROM01", inviteSource:"email_code", credits:25 });
  expect(db.creditTransaction.create).toHaveBeenCalledTimes(1);
  await expect(join(db, code)).rejects.toThrow("CODE_INVALID");
});
it("retains a live attribution on a resend with empty storage, replaces it on an explicit new link", async () => {
  for (const refCode of [undefined, "OTHER"]) {
    const db = fixture();
    await issueChallenge(email, "REGISTER", db, { refCode: "MAIN" });
    db.record.createdAt = new Date(Date.now() - 61000);
    const { code } = await issueChallenge(email, "REGISTER", db, { refCode });
    await join(db, code);
    expect(db.created.inviterId).toBe(refCode ? "B" : "A");
  }
});
it("falls back for legacy registrations and ignores referral fields on password reset", async () => {
  const db = fixture();
  const { code } = await issueChallenge(email, "REGISTER", db);
  await join(db, code, "MAIN");
  expect(db.created).toMatchObject({inviterId:"A",inviteSource:"email_signup"});
  const reset = fixture();
  await issueChallenge(email, "RESET_PASSWORD", reset, { refCode: "MAIN" });
  expect(reset.record.inviterId).toBeUndefined();
});
it("never silently switches an invalidated reservation or self-binds", async () => {
  for (const change of [db => db.alias.isActive = false, db => db.owner.status = "banned", db => db.enabled = false,
    db => db.owner.multiInviteCodeEnabled = false, db => { db.alias.userId = "B"; }]) {
    const db = fixture();
    const { code } = await issueChallenge(email, "REGISTER", db, {refCode:"FROM01"});
    change(db);
    await join(db, code, "OTHER");
    expect(db.created.inviterId).toBeUndefined();
  }
  expect(await registrationInvite(fixture(),"MAIN","OWNER@example.test")).toEqual({});
});
it("links only the matching Google state, once and within its lifetime", async () => {
  const db = fixture();
  const response = () => Response.json({ url: "https://accounts.google.com/o/oauth2/auth?state=sample" });
  await saveGoogleInvite(db, response(), "MAIN");
  expect(db.pending.stateHash).not.toBe("sample");
  expect(await takeGoogleInvite(db, "other", email)).toEqual({});
  expect(await takeGoogleInvite(db, "sample", email)).toMatchObject({ inviterId: "A", inviteCodeUsed: "MAIN", inviteSource:"google" });
  expect(await takeGoogleInvite(db, "sample", email)).toEqual({});
  await saveGoogleInvite(db, response(), "MAIN");
  db.pending.expiresAt = new Date(0);
  expect(await takeGoogleInvite(db, "sample", email)).toEqual({});
});
it("checks cross-table uniqueness, ownership and multi-code permissions and preserves legacy links", async () => {
  const db = fixture();
  await expect(changeInviteCode(db,"A",{action:"primary",code:"other"})).rejects.toThrow("INVITE_CODE_TAKEN");
  await expect(changeInviteCode(db,"B",{action:"primary",code:"from01"})).rejects.toThrow("INVITE_CODE_TAKEN");
  await expect(changeInviteCode(db,"B",{action:"toggle",code:"FROM01",active:false})).rejects.toThrow("MULTI_INVITE_DENIED");
  await changeInviteCode(db,"A",{action:"primary",code:"MyChannel"});
  expect(db.owner).toMatchObject({customInviteCode:true, inviteCode:"MYCHANNEL"});
  expect((await findInviter(db,"MAIN")).id).toBe("A");
  await changeInviteCode(db,"A",{action:"add",code:"blog"});
  expect((await findInviter(db,"BLOG")).id).toBe("A");
  await changeInviteCode(db,"A",{action:"toggle",code:"blog",active:false});
  expect(await findInviter(db,"blog")).toBeNull();
  db.alias.managed = false;
  db.owner.multiInviteCodeEnabled = false;
  expect((await findInviter(db,"FROM01")).id).toBe("A");
});
