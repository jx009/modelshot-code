ALTER TABLE "PersonalVoice"
    ADD COLUMN "referenceEnc" TEXT,
    ADD COLUMN "slotPayment" JSONB;

CREATE INDEX "PersonalVoice_consentVersion_state_updatedAt_idx"
    ON "PersonalVoice" ("consentVersion", "state", "updatedAt");
