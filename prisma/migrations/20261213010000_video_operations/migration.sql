-- One attempt, not one movie. Private prompts, assets and raw provider replies stay out of this table.
CREATE TABLE "VideoOperation" (
  "id" TEXT PRIMARY KEY,
  "runId" TEXT NOT NULL REFERENCES "AnimationRun"("id") ON DELETE CASCADE,
  "step" INTEGER,
  "stage" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "provider" TEXT,
  "model" TEXT,
  "voice" TEXT,
  "shot" INTEGER,
  "requestId" TEXT,
  "units" INTEGER,
  "credits" INTEGER,
  "costUsd" DOUBLE PRECISION,
  "errorCode" TEXT,
  "saved" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3)
);
CREATE INDEX "VideoOperation_runId_createdAt_idx" ON "VideoOperation"("runId", "createdAt");
CREATE INDEX "VideoOperation_stage_createdAt_idx" ON "VideoOperation"("stage", "createdAt");
CREATE INDEX "VideoOperation_requestId_idx" ON "VideoOperation"("requestId");
CREATE INDEX "AnimationRun_createdAt_id_idx" ON "AnimationRun"("createdAt", "id");
CREATE INDEX "TryOn_video_created_idx" ON "TryOn"("createTime", "id") WHERE snapshot->>'tool' IN ('video','motion-render','motion-plan');
CREATE INDEX "TryOn_animation_run_idx" ON "TryOn"((snapshot->>'animationRunId')) WHERE snapshot ? 'animationRunId';
