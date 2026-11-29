-- Probe table: one row per message the Email Worker receives (headers only, no body).
CREATE TABLE IF NOT EXISTS inbound_probe (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at TEXT NOT NULL,
  envelope_from TEXT,
  envelope_to TEXT,
  header_from TEXT,
  header_to TEXT,
  header_cc TEXT,
  subject TEXT,
  message_id TEXT,
  raw_size INTEGER,
  headers_json TEXT
);
