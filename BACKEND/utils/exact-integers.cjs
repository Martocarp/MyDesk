const { text } = require('./i18n.cjs')
const { validate } = require('../validators/validation.cjs')
const limit = BigInt(Number.MAX_SAFE_INTEGER)
const compact = value => value >= -limit && value <= limit ? Number(value) : value.toString()
const exact = (statement) => {
  statement.setReadBigInts(true)
  return statement
}
const sum = (rows, field) => rows.reduce((total, row) => total + BigInt(row[field]), 0n)
const safeRow = row => row && Object.fromEntries(Object.entries(row).map(([field, value]) =>
  [field, typeof value === 'bigint' ? safe(value) : value]))

function safe(value) {
  const result = compact(BigInt(value))
  validate(typeof result === 'number', text('exact_integers.the_balance_exceeds_the_operational_limit_check_the_history_to_reconcile_it'))
  return result
}

module.exports = { exact, compact, sum, safe, safeRow }
