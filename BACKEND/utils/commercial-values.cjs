const { text } = require('./i18n.cjs')
const { validate } = require('../validators/validation.cjs')

function operationKey(value) {
  validate(typeof value === 'string' && /^[\w-]{16,64}$/.test(value), text('commercial_values.the_operation_does_not_have_a_valid_id'))
  return value
}

function roundRatio(numerator, denominator) {
  const divisor = BigInt(denominator)
  return Number((numerator + divisor / 2n) / divisor)
}

module.exports = { roundRatio, operationKey }
