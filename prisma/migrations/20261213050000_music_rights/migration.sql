ALTER TABLE "MusicTrack"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'music',
  ADD COLUMN "rights" JSONB,
  ADD COLUMN "analysis" JSONB,
  ADD COLUMN "sourceHash" TEXT;
CREATE INDEX "MusicTrack_sourceHash_idx" ON "MusicTrack"("sourceHash");
