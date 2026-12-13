ALTER TABLE "VideoOperation"
  ADD COLUMN "progress" INTEGER,
  ADD COLUMN "resultBytes" INTEGER,
  ADD COLUMN "leaseUntil" TIMESTAMP(3),
  ADD COLUMN "attempt" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "expiresAt" TIMESTAMP(3);
CREATE INDEX "VideoOperation_stage_status_createdAt_idx" ON "VideoOperation"("stage","status","createdAt");
CREATE UNIQUE INDEX "VideoOperation_active_export" ON "VideoOperation"("runId") WHERE stage='export' AND status IN ('queued','running') AND progress IS NOT NULL;
