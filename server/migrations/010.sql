ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_request ON chat_messages(patient_id,doctor_id,sender_role,request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_chat_access ON appointments(patient_id,doctor_id) WHERE status='confirmed';
