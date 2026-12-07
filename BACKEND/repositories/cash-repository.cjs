const { exact, safeRow } = require('../utils/exact-integers.cjs')

const sessionColumns = `
  id, opening_cents AS opening, opened_at AS openedAt, closed_at AS closedAt,
  expected_cents AS expected, counted_cents AS counted, closing_note AS closingNote
`
const movementColumns = `
  id, method, payment_method_id AS methodId, payment_method_name AS methodName, direction, concept,
  amount_cents AS amount, note, created_at AS createdAt
`

function createCashRepository(database) {
  const active = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE closed_at IS NULL`)
  const opening = database.prepare(`INSERT INTO cash_sessions (opening_cents) VALUES (?) RETURNING ${sessionColumns}`)
  const sessionById = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE id = ?`)
  const sessions = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions WHERE closed_at IS NOT NULL AND id < ? ORDER BY id DESC LIMIT 30`)
  const movements = database.prepare(`SELECT ${movementColumns} FROM cash_movements WHERE session_id = ? AND id < ? ORDER BY id DESC LIMIT 60`)
  const dayMovements = database.prepare(`SELECT ${movementColumns} FROM cash_movements
    WHERE created_at >= ? AND created_at < ? AND id < ? ORDER BY id DESC LIMIT 61`)
  const periodSessions = database.prepare(`SELECT ${sessionColumns} FROM cash_sessions
    WHERE opened_at < ? AND (closed_at IS NULL OR closed_at >= ?) AND id < ? ORDER BY id DESC LIMIT 31`)
  const close = database.prepare(`
    UPDATE cash_sessions SET closed_at = CURRENT_TIMESTAMP, expected_cents = ?, counted_cents = ?, closing_note = ?
    WHERE id = ? AND closed_at IS NULL RETURNING ${sessionColumns}
  `)
  const insert = database.prepare(`
    INSERT INTO cash_movements (session_id, method, direction, concept, amount_cents, note, source_key, payment_method_id, payment_method_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `)
  const byKey = database.prepare('SELECT id, session_id AS sessionId FROM cash_movements WHERE source_key = ?')
  const byMethod = exact(database.prepare(`
    SELECT method, SUM(CASE WHEN direction = 1 THEN amount_cents ELSE 0 END) AS income,
      SUM(CASE WHEN direction = -1 THEN amount_cents ELSE 0 END) AS expense
    FROM cash_movements WHERE session_id = ? GROUP BY method
  `))
  const availableVirtual = exact(database.prepare(`
    SELECT COALESCE(SUM(CASE WHEN method = 'transfer' THEN direction * amount_cents ELSE 0 END), 0) AS virtual,
      COALESCE(SUM(CASE WHEN method = 'cash' AND session_id >= ? THEN direction * amount_cents ELSE 0 END), 0) AS physicalNet,
      COALESCE(SUM(CASE WHEN method = 'card' AND direction = 1 THEN amount_cents ELSE 0 END), 0) AS unverifiedCardIncome
    FROM cash_movements
  `))
  const auditNet = exact(database.prepare('SELECT COALESCE(SUM(counted_cents - expected_cents), 0) AS delta FROM cash_sessions WHERE closed_at IS NOT NULL AND id >= ?'))
  const baseline = database.prepare('SELECT cash_cents AS physical, session_id + includes_session AS fromSession FROM legacy_cash_baseline WHERE business_id = 1')
  const flows = `
    SELECT
      COALESCE(SUM(CASE WHEN direction = 1 AND concept = 'sale_payment' THEN amount_cents END), 0) AS sales,
      COALESCE(SUM(CASE WHEN direction = 1 AND concept = 'debt_payment' THEN amount_cents END), 0) AS debtPayments,
      COALESCE(SUM(CASE WHEN direction = 1 AND concept NOT IN ('sale_payment', 'debt_payment', 'internal_transfer') THEN amount_cents END), 0) AS otherIncome,
      COALESCE(SUM(CASE WHEN direction = -1 AND concept <> 'internal_transfer' THEN amount_cents END), 0) AS expenses
    FROM cash_movements`
  const sessionFlows = exact(database.prepare(flows + ' WHERE session_id = ?'))
  const periodFlows = exact(database.prepare(flows + ' WHERE created_at >= ? AND created_at < ?'))
  const transfers = database.prepare(`SELECT ${movementColumns} FROM cash_movements
    WHERE concept = 'internal_transfer' AND method = 'cash' AND created_at >= ? AND created_at < ? AND id < ?
    ORDER BY id DESC LIMIT 61`)
  return {
    getActive: () => active.get(),
    getSession: (id) => sessionById.get(id),
    listSessions: (before) => sessions.all(before),
    listMovements: (id, before) => movements.all(id, before),
    dayMovements: (start, end, before) => dayMovements.all(start, end, before),
    availableVirtual: (fromSession = 0) => availableVirtual.get(fromSession),
    auditNet: (fromSession = 0) => auditNet.get(fromSession).delta,
    baseline: () => baseline.get(),
    periodSessions: (start, end, before) => periodSessions.all(end, start, before),
    periodFlows: (start, end) => safeRow(periodFlows.get(start, end)),
    sessionFlows: (id) => safeRow(sessionFlows.get(id)),
    transfers: (start, end, before) => transfers.all(start, end, before),
    close: (id, expected, counted, note) => close.get(expected, counted, note, id),
    open: (amount) => opening.get(amount),
    totals: (id) => byMethod.all(id).map(safeRow),
    findMovement: (key) => byKey.get(key),
    recordMovement: ({ sessionId, method, direction, concept, amount, note = '', sourceKey = null, methodId = null, methodName = null }) =>
      insert.get(sessionId, method, direction, concept, amount, note, sourceKey, methodId, methodName).id,
  }
}

module.exports = { createCashRepository }
