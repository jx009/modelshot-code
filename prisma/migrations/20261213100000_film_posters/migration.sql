-- Only canonical, admin-rendered project frames can appear in the public gallery.
ALTER TABLE "FilmListing" ADD COLUMN "posters" JSONB;
ALTER TABLE "VideoOperation" ADD COLUMN "resultHash" TEXT;
