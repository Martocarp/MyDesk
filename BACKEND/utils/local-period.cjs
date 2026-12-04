const { validate } = require('../validators/validation.cjs')

function localDate(value) {
  validate(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-'), 'Ingresá fechas válidas.')
  const date = new Date(value + 'T00:00:00')
  validate([date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-') === value.split('-').map(Number).join('-'), 'Ingresá fechas válidas.')
  return date
}

const utcSql = date => date.toISOString().slice(0, 19).replace('T', ' ')

function localPeriod(input) {
  const { from, to } = input ?? {}
  const first = localDate(from)
  const last = localDate(to)
  validate(first <= last, 'La fecha Desde debe ser anterior o igual a Hasta.')
  last.setDate(last.getDate() + 1)
  const start = utcSql(first)
  const end = utcSql(last)
  validate(last.getFullYear() <= 9999 && /^\d{4}-/.test(start) && /^\d{4}-/.test(end), 'El rango supera los límites de fechas admitidos.')
  return { start, end }
}

module.exports = { localPeriod, utcSql }
