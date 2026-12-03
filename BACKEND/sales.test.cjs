const assert = require('node:assert/strict')
const test = require('node:test')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { openDatabase } = require('./database.cjs')
const { createCashRepository } = require('./cash-repository.cjs')
const { createCashService } = require('./cash-service.cjs')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')
const { createSalesRepository } = require('./sales-repository.cjs')
const { createSalesService } = require('./sales-service.cjs')
const { createDashboardRepository } = require('./dashboard-repository.cjs')
const { createDashboardService } = require('./dashboard-service.cjs')
const { createPaymentMethods } = require('./payment-methods.cjs')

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
  const payload = { operationKey: key, type: 'ticket', revision: cart.draft.revision, expectedTotal: 18000,
    payments: [{ method: 'cash', amount: '80' }, { method: 'transfer', amount: '100' }] }
  db.exec("CREATE TEMP TRIGGER fail_payment BEFORE INSERT ON sale_payments BEGIN SELECT RAISE(ABORT, 'forced failure'); END")
  assert.throws(() => sales.checkout(payload), /forced failure/)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  assert.equal(sales.getRegister().draft.revision, cart.draft.revision)
  assert.deepEqual(cashService.getCash().active.totals, [])
  db.exec('DROP TRIGGER fail_payment')
  const { sale } = sales.checkout(payload).data
  assert.deepEqual([sale.subtotal, sale.total, sale.discount, sale.surcharge, sale.lines[0].cost], [20000, 18000, 2000, 0, 4000])
  assert.equal(sales.checkout(payload).data.sale.id, sale.id)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
  assert.equal(cashService.getCash().active.expected, 58000)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 2)
})

test('administra formas virtuales con recargo decimal y unicidad entre habilitadas', (t) => {
  const { db } = fixture(t)
  const methods = createPaymentMethods(db)
  const save = (name, rate) => methods.save({ name, rate })
  const naranja = save('Naranja X', '5').data
  const decimal = save('Billetera', '1,5').data
  assert.equal(naranja.rate, 500)
  assert.equal(naranja.ledgerMethod, 'transfer')
  assert.equal(decimal.rate, 150)
  assert.equal(save('Otra', '0').data.rate, 0)
  assert.equal(save(' naranja X ', '0').field, 'name')
  for (const value of ['-1', '5%', 'texto', '1.111', '']) assert.equal(save('Inválida', value).field, 'rate')
  assert.equal(save('  ', '0').field, 'name')
  assert.equal(methods.setStatus({ id: 'cash', status: 'inactive' }).ok, false)
  assert.equal(methods.setStatus({ id: naranja.id, status: 'inactive' }).ok, true)
  const replacement = save('Naranja X', '0').data
  assert.equal(methods.setStatus({ id: naranja.id, status: 'active' }).ok, false)
  assert.equal(methods.setStatus({ id: replacement.id, status: 'deleted' }).ok, true)
  assert.equal(methods.setStatus({ id: naranja.id, status: 'active' }).ok, true)
  assert.equal(methods.list().some(row => row.id === replacement.id), false)
})

test('aplica recargo sobre cada parte del pago y conserva el porcentaje histórico', (t) => {
  const { db, sales, open, draft, cashService } = fixture(t)
  const methods = createPaymentMethods(db)
  const method = methods.save({ name: 'Naranja X', rate: '5' }).data
  open()
  const cart = draft('1')
  const payload = { operationKey: 'ticket-naranja-001', type: 'ticket', revision: cart.draft.revision, expectedTotal: 10000,
    payments: [{ method: 'cash', amount: '50' }, { method: method.id, amount: '50', expectedRate: 500 }] }
  assert.equal(sales.checkout({ ...payload, payments: [{ method: method.id, amount: '100', expectedRate: 1000 }] }).ok, false)
  const { sale } = sales.checkout(payload).data
  assert.deepEqual([sale.total, sale.surcharge, sale.paid, sale.balance], [10250, 250, 10250, 0])
  assert.deepEqual(sale.payments.map(({ methodName, rate, surcharge, amount }) => [methodName, rate, surcharge, amount]),
    [['Efectivo', 0, 0, 5000], ['Naranja X', 500, 250, 5250]])
  assert.equal(cashService.getCash().active.expected, 55000)
  assert.equal(cashService.getCash().movements.find(move => move.methodName === 'Naranja X').amount, 5250)
  assert.equal(methods.save({ id: method.id, name: 'Naranja renovada', rate: '10' }).ok, true)
  const next = draft('1')
  const recent = sales.checkout({ operationKey: 'ticket-naranja-002', type: 'ticket', revision: next.draft.revision, expectedTotal: 10000,
    payments: [{ method: method.id, amount: '100', expectedRate: 1000 }] }).data.sale
  assert.equal(recent.total, 11000)
  assert.equal(methods.setStatus({ id: method.id, status: 'deleted' }).ok, true)
  assert.deepEqual(sales.listSales().data.find(previous => previous.id === sale.id), sale)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('un recargo en el cobro posterior no resta capital de más ni cambia la venta original', (t) => {
  const { db, sales, open, draft } = fixture(t)
  const method = createPaymentMethods(db).save({ name: 'Decimal', rate: '1,5' }).data
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const period = { from: '2000-01-01', to: '2100-01-01' }
  open()
  const cart = draft('1')
  const sale = sales.checkout({ operationKey: 'deuda-decimal-001', type: 'debt', debtor: 'Temporal', revision: cart.draft.revision,
    expectedTotal: 10000, payments: [{ method: method.id, amount: '20' }] }).data.sale
  assert.deepEqual([sale.total, sale.balance], [10030, 8000])
  const partial = sales.payDebt({ operationKey: 'deuda-decimal-002', saleId: sale.id, payments: [{ method: method.id, amount: '40' }] }).data
  assert.deepEqual([partial.total, partial.paid, partial.balance], [10030, 6090, 4000])
  assert.equal(sales.listSales({ debtOnly: true }).data[0].balance, 4000)
  assert.equal(dashboard(period).data.summary.pendingDebt, 4000)
  const closed = sales.payDebt({ operationKey: 'deuda-decimal-003', saleId: sale.id, payments: [{ method: method.id, amount: '40' }] }).data
  assert.deepEqual([closed.total, closed.paid, closed.balance], [10030, 10150, 0])
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 0)
  assert.equal(dashboard(period).data.summary.received, 10150)
})

test('Caja separa el dinero disponible, los cobros por acreditar y el saldo de la sesión', (t) => {
  const { db, sales, cashService, draft } = fixture(t)
  assert.deepEqual(cashService.getCash().available, { physical: 0, virtual: 0, total: 0, unverifiedCardIncome: 0 })
  const first = cashService.openCash({ opening: '50' }).data
  const add = (sessionId, method, concept, amount, suffix) => cashService.addMovement({
    sessionId, method, concept, amount, note: 'Caja de prueba', operationKey: `caja-saldo-${suffix}`,
  })
  assert.equal(add(first.id, 'transfer', 'other_income', '70', 'virtual-antiguo').ok, true)
  assert.equal(cashService.closeCash({ sessionId: first.id, expected: 5000, counted: '48', note: 'Diferencia contada' }).ok, true)
  db.exec(`
    UPDATE cash_sessions SET opened_at = datetime('now', '-2 days'), closed_at = datetime('now', '-2 days');
    UPDATE cash_movements SET created_at = datetime('now', '-2 days');
  `)
  const prior = cashService.getCash()
  assert.deepEqual(prior.available, { physical: 4800, virtual: 7000, total: 11800, unverifiedCardIncome: 0 })
  assert.equal(prior.day.session, null)
  assert.equal(prior.day.rows.length, 0)

  const current = cashService.openCash({ opening: '40' }).data
  assert.equal(add(current.id, 'cash', 'expense', '10', 'egreso-fisico').ok, true)
  assert.equal(add(current.id, 'transfer', 'other_income', '5', 'ingreso-virtual').ok, true)
  const sell = (suffix, type, payments) => {
    const cart = draft('1')
    return sales.checkout({ type, debtor: 'Prueba', revision: cart.draft.revision, expectedTotal: 10000,
      payments, operationKey: `caja-venta-${suffix}` })
  }
  assert.equal(sell('transferencia', 'ticket', [{ method: 'transfer', amount: '100' }]).ok, true)
  assert.equal(sell('tarjeta', 'ticket', [{ method: 'card', amount: '100' }]).ok, true)
  const debt = sell('deuda-diferida', 'debt', []).data.sale
  assert.equal(sales.payDebt({ saleId: debt.id, operationKey: 'caja-cobro-deuda-01', payments: [{ method: 'cash', amount: '20' }] }).ok, true)

  const snapshot = cashService.getCash()
  assert.deepEqual(snapshot.available, { physical: 5000, virtual: 17500, total: 22500, unverifiedCardIncome: 10000 })
  const { opening, sales: received, debtPayments, otherIncome, expenses, expected } = snapshot.day.session
  assert.deepEqual([opening, received, debtPayments, otherIncome, expenses, expected], [4000, 20000, 2000, 500, 1000, 25500])
  assert.equal(snapshot.day.rows.length, 5)
  assert.equal(snapshot.active.expected, 5000)
  assert.equal(cashService.closeCash({ sessionId: current.id, expected: 5000, counted: '49', note: 'Diferencia contada' }).ok, true)
  const closed = cashService.getCash()
  assert.equal(closed.available.physical, 4900)
  assert.equal(closed.day.session.expected, 25500)
  assert.equal(closed.day.rows.length, 5)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cash_movements').get().count, 6)
})

test('pagina los movimientos de la jornada entre varias sesiones sin duplicarlos', (t) => {
  const { db, cashService } = fixture(t)
  const first = cashService.openCash({ opening: '0' }).data
  const insert = db.prepare(`INSERT INTO cash_movements (session_id, method, direction, concept, amount_cents)
    VALUES (?, 'transfer', 1, 'other_income', 100)`)
  for (let i = 0; i < 31; i++) insert.run(first.id)
  assert.equal(cashService.closeCash({ sessionId: first.id, expected: 0, counted: '0' }).ok, true)
  const second = cashService.openCash({ opening: '0' }).data
  for (let i = 0; i < 32; i++) insert.run(second.id)
  const { day, available } = cashService.getCash()
  assert.equal(day.session.otherIncome, 3200)
  assert.equal(available.virtual, 6300)
  assert.equal(day.rows.length, 60)
  assert.equal(day.hasMore, true)
  const rest = cashService.getDayMovements({ day: day.start, before: day.rows.at(-1).id }).data
  assert.equal(rest.hasMore, false)
  assert.equal(rest.rows.length, 3)
  assert.equal(new Set([...day.rows, ...rest.rows].map(row => row.id)).size, 63)
  assert.equal(cashService.getDayMovements({ day: '2000-01-01', before: 3 }).ok, false)
})

test('migrar una venta con recargo manual conserva su total y los pagos anteriores', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mydesk-metodos-'))
  let migrated
  t.after(() => {
    migrated?.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const filename = join(directory, 'payments.sqlite')
  const legacy = openDatabase(filename, 11)
  try {
    legacy.exec(`
      INSERT INTO cash_sessions (id, opening_cents) VALUES (1, 0);
      INSERT INTO cash_movements (id, session_id, method, direction, concept, amount_cents, note)
        VALUES (1, 1, 'transfer', 1, 'sale_payment', 10900, 'Comprobante anterior');
      INSERT INTO sales (id, operation_key, type, debtor, note, subtotal_cents, discount_cents, surcharge_cents, total_cents)
        VALUES (1, 'venta-manual-anterior', 'ticket', '', '', 10000, 0, 900, 10900);
      INSERT INTO sale_payment_batches (id, operation_key, sale_id, kind) VALUES (1, 'pago-manual-anterior', 1, 'initial');
      INSERT INTO sale_payments (id, batch_id, sale_id, cash_movement_id, method, amount_cents)
        VALUES (1, 1, 1, 1, 'transfer', 10900);
    `)
  } finally { legacy.close() }
  migrated = openDatabase(filename)
  const sales = createSalesService(migrated, createSalesRepository(migrated), createCashRepository(migrated), createInventoryRepository(migrated))
  const sale = sales.listSales().data[0]
  assert.deepEqual([sale.total, sale.surcharge, sale.paid, sale.balance], [10900, 900, 10900, 0])
  assert.deepEqual(sale.payments.map(payment => [payment.method, payment.surcharge, payment.amount]), [['transfer', 0, 10900]])
  assert.deepEqual(migrated.prepare('PRAGMA foreign_key_check').all(), [])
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
