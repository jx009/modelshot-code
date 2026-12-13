-- Dispatch is a local boundary, not evidence of supplier acceptance. Leave
-- historical timestamps NULL rather than estimating them from settlement.
ALTER TABLE "VideoOperation"
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "respondedAt" TIMESTAMP(3),
  ADD COLUMN "shots" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
