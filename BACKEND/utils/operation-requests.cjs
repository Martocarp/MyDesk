const { createHash } = require('node:crypto')
const { validate } = require('../validators/validation.cjs')

const amounts = new Set(['amount', 'quantity', 'cost', 'shipping', 'unitCost', 'stock', 'minimumStock', 'price', 'formatReference'])
const hash = value => createHash('sha256').update(value).digest('hex')

function fingerprint(input) {
  let nodes = 0
  let bytes = 0
  function normalize(value, key, depth) {
    validate(++nodes <= 6000 && depth < 12, 'La solicitud supera el tamaño permitido.')
    if (value instanceof Uint8Array) {
      bytes += value.byteLength
      validate(bytes <= 50 * 1024 * 1024, 'Los adjuntos superan el tamaño permitido.')
      return ['bytes', hash(value)]
    }
    if (Array.isArray(value)) {
      validate(value.length <= 6000, 'La solicitud supera el tamaño permitido.')
      return ['array', value.map(item => normalize(item, '', depth + 1))]
    }
    if (value && typeof value === 'object') {
      validate(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null,
        'El formato de la solicitud no es válido.')
      return ['object', Object.keys(value).sort().filter(name => value[name] !== undefined && !(depth === 0 && name === 'operationKey'))
        .map(name => [name, normalize(value[name], name, depth + 1)])]
    }
    if (typeof value === 'string') {
      bytes += Buffer.byteLength(value)
      validate(bytes <= 50 * 1024 * 1024, 'La solicitud supera el tamaño permitido.')
      const text = value.trim().normalize('NFC')
      if (amounts.has(key) && /^\d+(?:[.,]\d+)?$/.test(text)) {
        const [whole, fraction = ''] = text.replace(',', '.').split('.')
        return ['decimal', whole.replace(/^0+(?=\d)/, ''), fraction.replace(/0+$/, '')]
      }
      return ['text', text]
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
    validate(!existing || prior, 'La operación histórica ya se registró. Consultá el historial antes de reintentar.')
    const expected = fingerprint(input)
    if (prior) validate(prior.fingerprint === expected, 'La operación ya se registró con otros datos.')
    else insert.run(scope, key, expected)
    return Boolean(prior)
  }
}

module.exports = { createOperationRequests }
