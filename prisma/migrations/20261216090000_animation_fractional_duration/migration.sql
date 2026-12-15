-- Seconds remain seconds. Preserve old timelines and allow measured speech cuts.
ALTER TABLE "AnimationSession" ALTER COLUMN "promptDuration" TYPE DOUBLE PRECISION;
