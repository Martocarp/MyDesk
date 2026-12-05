function createLoginAttempts(database) {
  const current = database.prepare('SELECT login_retry_after AS retryAfter FROM business WHERE id = 1')
  const clear = database.prepare('UPDATE business SET login_failures = 0, login_retry_after = 0 WHERE id = 1')
  const fail = database.prepare(`
    UPDATE business SET
      login_retry_after = CASE WHEN login_failures = 4 THEN ? + 15000 ELSE 0 END,
      login_failures = (login_failures + 1) % 5
    WHERE id = 1 AND login_retry_after <= ?
  `)
  return {
    blocked: (now = Date.now()) => (current.get()?.retryAfter ?? 0) > now,
    fail: (now = Date.now()) => fail.run(now, now),
    clear: () => clear.run(),
  }
}

module.exports = { createLoginAttempts }
