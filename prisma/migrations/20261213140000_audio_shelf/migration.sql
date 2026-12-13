-- Optional bounded display metadata; never trust this as a delivery proof.
ALTER TABLE "Asset" ADD COLUMN "audioProfile" JSONB;
