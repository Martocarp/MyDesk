const assert = require('node:assert/strict')
const { test } = require('node:test')
const { mkdtempSync, mkdirSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { openDatabase, schemaVersion } = require('../database/database.cjs')
const { createPurchasesRepository } = require('../repositories/purchases-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createCombosRepository } = require('../repositories/combos-repository.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createCombosService } = require('../services/combos-service.cjs')
const { createCashService } = require('../services/cash-service.cjs')
const { createPurchasesService } = require('../services/purchases-service.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')
const { createPaymentMethods } = require('../services/payment-methods.cjs')
const { writeManualBackup, stageRestore, applyRestore } = require('../services/backups.cjs')
const { purchaseDocument } = require('../utils/purchase-document.cjs')

const period = { from: '2000-01-01', to: '2100-01-01' }
const ok = result => { assert.equal(result.ok, true, result.message); return result.data ?? result.item }
const change = (order, key) => ({ id: order.id, revision: order.revision, operationKey: `purchase-test-${key}` })
const payment = (method, amount) => ({ method, amount })

function connect(db) {
  const inventory = createInventoryRepository(db)
  const cashRepository = createCashRepository(db)
  return { inventory, products: createInventoryService(inventory), cash: createCashService(db, cashRepository),
    purchases: createPurchasesService(db, createPurchasesRepository(db), inventory, createCombosRepository(db), cashRepository),
    combos: createCombosService(db, inventory) }
}

function setup(db) {
  db.exec(`INSERT INTO business (id, name, category, theme, password_salt, password_hash)
    VALUES (1, 'Comercio <QA>', 'Prueba', 'violet', zeroblob(16), zeroblob(64))`)
  const app = connect(db)
  const { products, cash, purchases } = app
  const supplier = ok(purchases.saveSupplier({ name: 'Proveedor <QA>', email: 'qa@example.test', taxId: '30-12345678-1' }))
  const categoryId = ok(products.saveCategory({ name: 'Prueba' })).id
  function make(name, stock, cost, measureId = 1) {
    return ok(products.saveProduct({ name, sku: name, brand: 'Marca QA', stock, cost, categoryId, price: '40000', minimumStock: '0', measureId })).items[0].id
  }
  const a = make('A', '10', '18000')
  const b = make('B', '0', '50000')
  ok(cash.initializeCapital({ capitalMode: 'existing', capitalCash: '200000', capitalVirtual: '350000' }))
  const initial = { supplierId: supplier.id, operationKey: 'purchase-test-create', paymentStatus: 'pending',
    note: 'Entregar el lunes', lines: [{ itemId: a, quantity: '10', unitCost: '20000' }, { itemId: b, quantity: '1', unitCost: '50000' }] }
  return { db, ...app, initial, supplier, a, b, make }
}

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  return setup(db)
}

test('registra deuda, recepciones parciales y envío separado con costo ponderado y sin cambiar precios', t => {
  const { db, initial, purchases, cash, inventory, combos, a, b } = fixture(t)
  const combo = ok(combos.save({ name: 'Dos A', discountMode: 'percent', discount: '10', components: [{ itemId: a, quantity: '2' }] }))
  assert.equal(purchases.saveOrder({ ...initial, lines: [{ itemId: combo.id, quantity: '1', unitCost: '1' }] }).ok, false)
  let order = ok(purchases.saveOrder(initial))
  assert.equal(ok(purchases.saveOrder(initial)).id, order.id)
  assert.deepEqual([order.status, order.financial, order.balance], ['pending', 'pending', 25000000])
  assert.equal(purchases.suppliers()[0].balance, 25000000)
  assert.equal(inventory.findItem(a).stockUnits, 10000)
  assert.equal(cash.getCash().available.total, 55000000)

  const request = { ...change(order, 'receive-first'), shipping: '20000', paymentStatus: 'paid', payments: [payment('cash', '20000')],
    lines: [{ itemId: a, quantity: '10' }, { itemId: b, quantity: '1' }] }
  assert.match(purchases.receive(request).message, /Abrí Caja/)
  assert.equal(inventory.findItem(a).stockUnits, 10000)
  assert.equal(ok(purchases.detail({ id: order.id })).receipts.length, 0)
  const partial = { ...request, paymentStatus: 'pending', lines: [{ itemId: a, quantity: '10' }] }
  order = ok(purchases.receive(partial))
  assert.deepEqual([order.status, order.received, order.shippingDue], ['partial', 10000, 2000000])
  assert.equal(ok(purchases.receive(partial)).receipts.length, 1)
  assert.equal(purchases.receive({ ...partial, shipping: '0' }).ok, false)
  assert.equal(purchases.orders(null).ok, false)
  assert.equal(purchases.saveOrder({ ...initial, ...change(order, 'edit-after-receipt') }).ok, false)
  assert.equal(purchases.receive({ ...change(order, 'oversold-receipt'), shipping: '0', lines: [{ itemId: b, quantity: '2' }] }).ok, false)
  order = ok(purchases.receive({ ...change(order, 'receive-final'), shipping: '0', lines: [{ itemId: b, quantity: '1' }] }))
  assert.deepEqual([order.status, order.received, order.receipts.length], ['received', 11000, 2])
  assert.deepEqual([inventory.findItem(a).stockUnits, inventory.findItem(a).costCents, inventory.findItem(a).priceCents], [20000, 2000000, 4000000])
  assert.deepEqual([combos.get(combo.id).price, combos.get(combo.id).cost, combos.get(combo.id).available], [7200000, 4000000, 10])

  ok(cash.openCash({ opening: '200000' }))
  const method = ok(createPaymentMethods(db).save({ name: 'Transferencia QR', rate: '25' }))
  assert.equal(purchases.settle({ ...change(order, 'bad-partial'), kind: 'payment', payments: [payment('cash', '1')] }).ok, false)
  assert.match(purchases.settle({ ...change(order, 'bad-origin'), kind: 'payment', payments: [payment('cash', '250000')] }).message, /insuficiente/)
  order = ok(purchases.settle({ ...change(order, 'payment-mixed'), kind: 'payment', payments: [payment('cash', '150000'), payment(method.id, '100000')] }))
  assert.deepEqual([order.financial, order.paid, order.shippingDue], ['paid', 25000000, 2000000])
  const shippingPayment = { ...change(order, 'payment-shipping'), kind: 'shipping', receiptId: order.receipts[0].id, payments: [payment('transfer', '20000')] }
  order = ok(purchases.settle(shippingPayment))
  assert.equal(ok(purchases.settle(shippingPayment)).payments.length, 3)
  assert.deepEqual([purchases.suppliers()[0].balance, cash.getCash().available.total, cash.getCash().active.expected], [0, 28000000, 5000000])
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  assert.deepEqual([ok(dashboard(period)).summary.sales, ok(dashboard(period)).summary.cost], [0, 0])
})

test('prorratea el envío por valor y usa cantidades para mercadería gratuita', t => {
  const { purchases, cash, inventory, initial, a, b, make } = fixture(t)
  ok(cash.openCash({ opening: '200000' }))
  let order = ok(purchases.saveOrder({ ...initial, paymentStatus: 'paid', payments: [payment('transfer', '250000')] }))
  assert.equal(inventory.findItem(a).stockUnits, 10000)
  order = ok(purchases.receive({ ...change(order, 'proportional'), shipping: '20000', paymentStatus: 'paid', payments: [payment('cash', '20000')],
    lines: [{ itemId: a, quantity: '10' }, { itemId: b, quantity: '1' }] }))
  assert.deepEqual(order.receipts[0].lines.map(row => row.shipping), [1600000, 400000])
  assert.deepEqual([inventory.findItem(a).costCents, inventory.findItem(b).costCents], [1980000, 5400000])
  const freeA = make('Gratis A', '0', '0', 2)
  const freeB = make('Gratis B', '0', '0', 2)
  const lines = [{ itemId: freeA, quantity: '1,5', unitCost: '0' }, { itemId: freeB, quantity: '2,5', unitCost: '0' }]
  const free = ok(purchases.saveOrder({ ...initial, operationKey: 'purchase-test-free', lines }))
  const receipt = ok(purchases.receive({ ...change(free, 'free-shares'), lines, shipping: '0,03', paymentStatus: 'pending' })).receipts[0]
  assert.deepEqual(receipt.lines.map(row => row.shipping), [1, 2])
  assert.equal(receipt.due, 3)
})

test('conserva historial de costo y proveedor, y regulariza edición, cancelación y reintegro', t => {
  const { purchases, cash, initial, supplier, inventory, a } = fixture(t)
  ok(cash.openCash({ opening: '200000' }))
  const base = { ...initial, lines: [initial.lines[0]], paymentStatus: 'paid', payments: [payment('cash', '200000')] }
  let order = ok(purchases.saveOrder(base))
  assert.equal(purchases.saveSupplier({ ...supplier, name: 'Renovado', email: 'no-es-email' }).ok, false)
  const renamed = ok(purchases.saveSupplier({ ...supplier, name: 'Renovado' }))
  ok(purchases.setSupplierActive({ ...renamed, active: false }))
  const inactive = purchases.suppliers()[0]
  ok(purchases.setSupplierActive({ ...inactive, active: true }))
  ok(purchases.deleteSupplier(purchases.suppliers()[0]))
  const extra = { ...initial, operationKey: 'purchase-test-deleted' }
  assert.equal(purchases.saveOrder(extra).ok, false)
  order = ok(purchases.saveOrder({ ...base, ...change(order, 'down'), lines: [{ ...base.lines[0], quantity: '7' }] }))
  assert.deepEqual([order.paid, order.total, order.refund], [20000000, 14000000, 6000000])
  assert.equal(order.supplier.name, 'Proveedor <QA>')
  assert.deepEqual(order.events.map(event => event.snapshot.lines[0].quantity), [10000, 7000])
  order = ok(purchases.receive({ ...change(order, 'incomplete'), shipping: '0', lines: [{ itemId: a, quantity: '3' }] }))
  assert.equal(purchases.cancel({ ...change(order, 'missing-reason'), reason: '   ' }).ok, false)
  order = ok(purchases.cancel({ ...change(order, 'close-incomplete'), reason: 'Proveedor sin disponibilidad' }))
  assert.deepEqual([order.status, order.financial, order.total, order.refund, order.lines[0].canceled], ['received', 'refund', 6000000, 14000000, 4000])
  assert.equal(inventory.findItem(a).stockUnits, 13000)
  assert.equal(cash.getCash().available.physical, 0)
  const refund = { ...change(order, 'real-refund'), kind: 'refund', payments: [payment('transfer', '140000')] }
  order = ok(purchases.settle(refund))
  assert.equal(ok(purchases.settle(refund)).payments.length, 2)
  assert.equal(order.refund, 0)
  assert.equal(cash.getCash().available.virtual, 49000000)
  const pdf = purchaseDocument(ok(purchases.document({ id: order.id })))
  assert.match(pdf, /Proveedor &lt;QA&gt;/)
  assert.match(pdf, /Marca QA/)
  assert.doesNotMatch(pdf, /140000|20000|unitCost|Pendiente de pago/i)
  assert.equal(ok(purchases.orders({ ...period, query: '#1', status: 'received', financial: 'paid' })).rows.length, 1)
})

test('anula pedidos sin mercadería, traslada fondos efectivos y conserva el total y los flujos comerciales', t => {
  const { purchases, cash, initial, db } = fixture(t)
  let order = ok(purchases.saveOrder(initial))
  order = ok(purchases.cancel({ ...change(order, 'unpaid-cancel'), reason: 'Duplicado de papel' }))
  assert.deepEqual([order.status, order.balance, order.refund], ['canceled', 0, 0])
  const session = ok(cash.openCash({ opening: '150000' }))
  const paid = ok(purchases.saveOrder({ ...initial, operationKey: 'purchase-test-paid-create', paymentStatus: 'paid', payments: [payment('transfer', '250000')] }))
  const canceled = ok(purchases.cancel({ ...change(paid, 'paid-cancel'), reason: 'Proveedor canceló' }))
  assert.deepEqual([canceled.status, canceled.refund, canceled.payments.length], ['canceled', 25000000, 1])
  const first = { operationKey: 'transfer-fixture-one', sessionId: session.id, from: 'cash', amount: '50000' }
  const get = () => cash.getCash()
  const initialTotal = get().available.total
  assert.equal(ok(cash.transfer(first)), ok(cash.transfer(first)))
  assert.deepEqual([get().available.virtual, get().available.physical, get().available.total, get().active.expected, get().day.session.expected],
    [15000000, 15000000, initialTotal, 10000000, -10000000])
  assert.deepEqual([get().day.session.sales, get().day.session.otherIncome, get().day.session.expenses], [0, 0, 25000000])
  assert.match(cash.transfer({ ...first, operationKey: 'transfer-over-cash', amount: '100000,01' }).message, /insuficiente/)
  assert.equal(cash.transfer({ ...first, operationKey: 'transfer-invalid-value', amount: '-1' }).ok, false)
  ok(cash.addMovement({ operationKey: 'transfer-unverified-card', sessionId: session.id, concept: 'other_income', method: 'card', amount: '50000', note: 'QA' }))
  assert.match(cash.transfer({ ...first, operationKey: 'transfer-over-bank', from: 'transfer', amount: '150000,01' }).message, /insuficiente/)
  db.exec(`CREATE TEMP TRIGGER qa_reject_transfer BEFORE INSERT ON cash_movements
    WHEN NEW.concept = 'internal_transfer' AND NEW.method = 'transfer' BEGIN SELECT RAISE(ABORT, 'falla de prueba'); END`)
  assert.throws(() => cash.transfer({ ...first, operationKey: 'transfer-withdraw-two', from: 'transfer', amount: '12345,67' }), /falla de prueba/)
  assert.equal(get().available.total, initialTotal)
  assert.equal(ok(cash.listTransfers(period)).rows.length, 1)
  db.exec('DROP TRIGGER qa_reject_transfer')
  ok(cash.transfer({ ...first, operationKey: 'transfer-withdraw-two', from: 'transfer', amount: '12345,67' }))
  assert.equal(get().available.total, initialTotal)
  assert.equal(ok(cash.listTransfers(period)).rows.length, 2)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM cash_movements WHERE concept = 'internal_transfer'").get().n, 4)
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  assert.equal(ok(dashboard(period)).income.reduce((sum, row) => sum + row.amount, 0), 5000000)
})

test('migra de v15 y restaura una copia con recepciones y pagos vinculados', t => {
  const base = mkdtempSync(join(tmpdir(), 'mydesk-purchase-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const profile = join(base, 'profile')
  const repository = join(base, 'repository')
  mkdirSync(repository)
  const file = join(profile, 'mydesk.sqlite')
  const snapshot = join(base, 'phase-six.sqlite')
  openDatabase(file, 15).close()
  const db = openDatabase(file)
  let order
  try {
    const { purchases, cash, initial, a } = setup(db)
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, schemaVersion)
    ok(cash.openCash({ opening: '200000' }))
    const pending = ok(purchases.saveOrder({ ...initial, paymentStatus: 'paid', payments: [payment('transfer', '250000')] }))
    order = ok(purchases.receive({ ...change(pending, 'backup-receipt'), shipping: '120', paymentStatus: 'paid', payments: [payment('cash', '120')],
      lines: [{ itemId: a, quantity: '3' }] }))
    writeManualBackup(db, profile, repository, snapshot)
    ok(purchases.cancel({ ...change(order, 'after-backup'), reason: 'Cambios posteriores' }))
    stageRestore(profile, snapshot)
  } finally { db.close() }
  applyRestore(file)
  const restored = openDatabase(file)
  try {
    assert.deepEqual(ok(connect(restored).purchases.detail({ id: order.id })), order)
    assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(), [])
  } finally { restored.close() }
})
