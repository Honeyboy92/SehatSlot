CREATE TABLE IF NOT EXISTS revoked_sessions (
 token_hash text PRIMARY KEY, expires_at timestamptz NOT NULL
);
ALTER TABLE revoked_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS revoked_sessions_expiry ON revoked_sessions(expires_at);
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS amends_id integer REFERENCES prescriptions(id) ON DELETE RESTRICT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS amendment_reason text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_issue ON prescriptions(appointment_id) WHERE amends_id IS NULL AND appointment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_next ON prescriptions(amends_id) WHERE amends_id IS NOT NULL;
