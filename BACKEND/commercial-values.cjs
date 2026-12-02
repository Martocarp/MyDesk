const { validate } = require('./validation.cjs')
const paymentMethods = new Set(['cash', 'transfer', 'card'])

function operationKey(value) {
  validate(typeof value === 'string' && /^[\w-]{16,64}$/.test(value), 'La operación no tiene un identificador válido.')
  return value
}

function roundRatio(numerator, denominator) {
  const divisor = BigInt(denominator)
  return Number((numerator + divisor / 2n) / divisor)
}

module.exports = { paymentMethods, roundRatio, operationKey }
