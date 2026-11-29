-- Jurnalul emailurilor trimise din panoul admin (email bulk către utilizatori).
-- Previne trimiterile duble din greșeală (coloana „Ultimul email" din panou) și
-- alimentează statistica din Analytics.
CREATE TABLE IF NOT EXISTS email_log (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_log_user_id_idx ON email_log (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS email_log_sent_at_idx ON email_log (sent_at DESC);
