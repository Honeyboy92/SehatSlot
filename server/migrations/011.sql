CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_plan ON subscriptions(patient_id) WHERE status='pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_plan_reference ON subscriptions(payment_method_id,lower(trim(reference))) WHERE status<>'rejected' AND reference IS NOT NULL;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_by integer REFERENCES users(id);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS verified_amount integer;
