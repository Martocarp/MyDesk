const assert = require('node:assert/strict')
const test = require('node:test')
const { openDatabase } = require('./database.cjs')
const { createCashRepository } = require('./cash-repository.cjs')
const { createCashService } = require('./cash-service.cjs')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')
const { createSalesRepository } = require('./sales-repository.cjs')
const { createSalesService } = require('./sales-service.cjs')
const { createDashboardRepository } = require('./dashboard-repository.cjs')
const { createDashboardService } = require('./dashboard-service.cjs')

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const inventory = createInventoryRepository(db)
  const catalog = createInventoryService(inventory)
  const categoryId = catalog.saveCategory({ name: 'Temporal' }).item.id
  const product = catalog.saveProduct({
    categoryId, name: 'Prueba', sku: 'TEST', cost: '40', price: '100', stock: '10', minimumStock: '2',
  }).item
  const itemId = product.items[0].id
  const cash = createCashRepository(db)
  const cashService = createCashService(db, cash)
  const sales = createSalesService(db, createSalesRepository(db), cash, inventory)
  const draft = (quantity, options = {}) => sales.saveCart({
    revision: sales.getRegister().draft.revision, lines: [{ itemId, quantity }], ...options,
  }).data
  const open = () => cashService.openCash({ opening: '500' })
  return { db, itemId, inventory, cashService, sales, draft, open }
}

test('bloquea stock insuficiente y confirma atomicamente un ticket mixto, incluso ante reintento', (t) => {
  const { db, sales, open, draft, inventory, itemId, cashService } = fixture(t)
  assert.equal(open().ok, true)
  assert.equal(open().ok, false)
  let cart = draft('12')
  const key = 'ticket-00000000001'
  assert.match(sales.checkout({ operationKey: key, type: 'ticket', revision: cart.draft.revision, expectedTotal: cart.totals.total,
    payments: [{ method: 'cash', amount: '1200' }] }).message, /Stock insuficiente/)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  cart = draft('2', { discountMode: 'percent', discount: '10', surchargeMode: 'fixed', surcharge: '5' })
  const payload = { operationKey: key, type: 'ticket', revision: cart.draft.revision, expectedTotal: 18500,
    payments: [{ method: 'cash', amount: '85' }, { method: 'transfer', amount: '100' }] }
  db.exec("CREATE TEMP TRIGGER fail_payment BEFORE INSERT ON sale_payments BEGIN SELECT RAISE(ABORT, 'forced failure'); END")
  assert.throws(() => sales.checkout(payload), /forced failure/)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  assert.equal(sales.getRegister().draft.revision, cart.draft.revision)
  assert.deepEqual(cashService.getCash().active.totals, [])
  db.exec('DROP TRIGGER fail_payment')
  const { sale } = sales.checkout(payload).data
  assert.deepEqual([sale.subtotal, sale.total, sale.discount, sale.surcharge, sale.lines[0].cost], [20000, 18500, 2000, 500, 4000])
  assert.equal(sales.checkout(payload).data.sale.id, sale.id)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
  assert.equal(cashService.getCash().active.expected, 58500)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 2)
})

test('registra deuda sin caja, cobra una sola vez y anula conservando registros', (t) => {
  const { db, sales, open, draft, inventory, itemId, cashService } = fixture(t)
  const cart = draft('2')
  const sale = sales.checkout({ operationKey: 'deuda-00000000001', type: 'debt', debtor: 'Temporal',
    revision: cart.draft.revision, expectedTotal: 20000, payments: [] }).data.sale
  const payload = {
    saleId: sale.id, operationKey: 'deuda-pago-00000000001', payments: [{ method: 'transfer', amount: '80',
      attachment: { name: 'prueba.pdf', bytes: Uint8Array.from(Buffer.from('%PDF-1.7')) } }],
  }
  assert.equal(sale.balance, 20000)
  assert.equal(sales.payDebt(payload).ok, false)
  open()
  const paid = sales.payDebt(payload).data
  assert.equal(paid.balance, 12000)
  assert.equal(sales.getAttachment(paid.payments[0].id).data.name, 'prueba.pdf')
  assert.equal(sales.payDebt(payload).data.paid, 8000)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
  assert.equal(cashService.getCash().active.expected, 50000)
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 1)
  assert.equal(sales.cancelSale({ saleId: sale.id, reason: '' }).ok, false)
  const canceled = sales.cancelSale({ saleId: sale.id, reason: 'Anulación de prueba' }).data
  assert.equal(canceled.settlementPending, 1)
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 0)
  assert.equal(sales.payDebt({ ...payload, operationKey: 'deuda-pago-00000000002' }).ok, false)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 1)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('arqueo conserva movimientos y Dashboard separa ventas válidas, costos históricos y cobros', (t) => {
  const { db, sales, open, draft, cashService, inventory, itemId } = fixture(t)
  const active = open().data
  const movement = { sessionId: active.id, operationKey: 'movimiento-00000000001',
    method: 'cash', concept: 'withdrawal', amount: '35', note: 'Retiro de prueba' }
  assert.equal(cashService.addMovement(movement).data, cashService.addMovement(movement).data)
  let cart = draft('1')
  const { sale: ticket } = sales.checkout({ operationKey: 'ticket-00000000003', type: 'ticket',
    revision: cart.draft.revision, expectedTotal: 10000, payments: [{ method: 'cash', amount: '100' }] }).data
  cart = draft('2')
  const { sale: debt } = sales.checkout({ operationKey: 'deuda-00000000003', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: 20000, payments: [] }).data
  assert.equal(sales.payDebt({ saleId: debt.id, operationKey: 'cobro-00000000003', payments: [{ method: 'card', amount: '20' }] }).ok, true)
  assert.equal(sales.cancelSale({ saleId: ticket.id, reason: 'Prueba' }).ok, true)
  db.prepare('UPDATE inventory_items SET cost_cents = 8500, minimum_units = stock_units, cost_updated_at = NULL WHERE id = ?').run(itemId)
  assert.equal(inventory.findItem(itemId).stockUnits, 7000)
  const date = new Date()
  const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const report = dashboard({ from: day, to: day }).data
  assert.deepEqual(report.summary, {
    sales: 20000, saleCount: 1, units: 2000, received: 12000, gross: 12000, cost: 8000,
    pendingDebt: 18000, debtPayments: 2000, lowCount: 1, activeProducts: 1,
  })
  assert.equal(report.mostProfitable[0].profit, 12000)
  assert.equal(report.alerts.stale.length, 1)
  assert.equal(dashboard({ from: '2099-01-01', to: '2099-01-02' }).data.alerts.low.length, 1)
  assert.equal(dashboard({ from: '2026-02-31', to: day }).ok, false)
  const { expected } = cashService.getCash().active
  assert.equal(expected, 56500)
  const closing = { sessionId: active.id, expected, counted: '540' }
  assert.equal(cashService.closeCash(closing).ok, false)
  const closed = cashService.closeCash({ ...closing, note: 'Faltante verificado' }).data
  assert.equal(closed.difference, -2500)
  assert.equal(cashService.getCash().active, null)
  assert.equal(cashService.getSession({ sessionId: active.id }).data.movements.length, 3)
})
