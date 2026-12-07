const { text } = require('../utils/i18n.cjs')
const { transaction } = require('../database/database.cjs')
const { validate, readDecimal, readId, readText } = require('../validators/validation.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')
const { operationKey } = require('../utils/commercial-values.cjs')
const { createOperationRequests } = require('../utils/operation-requests.cjs')
const { safe } = require('../utils/exact-integers.cjs')
const { createPaymentMethods } = require('./payment-methods.cjs')
const { createCapitalRepository, readCapital } = require('./business-capital.cjs')
const { localPeriod, utcSql } = require('../utils/local-period.cjs')

const directions = {
  expense: -1, withdrawal: -1, contribution: 1, supplier: -1, other_income: 1, other_expense: -1,
}

function sessionSummary(cash, session) {
  const totals = cash.totals(session.id)
  const physical = totals.find(row => row.method === 'cash')
  const income = physical?.income ?? 0
  const expense = physical?.expense ?? 0
  const expected = session.expected ?? safe(BigInt(session.opening) + BigInt(income) - BigInt(expense))
  return { ...session, income, expense, totals, expected, difference: session.counted === null ? null : session.counted - expected }
}

function availableFunds(cash, capital) {
  const base = capital ?? cash.baseline()
  const fromSession = base?.fromSession ?? 0
  const { virtual: virtualNet, physicalNet, unverifiedCardIncome } = cash.availableVirtual(fromSession)
  const physical = BigInt(base?.physical ?? 0) + physicalNet + cash.auditNet(fromSession)
  const virtual = virtualNet + BigInt(capital?.virtual ?? 0)
  return { physical: safe(physical), virtual: safe(virtual), total: safe(physical + virtual),
    unverifiedCardIncome: safe(unverifiedCardIncome) }
}

function requireAvailableFunds(cash, capital, session, spend) {
  const active = sessionSummary(cash, session)
  const funds = availableFunds(cash, capital)
  if (spend.cash) validate(spend.cash <= funds.physical && spend.cash <= active.expected, text('cash.insufficient_cash_available_in_the_register'))
  if (spend.transfer) validate(spend.transfer <= funds.virtual, text('cash.insufficient_virtual_funds_available'))
}

function localDay() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return { date: now.toISOString(), start: utcSql(start), end: utcSql(end) }
}

function createCashService(database, cash) {
  const paymentMethods = createPaymentMethods(database)
  const capitalRepository = createCapitalRepository(database)
  const checkRequest = createOperationRequests(database)
  function movementPage(day, before) {
    const rows = cash.dayMovements(day.start, day.end, before)
    return { rows: rows.slice(0, 60), hasMore: rows.length > 60 }
  }

  function getCash() {
    return transaction(database, () => {
      const open = cash.getActive()
      const active = open ? sessionSummary(cash, open) : null
      const sessions = cash.listSessions(Number.MAX_SAFE_INTEGER)
      const latest = sessions[0]
      const day = localDay()
      const current = active ?? (latest?.closedAt >= day.start && latest.closedAt < day.end ? latest : null)
      const capital = capitalRepository.get()
      const flows = current ? cash.sessionFlows(current.id) : null
      return {
        active,
        movements: active ? cash.listMovements(active.id, Number.MAX_SAFE_INTEGER) : [],
        sessions,
        capital: capital ?? null,
        initialized: Boolean(capitalRepository.getState()?.initialized),
        available: availableFunds(cash, capital),
        day: {
          date: day.date, start: day.start,
          session: current && { id: current.id, opening: current.opening, openedAt: current.openedAt,
            closedAt: current.closedAt, ...flows,
            expected: safe(BigInt(current.opening) + BigInt(flows.sales) + BigInt(flows.debtPayments) +
              BigInt(flows.otherIncome) - BigInt(flows.expenses)) },
          ...movementPage(day, Number.MAX_SAFE_INTEGER),
        },
      }
    }, false)
  }

  function initializeCapital(input) {
    return resultOf(() => transaction(database, () => {
      const state = capitalRepository.getState()
      validate(state, text('access.set_up_the_business_first'))
      if (state.initialized) return capitalRepository.get() ?? null
      validate(['zero', 'existing'].includes(input?.capitalMode), text('cash.choose_how_to_initialize_cash'))
      const capital = readCapital(input)
      validate(capital.ok, capital.message, capital.field)
      capitalRepository.add(capital.data)
      capitalRepository.markReady()
      return capitalRepository.get()
    }))
  }

  function getPeriod(input) {
    return resultOf(() => transaction(database, () => {
      const { start, end } = localPeriod(input)
      const before = input.before === undefined ? Number.MAX_SAFE_INTEGER : readId(input.before, undefined, text('common.invalid_page'))
      const sessionsBefore = input.sessionsBefore === undefined ? Number.MAX_SAFE_INTEGER
        : readId(input.sessionsBefore, undefined, text('cash.invalid_sessions_page'))
      const sessions = cash.periodSessions(start, end, sessionsBefore)
      return { ...movementPage({ start, end }, before), flows: cash.periodFlows(start, end),
        sessions: sessions.slice(0, 30), hasMoreSessions: sessions.length > 30 }
    }, false))
  }

  function getDayMovements(input) {
    return resultOf(() => {
      const day = localDay()
      validate(input?.day === day.start, text('cash.the_day_has_changed_refresh_cash'))
      return movementPage(day, readId(input.before, undefined, text('common.invalid_page')))
    })
  }

  function transfer(input) {
    return resultOf(() => transaction(database, () => {
      const key = `transfer:${operationKey(input?.operationKey)}`
      const existing = cash.findMovement(`${key}:cash`)
      checkRequest('transfer', key, input, existing)
      if (existing) return existing.id
      capitalRepository.requireReady()
      const session = cash.getActive()
      validate(session && session.id === input.sessionId, text('cash.open_cash_or_refresh_the_session_before_transferring_money'))
      const from = input.from
      validate(from === 'cash' || from === 'transfer', text('cash.choose_a_valid_source'))
      const amount = readDecimal(input.amount, 'amount', text('cash.the_transfer_amount'), 2)
      validate(amount > 0, text('cash.enter_an_amount_greater_than_zero'))
      requireAvailableFunds(cash, capitalRepository.get(), session, { [from]: amount })
      const note = from === 'cash' ? 'Efectivo a transferencia' : 'Transferencia a efectivo'
      const entries = ['cash', 'transfer'].map(method => cash.recordMovement({ sessionId: session.id, method,
        direction: method === from ? -1 : 1, concept: 'internal_transfer', amount, note, sourceKey: `${key}:${method}` }))
      return entries[0]
    }))
  }

  function listTransfers(input) {
    return resultOf(() => {
      const { start, end } = localPeriod(input)
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, text('common.invalid_page'))
      const rows = cash.transfers(start, end, before)
      return { rows: rows.slice(0, 60), hasMore: rows.length > 60 }
    })
  }

  function openCash(input) {
    return resultOf(() => transaction(database, () => {
      capitalRepository.requireReady()
      validate(!cash.getActive(), text('cash.cash_is_already_open'))
      const amount = readDecimal(input?.opening, 'opening', text('cash.the_opening_cash_amount'), 2)
      validate(amount <= Math.max(0, availableFunds(cash, capitalRepository.get()).physical),
        text('cash.the_opening_cash_exceeds_the_business_s_available_balance'), 'opening')
      return sessionSummary(cash, cash.open(amount))
    }))
  }

  function addMovement(input) {
    return resultOf(() => transaction(database, () => {
      capitalRepository.requireReady()
      const sourceKey = 'manual:' + operationKey(input?.operationKey)
      const prior = cash.findMovement(sourceKey)
      checkRequest('cash-movement', sourceKey, input, prior)
      if (prior) {
        validate(prior.sessionId === input.sessionId, text('common.the_operation_id_has_already_been_used'))
        return prior.id
      }
      const session = cash.getActive()
      validate(session && session.id === input?.sessionId, text('cash.the_cash_session_changed_refresh_cash'))
      const direction = Object.hasOwn(directions, input.concept) ? directions[input.concept] : 0
      validate(direction, text('cash.choose_a_valid_classification'))
      const method = paymentMethods.find(input.method)
      validate(method?.active, text('cash.choose_an_enabled_payment_method'))
      validate(!['contribution', 'withdrawal'].includes(input.concept) || method.ledgerMethod === 'cash', text('cash.use_cash_for_contributions_or_withdrawals'))
      const amount = readDecimal(input.amount, 'amount', text('cash.the_amount'), 2)
      validate(amount > 0, text('cash.the_amount_must_be_greater_than_zero'))
      if (direction === -1) {
        validate(['cash', 'transfer'].includes(method.ledgerMethod), text('cash.choose_a_payment_method_with_available_funds'))
        requireAvailableFunds(cash, capitalRepository.get(), session, { [method.ledgerMethod]: amount })
      }
      const note = readText(input.note ?? '', 'note', text('cash.the_reason'), 250)
      return cash.recordMovement({ sessionId: session.id, method: method.ledgerMethod, methodId: method.id, methodName: method.name,
        direction, concept: input.concept, amount, note, sourceKey })
    }))
  }

  function closeCash(input) {
    return resultOf(() => transaction(database, () => {
      capitalRepository.requireReady()
      const session = cash.getActive()
      validate(session && session.id === input?.sessionId, text('cash.the_cash_session_changed_refresh_cash'))
      const { expected } = sessionSummary(cash, session)
      validate(expected === input.expected, text('cash.cash_movements_have_changed_review_the_reconciliation_again'))
      const counted = readDecimal(input.counted, 'counted', text('cash.the_counted_cash'), 2)
      const difference = counted - expected
      const physical = availableFunds(cash, capitalRepository.get()).physical
      validate(difference >= 0 || physical + difference >= 0,
        text('cash.the_discrepancy_exceeds_the_business_s_cash_review_the_opening_and_movement'), 'counted')
      const note = readText(input.note ?? '', 'note', text('cash.the_discrepancy_note'), 250, counted !== expected)
      return sessionSummary(cash, cash.close(session.id, expected, counted, note))
    }))
  }

  function getSession(input) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.sessionId, undefined, text('cash.invalid_cash_session'))
      const session = cash.getSession(id)
      validate(session, text('cash.the_cash_session_is_no_longer_available'))
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, text('common.invalid_page'))
      return { session: sessionSummary(cash, session), movements: cash.listMovements(id, before) }
    }, false))
  }

  function listSessions(before) {
    return resultOf(() => cash.listSessions(readId(before, undefined, text('common.invalid_page'))))
  }

  return { getCash, initializeCapital, getDayMovements, getPeriod, openCash, addMovement, closeCash, getSession, listSessions, transfer, listTransfers }
}

module.exports = { createCashService, requireAvailableFunds }
