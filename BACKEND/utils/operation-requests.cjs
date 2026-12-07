const { text } = require('./i18n.cjs')
const { createHash } = require('node:crypto')
const { validate } = require('../validators/validation.cjs')

const amounts = new Set(['amount', 'quantity', 'cost', 'shipping', 'unitCost', 'stock', 'minimumStock', 'price', 'formatReference'])
const hash = value => createHash('sha256').update(value).digest('hex')

function fingerprint(input) {
  let nodes = 0
  let bytes = 0
  function normalize(value, key, depth) {
    validate(++nodes <= 6000 && depth < 12, text('operation_requests.the_request_exceeds_the_allowed_size'))
    if (value instanceof Uint8Array) {
      bytes += value.byteLength
      validate(bytes <= 50 * 1024 * 1024, text('operation_requests.attachments_exceed_the_allowed_size'))
      return ['bytes', hash(value)]
    }
    if (Array.isArray(value)) {
      validate(value.length <= 6000, text('operation_requests.the_request_exceeds_the_allowed_size'))
      return ['array', value.map(item => normalize(item, '', depth + 1))]
    }
    if (value && typeof value === 'object') {
      validate(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null,
        text('operation_requests.invalid_request_format'))
      return ['object', Object.keys(value).sort().filter(name => value[name] !== undefined && !(depth === 0 && name === 'operationKey'))
        .map(name => [name, normalize(value[name], name, depth + 1)])]
    }
    if (typeof value === 'string') {
      bytes += Buffer.byteLength(value)
      validate(bytes <= 50 * 1024 * 1024, text('operation_requests.the_request_exceeds_the_allowed_size'))
      const normalized = value.trim().normalize('NFC')
      if (amounts.has(key) && /^\d+(?:[.,]\d+)?$/.test(normalized)) {
        const [whole, fraction = ''] = normalized.replace(',', '.').split('.')
        return ['decimal', whole.replace(/^0+(?=\d)/, ''), fraction.replace(/0+$/, '')]
      }
      return ['text', normalized]
    }
    return [typeof value, String(value)]
  }
  return hash(JSON.stringify(normalize(input, '', 0)))
}

function createOperationRequests(database) {
  const get = database.prepare('SELECT fingerprint FROM operation_requests WHERE scope = ? AND operation_key = ?')
  const insert = database.prepare('INSERT INTO operation_requests (scope, operation_key, fingerprint) VALUES (?, ?, ?)')
  return (scope, key, input, existing) => {
    const prior = get.get(scope, key)
    validate(!existing || prior, text('operation_requests.the_historical_operation_has_already_been_recorded_check_the_history_before'))
    const expected = fingerprint(input)
    if (prior) validate(prior.fingerprint === expected, text('operation_requests.the_operation_has_already_been_recorded_with_different_data'))
    else insert.run(scope, key, expected)
    return Boolean(prior)
  }
}

module.exports = { createOperationRequests }
