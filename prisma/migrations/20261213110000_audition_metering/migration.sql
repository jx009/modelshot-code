-- Never infer historical usage or resubmit a request to backfill a receipt.
ALTER TABLE "SpeechAudition"
  ADD COLUMN "audioMs" INTEGER,
  ADD COLUMN "characters" INTEGER,
  ADD COLUMN "billingUnit" TEXT,
  ADD COLUMN "billingRate" INTEGER,
  ADD COLUMN "model" TEXT,
  ADD COLUMN "errorCode" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3);
CREATE INDEX "SpeechAudition_userId_status_createdAt_idx" ON "SpeechAudition"("userId", "status", "createdAt");
