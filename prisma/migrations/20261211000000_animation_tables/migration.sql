-- 动画工程（HTML 视频 / SVG 动画）：会话、版本、文件快照与按 token 的扣费记录。
CREATE TABLE "AnimationSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "promptRatio" TEXT NOT NULL DEFAULT '16:9',
    "promptDuration" INTEGER NOT NULL DEFAULT 60,
    "currentVersion" INTEGER NOT NULL DEFAULT 0,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AnimationSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnimationRun" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "eventSequence" INTEGER NOT NULL DEFAULT 0,
    "tokenUsage" JSONB,
    "transcript" JSONB NOT NULL DEFAULT '[]',
    "lockedUntil" TIMESTAMP(3),
    "errorCode" TEXT,
    "pausedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AnimationRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnimationFile" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'text/html',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnimationFile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnimationCharge" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "cachedInputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL,
    "creditsCharged" INTEGER NOT NULL,
    "channelName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnimationCharge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AnimationSession_userId_createdAt_idx" ON "AnimationSession"("userId", "createdAt");
CREATE UNIQUE INDEX "AnimationRun_sessionId_version_key" ON "AnimationRun"("sessionId", "version");
CREATE INDEX "AnimationRun_userId_createdAt_idx" ON "AnimationRun"("userId", "createdAt");
CREATE INDEX "AnimationRun_status_updatedAt_idx" ON "AnimationRun"("status", "updatedAt");
CREATE INDEX "AnimationFile_runId_path_idx" ON "AnimationFile"("runId", "path");
CREATE INDEX "AnimationFile_runId_createdAt_idx" ON "AnimationFile"("runId", "createdAt");
CREATE UNIQUE INDEX "AnimationCharge_idempotencyKey_key" ON "AnimationCharge"("idempotencyKey");
CREATE INDEX "AnimationCharge_userId_createdAt_idx" ON "AnimationCharge"("userId", "createdAt");
CREATE INDEX "AnimationCharge_runId_createdAt_idx" ON "AnimationCharge"("runId", "createdAt");

ALTER TABLE "AnimationRun" ADD CONSTRAINT "AnimationRun_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AnimationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnimationFile" ADD CONSTRAINT "AnimationFile_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AnimationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnimationCharge" ADD CONSTRAINT "AnimationCharge_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AnimationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
