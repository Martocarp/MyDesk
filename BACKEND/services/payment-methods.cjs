const { text } = require('../utils/i18n.cjs')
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
      const name = readText(input?.name, 'name', text('inventory.the_name'), 80)
      const rate = readDecimal(input.rate, 'rate', text('payment_methods.the_surcharge'), 2)
      const id = input.id === undefined ? randomUUID() : readText(input.id, undefined, text('payment_methods.the_payment_method'), 36)
      const previous = input.id === undefined ? null : find.get(id)
      validate(input.id === undefined || previous, text('payment_methods.the_payment_method_is_no_longer_available'))
      const key = normalize(name)
      if (!previous || previous.active) validate(!duplicate.get(key, id), text('payment_methods.an_enabled_payment_method_with_that_name_already_exists'), 'name')
      if (previous) update.run(name, key, rate, id)
      else insert.run(id, name, key, rate)
      return find.get(id)
    })),
    setStatus: input => resultOf(() => transaction(database, () => {
      const id = readText(input?.id, undefined, text('payment_methods.the_payment_method'), 36)
      const status = input.status
      validate(['active', 'inactive', 'deleted'].includes(status), text('common.choose_a_valid_status'))
      const previous = find.get(id)
      validate(previous, text('payment_methods.the_payment_method_is_no_longer_available'))
      validate(id !== 'cash' || status === 'active', text('payment_methods.cash_must_remain_enabled_for_cash_register_operations'))
      if (status === 'active') validate(!duplicate.get(normalize(previous.name), id), text('payment_methods.an_enabled_payment_method_with_that_name_already_exists'))
      updateStatus.run(Number(status === 'active'), Number(status === 'deleted'), id)
    })),
  }
}

module.exports = { createPaymentMethods }
