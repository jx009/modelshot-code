-- Preserve the original audition accounting key across derived project versions.
-- This is audit metadata, not a foreign key that could cascade user deletions.
ALTER TABLE "SpeechAudition" ADD COLUMN "timing" JSONB;
ALTER TABLE "VideoOperation" ADD COLUMN "auditionId" TEXT;
CREATE INDEX "VideoOperation_auditionId_idx" ON "VideoOperation"("auditionId");
