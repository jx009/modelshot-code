BEGIN;

ALTER TABLE "User"
  ADD COLUMN "customInviteCode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "multiInviteCodeEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "inviteCodeUsed" TEXT,
  ADD COLUMN "inviteSource" TEXT;
CREATE INDEX "User_inviterId_invitedAt_idx" ON "User"("inviterId", "invitedAt");
CREATE INDEX "User_inviterId_inviteCodeUsed_idx" ON "User"("inviterId", "inviteCodeUsed");

ALTER TABLE "InviteCodeAlias"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "managed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "VerificationCode" ADD COLUMN "inviterId" TEXT, ADD COLUMN "inviteCodeUsed" TEXT;

CREATE TABLE "PendingGoogleInvite" (
  "stateHash" TEXT PRIMARY KEY, "inviterId" TEXT NOT NULL,
  "inviteCodeUsed" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "PendingGoogleInvite_expiresAt_idx" ON "PendingGoogleInvite"("expiresAt");

ALTER TABLE "CreditLot" ADD COLUMN "expiresAt" TIMESTAMP(3);
CREATE INDEX "CreditLot_expiresAt_idx" ON "CreditLot"("expiresAt");
CREATE INDEX "CreditLot_invite_cleanup_idx" ON "CreditLot"("expiresAt")
  WHERE ("expiresAt" IS NOT NULL OR "frozen") AND "remaining" > "reserved";
CREATE TABLE "InviteCreditReward" (
  "id" TEXT PRIMARY KEY, "orderId" TEXT NOT NULL, "lotId" TEXT NOT NULL,
  "inviterId" TEXT NOT NULL, "inviteeId" TEXT NOT NULL,
  "baseCredits" INTEGER NOT NULL, "rateBps" INTEGER NOT NULL,
  "granted" INTEGER NOT NULL, "refundTarget" INTEGER NOT NULL DEFAULT 0,
  "reversed" INTEGER NOT NULL DEFAULT 0, "expired" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InviteCreditReward_amounts" CHECK (
    "baseCredits" > 0 AND "rateBps" BETWEEN 0 AND 10000 AND "granted" > 0
    AND "reversed" BETWEEN 0 AND "refundTarget" AND "refundTarget" <= "granted"
    AND "expired" >= 0 AND "reversed" + "expired" <= "granted"
  )
);
CREATE UNIQUE INDEX "InviteCreditReward_orderId_key" ON "InviteCreditReward"("orderId");
CREATE UNIQUE INDEX "InviteCreditReward_lotId_key" ON "InviteCreditReward"("lotId");
CREATE INDEX "InviteCreditReward_inviterId_createdAt_idx" ON "InviteCreditReward"("inviterId", "createdAt");
CREATE INDEX "InviteCreditReward_inviteeId_idx" ON "InviteCreditReward"("inviteeId");

ALTER TABLE "AgentCommissionSettlementLog" ADD COLUMN "requestedMinor" INTEGER;
ALTER TABLE "InviteCommission" ADD COLUMN "settledMinor" INTEGER NOT NULL DEFAULT 0;
-- Only refunds made before settlement reduced the original payout.
UPDATE "InviteCommission" c SET "settledMinor" = LEAST(c."amountMinor",
  c."amountMinor" - c."reversedMinor" - COALESCE(a.delta, 0))
FROM (
  SELECT c0.id, SUM(adj."amountMinor") AS delta
  FROM "InviteCommission" c0 LEFT JOIN "CommissionAdjustment" adj ON adj."commissionId" = c0.id
  WHERE c0.status = 'settled' GROUP BY c0.id
) a WHERE c.id = a.id;
ALTER TABLE "InviteCommission" ADD CONSTRAINT "Commission_settled_range" CHECK ("settledMinor" BETWEEN 0 AND "amountMinor");
COMMIT;
