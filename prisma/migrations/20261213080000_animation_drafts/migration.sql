-- A draft must not touch AnimationRun.updatedAt (the agent's revision/lease cursor).
CREATE TABLE "AnimationDraft" (
  "runId" TEXT PRIMARY KEY REFERENCES "AnimationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "cursor" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "assetIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AnimationDraft_updatedAt_idx" ON "AnimationDraft"("updatedAt");
CREATE INDEX "AnimationDraft_assetIds_idx" ON "AnimationDraft" USING GIN ("assetIds");
