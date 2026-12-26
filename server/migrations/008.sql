ALTER TABLE users ADD COLUMN IF NOT EXISTS refund_authorized boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_transfer ON refunds(payout_method,lower(trim(refund_reference))) WHERE refund_reference IS NOT NULL;
