class ValidationError extends Error {
  constructor(message, field) {
    super(message)
    this.field = field
  }
}

function validate(condition, message, field) {
  if (!condition) throw new ValidationError(message, field)
}

function readText(value, field, label, max, required = true) {
  validate(typeof value === 'string' && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value),
    `Ingresá un valor válido en ${label}.`, field)
  const cleaned = value.trim().normalize('NFC')
  validate(!required || cleaned.length > 0, `Completá ${label}.`, field)
  validate(cleaned.length <= max, `Usá hasta ${max} caracteres en ${label}.`, field)
  return cleaned
}

function readDecimal(value, field, label, decimals) {
  validate(value != null && (typeof value !== 'string' || value.trim() !== ''), `Completá ${label}.`, field)
  const match = typeof value === 'string' && /^(\d{1,10})(?:[.,](\d{1,3}))?$/.exec(value.trim())
  const fraction = match?.[2] ?? ''
  const precision = decimals ? ` y hasta ${decimals} decimales` : ''
  validate(match && fraction.length <= decimals,
    `Ingresá ${label} desde cero, con hasta 10 dígitos enteros${precision}.`, field)
  return Number(match[1]) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'))
}

function readId(value, field, message) {
  validate(Number.isSafeInteger(value) && value > 0, message, field)
  return value
}

module.exports = { ValidationError, validate, readText, readDecimal, readId }
