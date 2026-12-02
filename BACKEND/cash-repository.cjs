const sessionColumns = `
  id, opening_cents AS opening, opened_at AS openedAt, closed_at AS closedAt,
  expected_cents AS expected, counted_cents AS counted, closing_note AS closingNote
`
const movementColumns = `
  id, method, direction, concept, amount_cents AS amount, note, created_at AS createdAt
`

function createCashRepository(database) {
  const active = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE closed_at IS NULL`)
  const opening = database.prepare(`INSERT INTO cash_sessions (opening_cents) VALUES (?) RETURNING ${sessionColumns}`)
  const sessionById = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE id = ?`)
  const sessions = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE closed_at IS NOT NULL AND id < ? ORDER BY id DESC LIMIT 30`)
  const movements = database.prepare(`SELECT ${movementColumns} FROM cash_movements WHERE session_id = ? AND id < ? ORDER BY id DESC LIMIT 60`)
  const close = database.prepare(`
    UPDATE cash_sessions SET closed_at = CURRENT_TIMESTAMP, expected_cents = ?, counted_cents = ?, closing_note = ?
    WHERE id = ? AND closed_at IS NULL RETURNING ${sessionColumns}
  `)
  const insert = database.prepare(`
    INSERT INTO cash_movements (session_id, method, direction, concept, amount_cents, note, source_key)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
  `)
  const byKey = database.prepare('SELECT id, session_id AS sessionId FROM cash_movements WHERE source_key = ?')
  const byMethod = database.prepare(`
    SELECT method, SUM(CASE WHEN direction = 1 THEN amount_cents ELSE 0 END) AS income,
      SUM(CASE WHEN direction = -1 THEN amount_cents ELSE 0 END) AS expense
    FROM cash_movements WHERE session_id = ? GROUP BY method
  `)
  return {
    getActive: () => active.get(),
    getSession: (id) => sessionById.get(id),
    listSessions: (before) => sessions.all(before),
    listMovements: (id, before) => movements.all(id, before),
    close: (id, expected, counted, note) => close.get(expected, counted, note, id),
    open: (amount) => opening.get(amount),
    totals: (id) => byMethod.all(id),
    findMovement: (key) => byKey.get(key),
    recordMovement: ({ sessionId, method, direction, concept, amount, note = '', sourceKey = null }) =>
      insert.get(sessionId, method, direction, concept, amount, note, sourceKey).id,
  }
}

module.exports = { createCashRepository }
