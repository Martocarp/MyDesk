module.exports = `
  CREATE TABLE cash_sessions (
    id INTEGER PRIMARY KEY,
    opening_cents INTEGER NOT NULL CHECK (opening_cents >= 0),
    opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TEXT,
    expected_cents INTEGER,
    counted_cents INTEGER CHECK (counted_cents >= 0),
    closing_note TEXT NOT NULL DEFAULT '',
    CHECK ((closed_at IS NULL AND expected_cents IS NULL AND counted_cents IS NULL) OR
      (closed_at IS NOT NULL AND expected_cents IS NOT NULL AND counted_cents IS NOT NULL)),
    CHECK (counted_cents = expected_cents OR length(closing_note) > 0)
  ) STRICT;
  CREATE UNIQUE INDEX cash_single_open_session ON cash_sessions ((1)) WHERE closed_at IS NULL;

  CREATE TABLE cash_movements (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
    method TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'card')),
    direction INTEGER NOT NULL CHECK (direction IN (-1, 1)),
    concept TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    note TEXT NOT NULL DEFAULT '',
    source_key TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX cash_movements_session ON cash_movements(session_id, id);
`
