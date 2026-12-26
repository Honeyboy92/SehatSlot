CREATE TABLE IF NOT EXISTS chat_devices(
 token text PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE chat_devices ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS chat_devices_user ON chat_devices(user_id,expires_at);
CREATE INDEX IF NOT EXISTS chat_devices_session ON chat_devices(session_hash);
