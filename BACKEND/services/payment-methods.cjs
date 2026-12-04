const { randomUUID } = require('node:crypto')
const { transaction } = require('../database/database.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')
const { readDecimal, readText, validate } = require('../validators/validation.cjs')

function createPaymentMethods(database) {
  const columns = 'id, name, ledger_method AS ledgerMethod, rate, active'
  const list = database.prepare(`SELECT ${columns} FROM payment_methods WHERE deleted = 0 ORDER BY id <> 'cash', active DESC, name_key, id`)
  const find = database.prepare(`SELECT ${columns} FROM payment_methods WHERE id = ? AND deleted = 0`)
  const duplicate = database.prepare('SELECT 1 FROM payment_methods WHERE active = 1 AND name_key = ? AND id <> ?')
  const insert = database.prepare(`
    INSERT INTO payment_methods (id, name, name_key, ledger_method, rate) VALUES (?, ?, ?, 'transfer', ?)
  `)
  const update = database.prepare('UPDATE payment_methods SET name = ?, name_key = ?, rate = ? WHERE id = ?')
  const updateStatus = database.prepare('UPDATE payment_methods SET active = ?, deleted = ? WHERE id = ?')
  const normalize = name => name.normalize('NFC').toLocaleLowerCase('es')

  return {
    list: () => list.all(),
    find: id => typeof id === 'string' ? find.get(id) : undefined,
    save: input => resultOf(() => transaction(database, () => {
      const name = readText(input?.name, 'name', 'el nombre', 80)
      const rate = readDecimal(input.rate, 'rate', 'el recargo', 2)
      const id = input.id === undefined ? randomUUID() : readText(input.id, undefined, 'la forma de pago', 36)
      const previous = input.id === undefined ? null : find.get(id)
      validate(input.id === undefined || previous, 'La forma de pago ya no está disponible.')
      const key = normalize(name)
      if (!previous || previous.active) validate(!duplicate.get(key, id), 'Ya existe una forma de pago habilitada con ese nombre.', 'name')
      if (previous) update.run(name, key, rate, id)
      else insert.run(id, name, key, rate)
      return find.get(id)
    })),
    setStatus: input => resultOf(() => transaction(database, () => {
      const id = readText(input?.id, undefined, 'la forma de pago', 36)
      const status = input.status
      validate(['active', 'inactive', 'deleted'].includes(status), 'Elegí un estado válido.')
      const previous = find.get(id)
      validate(previous, 'La forma de pago ya no está disponible.')
      validate(id !== 'cash' || status === 'active', 'Efectivo debe quedar habilitado para las operaciones de caja.')
      if (status === 'active') validate(!duplicate.get(normalize(previous.name), id), 'Ya existe una forma de pago habilitada con ese nombre.')
      updateStatus.run(Number(status === 'active'), Number(status === 'deleted'), id)
    })),
  }
}

module.exports = { createPaymentMethods }
