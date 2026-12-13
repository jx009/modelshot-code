-- Kept outside tokenUsage so settling a previously leased step cannot erase user edits.
ALTER TABLE "AnimationRun" ADD COLUMN "pendingEdit" JSONB;
