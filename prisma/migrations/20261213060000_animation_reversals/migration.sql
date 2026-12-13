-- Only newly captured entries carry a recoverable lot allocation. Historical
-- amounts and sources must never be fabricated when a refund is requested.
ALTER TABLE "AnimationCharge" ADD COLUMN "allocations" JSONB, ADD COLUMN "refundedAt" TIMESTAMP(3);
