const { transaction } = require('./database.cjs')
const { validate, readDecimal, readId, readText } = require('./validation.cjs')
const { resultOf } = require('./commercial-errors.cjs')
const { paymentMethods, operationKey } = require('./commercial-values.cjs')

const directions = {
  expense: -1, withdrawal: -1, contribution: 1, supplier: -1, other_income: 1, other_expense: -1,
}

function sessionSummary(cash, session) {
  const totals = cash.totals(session.id)
  const physical = totals.find(row => row.method === 'cash')
  const income = physical?.income ?? 0
  const expense = physical?.expense ?? 0
  const expected = session.expected ?? (session.opening + income - expense)
  return { ...session, income, expense, totals, expected, difference: session.counted === null ? null : session.counted - expected }
}

function createCashService(database, cash) {
  function getCash() {
    return transaction(database, () => {
      const active = cash.getActive()
      return {
        active: active ? sessionSummary(cash, active) : null,
        movements: active ? cash.listMovements(active.id, Number.MAX_SAFE_INTEGER) : [],
        sessions: cash.listSessions(Number.MAX_SAFE_INTEGER),
      }
    }, false)
  }

  function openCash(input) {
    return resultOf(() => transaction(database, () => {
      validate(!cash.getActive(), 'Ya hay una Caja abierta.')
      const amount = readDecimal(input?.opening, 'opening', 'el efectivo inicial', 2)
      return sessionSummary(cash, cash.open(amount))
    }))
  }

  function addMovement(input) {
    return resultOf(() => transaction(database, () => {
      const sourceKey = 'manual:' + operationKey(input?.operationKey)
      const prior = cash.findMovement(sourceKey)
      if (prior) {
        validate(prior.sessionId === input.sessionId, 'El identificador de la operación ya se usó.')
        return prior.id
      }
      const session = cash.getActive()
      validate(session && session.id === input?.sessionId, 'La sesión de Caja cambió. Volvé a consultar Caja.')
      const direction = Object.hasOwn(directions, input.concept) ? directions[input.concept] : 0
      validate(direction, 'Elegí una clasificación válida.')
      validate(paymentMethods.has(input.method), 'Elegí un medio de pago válido.')
      validate(!['contribution', 'withdrawal'].includes(input.concept) || input.method === 'cash', 'Para aportes o retiros usá efectivo.')
      const amount = readDecimal(input.amount, 'amount', 'el importe', 2)
      validate(amount > 0, 'El importe debe ser mayor a cero.')
      const note = readText(input.note ?? '', 'note', 'el motivo', 250)
      return cash.recordMovement({ sessionId: session.id, method: input.method, direction, concept: input.concept, amount, note, sourceKey })
    }))
  }

  function closeCash(input) {
    return resultOf(() => transaction(database, () => {
      const session = cash.getActive()
      validate(session && session.id === input?.sessionId, 'La sesión de Caja cambió. Volvé a consultar Caja.')
      const { expected } = sessionSummary(cash, session)
      validate(expected === input.expected, 'Los movimientos de efectivo cambiaron. Revisá el arqueo de nuevo.')
      const counted = readDecimal(input.counted, 'counted', 'el efectivo contado', 2)
      const note = readText(input.note ?? '', 'note', 'la observación de la diferencia', 250, counted !== expected)
      return sessionSummary(cash, cash.close(session.id, expected, counted, note))
    }))
  }

  function getSession(input) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.sessionId, undefined, 'La sesión de Caja no es válida.')
      const session = cash.getSession(id)
      validate(session, 'La sesión de Caja ya no está disponible.')
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página no es válida.')
      return { session: sessionSummary(cash, session), movements: cash.listMovements(id, before) }
    }, false))
  }

  function listSessions(before) {
    return resultOf(() => cash.listSessions(readId(before, undefined, 'La página no es válida.')))
  }

  return { getCash, openCash, addMovement, closeCash, getSession, listSessions }
}

module.exports = { createCashService }
