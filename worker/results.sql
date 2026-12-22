CREATE TABLE IF NOT EXISTS results (
  scan TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS expiry ON results(created);
