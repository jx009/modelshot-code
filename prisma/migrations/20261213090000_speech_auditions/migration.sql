-- Cross-instance idempotency and held receipts. No prompt, transcript or secrets.
CREATE TABLE "SpeechAudition" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "digest" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "voice" TEXT NOT NULL,
  "requestId" TEXT,
  "costUsd" DOUBLE PRECISION,
  "credits" INTEGER,
  "status" TEXT NOT NULL,
  "receipt" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SpeechAudition_userId_createdAt_idx" ON "SpeechAudition"("userId","createdAt");
CREATE INDEX "SpeechAudition_status_updatedAt_idx" ON "SpeechAudition"("status","updatedAt");
ALTER TABLE "VideoOperation" ADD COLUMN "audioMs" INTEGER, ADD COLUMN "billingUnit" TEXT, ADD COLUMN "billingRate" INTEGER;
