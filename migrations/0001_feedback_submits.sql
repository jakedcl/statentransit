-- One row per feedback submit, kept about an hour: blocks double sends and floods. No message text.
CREATE TABLE feedback_submits (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL,
  at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX feedback_submits_ip_at ON feedback_submits (ip, at);
