-- Admission is independent of user billing. Store no speech, credentials or account identifiers.
CREATE TABLE "SpeechCapacity" (
  "provider" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "characters" INTEGER NOT NULL DEFAULT 0,
  "requests" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("provider", "day")
);
CREATE TABLE "SpeechLease" (
  "id" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "SpeechLease_provider_expiresAt_idx" ON "SpeechLease"("provider", "expiresAt");
