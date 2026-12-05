module.exports = `
  CREATE TABLE legacy_cash_baseline (
    business_id INTEGER PRIMARY KEY REFERENCES business(id),
    session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
    cash_cents INTEGER NOT NULL,
    includes_session INTEGER NOT NULL CHECK (includes_session IN (0, 1))
  ) STRICT;

  INSERT INTO legacy_cash_baseline (business_id, session_id, cash_cents, includes_session)
  SELECT b.id, s.id, COALESCE(s.counted_cents, s.opening_cents), s.counted_cents IS NOT NULL
  FROM business b JOIN cash_sessions s ON s.id = COALESCE(
    (SELECT MAX(id) FROM cash_sessions WHERE closed_at IS NOT NULL AND counted_cents IS NOT NULL),
    (SELECT MIN(id) FROM cash_sessions)
  )
  WHERE b.cash_initialized = 1 AND NOT EXISTS (
    SELECT 1 FROM business_capital c WHERE c.business_id = b.id
  );

  CREATE TABLE operation_requests (
    scope TEXT NOT NULL, operation_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
    PRIMARY KEY (scope, operation_key)
  ) STRICT;

  ALTER TABLE business ADD COLUMN login_failures INTEGER NOT NULL DEFAULT 0 CHECK (login_failures BETWEEN 0 AND 4);
  ALTER TABLE business ADD COLUMN login_retry_after INTEGER NOT NULL DEFAULT 0 CHECK (login_retry_after >= 0);
`
