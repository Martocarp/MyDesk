const { text } = require('./i18n.cjs')
const { validate } = require('../validators/validation.cjs')

function localDate(value) {
  validate(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-'), text('local_period.enter_valid_dates'))
  const date = new Date(value + 'T00:00:00')
  validate([date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-') === value.split('-').map(Number).join('-'), text('local_period.enter_valid_dates'))
  return date
}

const utcSql = date => date.toISOString().slice(0, 19).replace('T', ' ')

function localPeriod(input) {
  const { from, to } = input ?? {}
  const first = localDate(from)
  const last = localDate(to)
  validate(first <= last, text('local_period.the_from_date_must_be_on_or_before_the_to_date'))
  last.setDate(last.getDate() + 1)
  const start = utcSql(first)
  const end = utcSql(last)
  validate(last.getFullYear() <= 9999 && /^\d{4}-/.test(start) && /^\d{4}-/.test(end), text('local_period.the_range_exceeds_the_allowed_date_limits'))
  return { start, end }
}

module.exports = { localPeriod, utcSql }
