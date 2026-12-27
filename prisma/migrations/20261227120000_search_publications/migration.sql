CREATE TABLE "SeoGuide" (
  "id" TEXT NOT NULL PRIMARY KEY, "locale" TEXT NOT NULL, "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL, "summary" TEXT NOT NULL, "body" TEXT NOT NULL, "tool" TEXT NOT NULL,
  "cover" TEXT, "publishAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "SeoGuide_locale_slug_key" ON "SeoGuide"("locale", "slug");
CREATE INDEX "SeoGuide_locale_publishAt_idx" ON "SeoGuide"("locale", "publishAt");

CREATE TABLE "PublishedFilm" (
  "id" TEXT NOT NULL PRIMARY KEY, "ownerId" TEXT NOT NULL, "runId" TEXT NOT NULL,
  "exportId" TEXT NOT NULL, "locale" TEXT NOT NULL, "title" TEXT NOT NULL, "summary" TEXT NOT NULL,
  "transcript" TEXT, "tool" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "consentAt" TIMESTAMP(3) NOT NULL, "poster" BYTEA, "publishedAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PublishedFilm_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PublishedFilm_exportId_fkey" FOREIGN KEY ("exportId") REFERENCES "VideoOperation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PublishedFilm_runId_key" ON "PublishedFilm"("runId");
CREATE UNIQUE INDEX "PublishedFilm_exportId_key" ON "PublishedFilm"("exportId");
CREATE INDEX "PublishedFilm_status_locale_publishedAt_idx" ON "PublishedFilm"("status","locale","publishedAt");
CREATE INDEX "PublishedFilm_ownerId_updatedAt_idx" ON "PublishedFilm"("ownerId","updatedAt");

CREATE TABLE "SearchSignup" (
  "userId" TEXT NOT NULL PRIMARY KEY, "source" TEXT NOT NULL, "landing" TEXT NOT NULL, "registeredAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SearchSignup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SearchSignup_registeredAt_idx" ON "SearchSignup"("registeredAt");

CREATE TABLE "SearchArrival" (
  "date" DATE NOT NULL, "source" TEXT NOT NULL, "landing" TEXT NOT NULL, "visits" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "SearchArrival_pkey" PRIMARY KEY ("date","source","landing")
);
