const { text } = require('../utils/i18n.cjs')
const { readDecimal, validate } = require('../validators/validation.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')

function openingAmount(value, field, label) {
  const amount = value === undefined || (typeof value === 'string' && !value.trim()) ? '0' : value
  return readDecimal(amount, field, label, 2)
}

function readCapital(input) {
  return resultOf(() => {
    const mode = input?.capitalMode ?? 'zero'
    validate(mode === 'zero' || mode === 'existing', text('business_capital.choose_how_to_initialize_the_business'))
    return mode === 'zero' ? { physical: 0, virtual: 0 } : {
      physical: openingAmount(input.capitalCash, 'capitalCash', text('business_capital.the_cash_amount')),
      virtual: openingAmount(input.capitalVirtual, 'capitalVirtual', text('business_capital.the_virtual_funds')),
    }
  })
}

function createCapitalRepository(database) {
  const insert = database.prepare('INSERT INTO business_capital (business_id, cash_cents, virtual_cents) VALUES (1, ?, ?)')
  const find = database.prepare('SELECT cash_cents AS physical, virtual_cents AS virtual, created_at AS createdAt FROM business_capital WHERE business_id = 1')
  const state = database.prepare('SELECT cash_initialized AS initialized FROM business WHERE id = 1')
  const markReady = database.prepare('UPDATE business SET cash_initialized = 1 WHERE id = 1')
  return {
    add: capital => insert.run(capital.physical, capital.virtual),
    get: () => find.get(),
    getState: () => state.get(),
    requireReady: () => validate(state.get()?.initialized, text('business_capital.set_up_initial_capital_in_cash_before_continuing')),
    markReady: () => markReady.run(),
  }
}

module.exports = { readCapital, createCapitalRepository }
