const { text } = require('../utils/i18n.cjs')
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
    text('validation.enter_a_valid_value_in_v1', { v1: label }), field)
  const cleaned = value.trim().normalize('NFC')
  validate(!required || cleaned.length > 0, text('validation.complete_v1', { v1: label }), field)
  validate(cleaned.length <= max, text('validation.use_up_to_v1_characters_in_v2', { v1: max, v2: label }), field)
  return cleaned
}

function readDecimal(value, field, label, decimals) {
  validate(value != null && (typeof value !== 'string' || value.trim() !== ''), text('validation.complete_v1', { v1: label }), field)
  const match = typeof value === 'string' && /^(\d{1,10})(?:[.,](\d{1,3}))?$/.exec(value.trim())
  const fraction = match?.[2] ?? ''
  const precision = decimals ? text('validation.and_up_to_v1_decimal_places', { v1: decimals }) : ''
  validate(match && fraction.length <= decimals,
    text('validation.enter_v1_from_zero_with_up_to_10_integer_digits_v2', { v1: label, v2: precision }), field)
  return Number(match[1]) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'))
}

function readId(value, field, message) {
  validate(Number.isSafeInteger(value) && value > 0, message, field)
  return value
}

module.exports = { ValidationError, validate, readText, readDecimal, readId }
