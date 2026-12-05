const assert = require('node:assert/strict')
const test = require('node:test')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { openDatabase } = require('../database/database.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createCashService } = require('../services/cash-service.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')
const { createPaymentMethods } = require('../services/payment-methods.cjs')
const { createCapitalRepository, readCapital } = require('../services/business-capital.cjs')
const { localPeriod } = require('../utils/local-period.cjs')
const { fixturePdf, fixturePng } = require('./attachment-fixtures.cjs')

function fixture(t, initialized = true) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.prepare(`INSERT INTO business (id, name, category, theme, password_salt, password_hash, cash_initialized)
    VALUES (1, 'Prueba', 'Prueba', 'blue', zeroblob(16), zeroblob(64), ?)`).run(Number(initialized))
  const inventory = createInventoryRepository(db)
  const catalog = createInventoryService(inventory)
  const categoryId = catalog.saveCategory({ name: 'Temporal' }).item.id
  const product = catalog.saveProduct({
    categoryId, name: 'Prueba', sku: 'TEST', cost: '40', price: '100', stock: '10', minimumStock: '2',
  }).item
  const itemId = product.items[0].id
  const cash = createCashRepository(db)
  const cashService = createCashService(db, cash)
  if (initialized) createCapitalRepository(db).add({ physical: 50000, virtual: 0 })
  const sales = createSalesService(db, createSalesRepository(db), cash, inventory)
  const draft = (quantity, options = {}) => sales.saveCart({
    revision: sales.getRegister().draft.revision, lines: [{ itemId, quantity }], ...options,
  }).data
  const open = () => cashService.openCash({ opening: '500' })
  return { db, itemId, inventory, cashService, sales, draft, open }
}

test('Historial filtra fechas locales, cliente, ticket, estado y pago sin cargar los documentos', async (t) => {
  const { db, sales, draft, open, itemId } = fixture(t)
  open()
  db.prepare('UPDATE inventory_products SET brand = ?').run('Marca histórica')
  const cart = draft('1')
  const document = { name: 'factura.pdf', bytes: fixturePdf() }
  const args = { operationKey: 'historial-filtro-001', type: 'debt', debtor: 'Álvarez', revision: cart.draft.revision,
    expectedTotal: 10000, payments: [{ method: 'transfer', amount: '30' }], documents: [document] }
  assert.equal((await sales.checkout({ ...args, documents: [{ name: 'fallo.png', bytes: document.bytes }] })).ok, false)
  const sale = (await sales.checkout(args)).data.sale
  assert.equal((await sales.checkout(args)).data.sale.id, sale.id)
  assert.equal(sale.lines[0].brand, 'Marca histórica')
  assert.equal(sale.documents.length, 1)
  const day = { from: '2026-02-28', to: '2026-02-28' }
  db.prepare('UPDATE sales SET created_at = ? WHERE id = ?').run(localPeriod(day).start, sale.id)
  const query = { ...day, customer: 'alvarez', status: 'partial', method: 'transfer', ticket: String(sale.id) }
  const result = sales.history(query).data
  assert.equal(result.rows[0].id, sale.id)
  assert.equal(result.rows[0].documents, 1)
  assert.equal('lines' in result.rows[0], false)
  assert.deepEqual({ ...result.summary }, { count: 1, registered: 10000, outstanding: 7000, paid: 3000 })
  assert.equal(sales.history({ ...query, from: '2026-03-01', to: '2026-03-01' }).data.rows.length, 0)
  assert.equal(sales.history({ ...query, status: 'paid' }).data.rows.length, 0)
  assert.equal(sales.history({ ...query, from: '2026-03-01' }).ok, false)
  assert.equal(sales.history({ ...query, ticket: ` ${sale.id} ` }).data.rows[0].id, sale.id)
  for (const ticket of [[sale.id], false, '0', '1e1', '9007199254740992']) {
    assert.equal(sales.history({ ...query, ticket }).ok, false)
  }
  const png = { name: 'imagen.png', bytes: fixturePng() }
  const upload = { saleId: sale.id, operationKey: 'archivo-historia-01', documents: [png] }
  assert.equal((await sales.addDocuments(upload)).data.length, 2)
  assert.equal((await sales.addDocuments(upload)).data.length, 2)
  db.prepare('UPDATE inventory_items SET active = 0, deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(itemId)
  db.exec("UPDATE inventory_products SET brand = 'Marca nueva'")
  const historical = sales.getSale({ id: sale.id }).data
  assert.deepEqual(historical.lines[0], sale.lines[0])
  assert.equal(historical.total, sale.total)
  assert.deepEqual(sales.getDocument(historical.documents[1].id).data.bytes, new Uint8Array(png.bytes))
})

test('consulta un historial paginado con fechas inclusivas sin repetir tickets', (t) => {
  const { db, sales } = fixture(t)
  const dates = { from: '2026-02-28', to: '2026-03-01' }
  const { start, end } = localPeriod(dates)
  const insert = db.prepare(`INSERT INTO sales
    (operation_key, type, debtor, note, subtotal_cents, discount_cents, surcharge_cents, total_cents, created_at)
    VALUES (?, 'debt', 'Prueba', '', 100, 0, 0, 100, ?)`)
  for (let i = 0; i < 65; i++) insert.run('paginacion-' + i, start)
  insert.run('fuera-de-rango', end)
  const first = sales.history(dates).data
  const rest = sales.history({ ...dates, before: first.rows.at(-1).id }).data
  assert.equal(first.rows.length, 40)
  assert.equal(first.summary.count, 65)
  assert.equal(first.hasMore, true)
  assert.equal(rest.rows.length, 25)
  assert.equal(rest.hasMore, false)
  assert.equal(new Set([...first.rows, ...rest.rows].map(row => row.id)).size, 65)
})

test('los períodos rápidos conservan los límites del mes y usan días locales', async () => {
  const { presetPeriod } = await import('../../FRONTEND/MyDesk/src/utils/date-period.js')
  const now = new Date(2026, 0, 2, 18)
  assert.deepEqual(presetPeriod('today', now), { preset: 'today', from: '2026-01-02', to: '2026-01-02' })
  assert.deepEqual(presetPeriod('yesterday', now), { preset: 'yesterday', from: '2026-01-01', to: '2026-01-01' })
  assert.deepEqual(presetPeriod('week', now), { preset: 'week', from: '2025-12-27', to: '2026-01-02' })
  assert.deepEqual(presetPeriod('month', now), { preset: 'month', from: '2026-01-01', to: '2026-01-02' })
  assert.deepEqual(presetPeriod('previous', now), { preset: 'previous', from: '2025-12-01', to: '2025-12-31' })
})

test('los campos decimales del frontend distinguen cantidades válidas de borradores incompletos', async () => {
  const { parseDecimal } = await import('../../FRONTEND/MyDesk/src/validators/form-values.js')
  for (const value of ['', ' ', '1,', '1e2', '0x12', '1,2.3', '-1', '+1', 'NaN', 'Infinity', '10000000000', '1,001']) {
    assert.equal(parseDecimal(value, 2), null, value)
  }
  assert.equal(parseDecimal('0,00', 2), 0)
  assert.equal(parseDecimal(' 9999999999,99 ', 2), 999999999999)
  assert.equal(parseDecimal('1,001', 3), 1001)
  assert.equal(parseDecimal('1,1', 0), null)
  assert.equal(parseDecimal('-12,50', 2, { signed: true }), -1250)
  assert.throws(() => localPeriod({ from: '2026-02-29', to: '2026-02-29' }), /fechas válidas/)
  assert.throws(() => localPeriod({ from: '9999-12-31', to: '9999-12-31' }), /límites/)
})

test('valida adjuntos de pagos y documentos sin liquidar un ticket inválido', async (t) => {
  const { sales, draft, open, db, itemId, inventory } = fixture(t)
  open()
  const cart = draft('1', { note: '  Pedido de Zoé  ' })
  assert.equal(cart.draft.note, 'Pedido de Zoé')
  const payload = { operationKey: 'ticket-adjuntos-validados', revision: cart.draft.revision, type: 'ticket', expectedTotal: 10000 }
  const bytes = fixturePdf()
  const invalid = (await sales.checkout({ ...payload, payments: [{ method: 'cash', amount: '100', attachment: { name: 'pago.png', bytes } }] }))
  assert.match(invalid.message, /extensión/)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 0)
  assert.equal(sales.getRegister().draft.lines.length, 1)

  const saved = (await sales.checkout({ ...payload, payments: [{ method: 'cash', amount: '100', attachment: { name: 'CON.pdf', bytes } }],
    documents: [{ name: '../pedido.pdf', bytes }] }))
  assert.equal(saved.ok, true, saved.message)
  const { sale } = saved.data
  assert.equal(sales.getAttachment(sale.payments[0].id).data.name, 'comprobante.pdf')
  assert.equal(sale.documents[0].name, '_pedido.pdf')
})

test('capital inicial en centavos, aperturas independientes y consultas de Caja de solo lectura', async (t) => {
  const { db, cashService, open, sales, draft } = fixture(t, false)
  assert.deepEqual(readCapital({ capitalMode: 'zero' }).data, { physical: 0, virtual: 0 })
  assert.deepEqual(readCapital({ capitalMode: 'existing', capitalCash: '0', capitalVirtual: '1,15' }).data, { physical: 0, virtual: 115 })
  assert.deepEqual(readCapital({ capitalMode: 'existing', capitalCash: '4,25', capitalVirtual: '0' }).data, { physical: 425, virtual: 0 })
  assert.equal(readCapital({ capitalMode: 'existing', capitalCash: '-2', capitalVirtual: '0' }).ok, false)
  assert.equal(readCapital({ capitalMode: 'existing', capitalCash: '0', capitalVirtual: 'x' }).ok, false)
  assert.equal(cashService.getCash().initialized, false)
  assert.equal(open().ok, false)
  assert.match(cashService.addMovement({}).message, /capital inicial/)
  assert.match(cashService.closeCash({}).message, /capital inicial/)
  const cart = draft('1')
  assert.equal(sales.getRegister().cashInitialized, false)
  const blockedSale = (await sales.checkout({ operationKey: 'venta-sin-capital-01', type: 'debt',
    debtor: 'Temporal', revision: cart.draft.revision, expectedTotal: 10000 }))
  assert.match(blockedSale.message, /capital inicial/)
  assert.match((await sales.payDebt({ operationKey: 'cobro-sin-capital-01', saleId: 1 })).message, /capital inicial/)
  const capital = createCapitalRepository(db)
  const input = { capitalMode: 'existing', capitalCash: '450,13', capitalVirtual: '800,87' }
  assert.equal(cashService.initializeCapital({ ...input, capitalCash: '-1' }).field, 'capitalCash')
  db.exec("CREATE TEMP TRIGGER fail_init BEFORE UPDATE OF cash_initialized ON business BEGIN SELECT RAISE(ABORT, 'fallo de estado'); END")
  assert.throws(() => cashService.initializeCapital(input), /fallo de estado/)
  assert.equal(capital.get(), undefined)
  assert.equal(cashService.getCash().initialized, false)
  db.exec('DROP TRIGGER fail_init')
  const recorded = cashService.initializeCapital(input).data
  assert.deepEqual(cashService.initializeCapital({ capitalMode: 'zero' }).data, recorded)
  assert.equal(cashService.getCash().initialized, true)
  assert.equal(sales.getRegister().cashInitialized, true)
  assert.throws(() => capital.add({ physical: 1, virtual: 1 }), /UNIQUE/)
  const before = cashService.getCash().available
  assert.deepEqual(before, { physical: 45013, virtual: 80087, total: 125100, unverifiedCardIncome: 0 })
  assert.equal(open().ok, false)
  const session = cashService.openCash({ opening: '400' }).data
  assert.deepEqual(cashService.getCash().available, before)
  const history = cashService.getPeriod({ from: '2020-01-01', to: '2020-01-31' }).data
  assert.equal(history.rows.length, 0)
  assert.equal(history.sessions.length, 0)
  assert.equal(history.flows.sales, 0)
  assert.equal(cashService.getCash().active.id, session.id)
  assert.equal(cashService.closeCash({ sessionId: session.id, expected: 40000, counted: '400' }).ok, true)
  assert.deepEqual(cashService.getCash().available, before)
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const { summary } = dashboard({ from: '2000-01-01', to: '2100-01-01' }).data
  assert.equal(summary.sales + summary.received + summary.gross, 0)
})

test('configurar Caja desde cero o con un solo importe registra una única operación', (t) => {
  for (const [input, expected] of [
    [{ capitalMode: 'zero' }, [0, 0]],
    [{ capitalMode: 'existing', capitalCash: '12,34' }, [1234, 0]],
    [{ capitalMode: 'existing', capitalCash: '', capitalVirtual: '23,45' }, [0, 2345]],
  ]) {
    const { db, cashService } = fixture(t, false)
    assert.equal(cashService.initializeCapital({}).ok, false)
    assert.equal(cashService.getCash().initialized, false)
    assert.equal(cashService.initializeCapital(input).ok, true)
    const snapshot = cashService.getCash()
    assert.equal(snapshot.initialized, true)
    assert.deepEqual([snapshot.available.physical, snapshot.available.virtual], expected)
    assert.equal(snapshot.active, null)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM business_capital').get().count, 1)
  }
})

test('la migración reconoce capital previo y actividad sin reinicializar los saldos', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mydesk-capital-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const histories = [
    ["INSERT INTO business_capital (business_id, cash_cents, virtual_cents) VALUES (1, 0, 0)", true, 0, 0, true],
    ["INSERT INTO business_capital (business_id, cash_cents, virtual_cents) VALUES (1, 725, 360)", true, 725, 360, true],
    ["INSERT INTO cash_sessions (id, opening_cents) VALUES (1, 900)", true, 900, 0, false],
    ["INSERT INTO sales (operation_key,type,debtor,note,subtotal_cents,discount_cents,surcharge_cents,total_cents) VALUES ('previo','debt','Prueba','',100,0,0,100)", true, 0, 0, false],
    ['', false, 0, 0, false],
  ]
  for (const [index, [sql, initialized, physical, virtual, hasCapital]] of histories.entries()) {
    const filename = join(dir, `capital-${index}.sqlite`)
    const previous = openDatabase(filename, 13)
    try {
      previous.exec(`INSERT INTO business (id, name, category, theme, password_salt, password_hash)
        VALUES (1, 'Prueba', 'Prueba', 'blue', zeroblob(16), zeroblob(64))`)
      if (sql) previous.exec(sql)
    } finally { previous.close() }
    const latest = openDatabase(filename)
    try {
      const cash = createCashService(latest, createCashRepository(latest))
      const snapshot = cash.getCash()
      assert.equal(snapshot.initialized, initialized)
      assert.deepEqual([snapshot.available.physical, snapshot.available.virtual], [physical, virtual])
      assert.equal(Boolean(snapshot.capital), hasCapital)
      if (initialized) {
        assert.equal(cash.initializeCapital({ capitalMode: 'existing', capitalVirtual: '50' }).ok, true)
        const after = cash.getCash()
        assert.deepEqual(after.available, snapshot.available)
        assert.deepEqual(after.active, snapshot.active)
        assert.deepEqual(after.capital, snapshot.capital)
      }
      assert.deepEqual(latest.prepare('PRAGMA foreign_key_check').all(), [])
    } finally { latest.close() }
  }
})

test('bloquea stock insuficiente y confirma atomicamente un ticket mixto, incluso ante reintento', async (t) => {
  const { db, sales, open, draft, inventory, itemId, cashService } = fixture(t)
  assert.equal(open().ok, true)
  assert.equal(open().ok, false)
  let cart = draft('12')
  const key = 'ticket-00000000001'
  assert.match((await sales.checkout({ operationKey: key, type: 'ticket', revision: cart.draft.revision, expectedTotal: cart.totals.total,
    payments: [{ method: 'cash', amount: '1200' }] })).message, /Stock insuficiente/)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  cart = draft('2', { discountMode: 'percent', discount: '10', surchargeMode: 'fixed', surcharge: '5' })
  const payload = { operationKey: key, type: 'ticket', revision: cart.draft.revision, expectedTotal: 18000,
    payments: [{ method: 'cash', amount: '80' }, { method: 'transfer', amount: '100' }] }
  db.exec("CREATE TEMP TRIGGER fail_payment BEFORE INSERT ON sale_payments BEGIN SELECT RAISE(ABORT, 'forced failure'); END")
  await assert.rejects(async () => (await sales.checkout(payload)), /forced failure/)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  assert.equal(sales.getRegister().draft.revision, cart.draft.revision)
  assert.deepEqual(cashService.getCash().active.totals, [])
  db.exec('DROP TRIGGER fail_payment')
  const { sale } = (await sales.checkout(payload)).data
  assert.deepEqual([sale.subtotal, sale.total, sale.discount, sale.surcharge, sale.lines[0].cost], [20000, 18000, 2000, 0, 4000])
  assert.equal((await sales.checkout(payload)).data.sale.id, sale.id)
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

test('aplica recargo sobre cada parte del pago y conserva el porcentaje histórico', async (t) => {
  const { db, sales, open, draft, cashService } = fixture(t)
  const methods = createPaymentMethods(db)
  const method = methods.save({ name: 'Naranja X', rate: '5' }).data
  open()
  const cart = draft('1')
  const payload = { operationKey: 'ticket-naranja-001', type: 'ticket', revision: cart.draft.revision, expectedTotal: 10000,
    payments: [{ method: 'cash', amount: '50' }, { method: method.id, amount: '50', expectedRate: 500 }] }
  assert.equal((await sales.checkout({ ...payload, payments: [{ method: method.id, amount: '100', expectedRate: 1000 }] })).ok, false)
  const { sale } = (await sales.checkout(payload)).data
  assert.deepEqual([sale.total, sale.surcharge, sale.paid, sale.balance], [10250, 250, 10250, 0])
  assert.deepEqual(sale.payments.map(({ methodName, rate, surcharge, amount }) => [methodName, rate, surcharge, amount]),
    [['Efectivo', 0, 0, 5000], ['Naranja X', 500, 250, 5250]])
  assert.equal(cashService.getCash().active.expected, 55000)
  assert.equal(cashService.getCash().movements.find(move => move.methodName === 'Naranja X').amount, 5250)
  assert.equal(methods.save({ id: method.id, name: 'Naranja renovada', rate: '10' }).ok, true)
  const next = draft('1')
  const recent = (await sales.checkout({ operationKey: 'ticket-naranja-002', type: 'ticket', revision: next.draft.revision, expectedTotal: 10000,
    payments: [{ method: method.id, amount: '100', expectedRate: 1000 }] })).data.sale
  assert.equal(recent.total, 11000)
  assert.equal(methods.setStatus({ id: method.id, status: 'deleted' }).ok, true)
  assert.deepEqual(sales.listSales().data.find(previous => previous.id === sale.id), sale)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('un recargo en el cobro posterior no resta capital de más ni cambia la venta original', async (t) => {
  const { db, sales, open, draft } = fixture(t)
  const method = createPaymentMethods(db).save({ name: 'Decimal', rate: '1,5' }).data
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const period = { from: '2000-01-01', to: '2100-01-01' }
  open()
  const cart = draft('1')
  const sale = (await sales.checkout({ operationKey: 'deuda-decimal-001', type: 'debt', debtor: 'Temporal', revision: cart.draft.revision,
    expectedTotal: 10000, payments: [{ method: method.id, amount: '20' }] })).data.sale
  assert.deepEqual([sale.total, sale.balance], [10030, 8000])
  const partial = (await sales.payDebt({ operationKey: 'deuda-decimal-002', saleId: sale.id, payments: [{ method: method.id, amount: '40' }] })).data
  assert.deepEqual([partial.total, partial.paid, partial.balance], [10030, 6090, 4000])
  assert.equal(sales.listSales({ debtOnly: true }).data[0].balance, 4000)
  assert.equal(dashboard(period).data.summary.pendingDebt, 4000)
  const closed = (await sales.payDebt({ operationKey: 'deuda-decimal-003', saleId: sale.id, payments: [{ method: method.id, amount: '40' }] })).data
  assert.deepEqual([closed.total, closed.paid, closed.balance], [10030, 10150, 0])
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 0)
  assert.equal(dashboard(period).data.summary.received, 10150)
})

test('Caja separa el dinero disponible, los cobros por acreditar y el saldo de la sesión', async (t) => {
  const { db, sales, cashService, draft } = fixture(t)
  db.exec('UPDATE business_capital SET cash_cents = 5000')
  assert.deepEqual(cashService.getCash().available, { physical: 5000, virtual: 0, total: 5000, unverifiedCardIncome: 0 })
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
  const sell = async (suffix, type, payments) => {
    const cart = draft('1')
    return (await sales.checkout({ type, debtor: 'Prueba', revision: cart.draft.revision, expectedTotal: 10000,
      payments, operationKey: `caja-venta-${suffix}` }))
  }
  assert.equal((await sell('transferencia', 'ticket', [{ method: 'transfer', amount: '100' }])).ok, true)
  assert.equal((await sell('tarjeta', 'ticket', [{ method: 'card', amount: '100' }])).ok, true)
  const debt = (await sell('deuda-diferida', 'debt', [])).data.sale
  assert.equal((await sales.payDebt({ saleId: debt.id, operationKey: 'caja-cobro-deuda-01', payments: [{ method: 'cash', amount: '20' }] })).ok, true)

  const snapshot = cashService.getCash()
  assert.deepEqual(snapshot.available, { physical: 5800, virtual: 17500, total: 23300, unverifiedCardIncome: 10000 })
  const { opening, sales: received, debtPayments, otherIncome, expenses, expected } = snapshot.day.session
  assert.deepEqual([opening, received, debtPayments, otherIncome, expenses, expected], [4000, 20000, 2000, 500, 1000, 25500])
  assert.equal(snapshot.day.rows.length, 5)
  assert.equal(snapshot.active.expected, 5000)
  assert.equal(cashService.closeCash({ sessionId: current.id, expected: 5000, counted: '49', note: 'Diferencia contada' }).ok, true)
  const closed = cashService.getCash()
  assert.equal(closed.available.physical, 5700)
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

test('registra deuda sin caja, cobra una sola vez y anula conservando registros', async (t) => {
  const { db, sales, open, draft, inventory, itemId, cashService } = fixture(t)
  const cart = draft('2')
  const sale = (await sales.checkout({ operationKey: 'deuda-00000000001', type: 'debt', debtor: 'Temporal',
    revision: cart.draft.revision, expectedTotal: 20000, payments: [] })).data.sale
  const payload = {
    saleId: sale.id, operationKey: 'deuda-pago-00000000001', payments: [{ method: 'transfer', amount: '80',
      attachment: { name: 'prueba.pdf', bytes: fixturePdf() } }],
  }
  assert.equal(sale.balance, 20000)
  assert.equal((await sales.payDebt(payload)).ok, false)
  open()
  const paid = (await sales.payDebt(payload)).data
  assert.equal(paid.balance, 12000)
  assert.equal(sales.getAttachment(paid.payments[0].id).data.name, 'prueba.pdf')
  assert.equal((await sales.payDebt(payload)).data.paid, 8000)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
  assert.equal(cashService.getCash().active.expected, 50000)
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 1)
  assert.equal(sales.cancelSale({ saleId: sale.id, reason: '' }).ok, false)
  const canceled = sales.cancelSale({ saleId: sale.id, reason: 'Anulación de prueba' }).data
  assert.equal(canceled.settlementPending, 1)
  assert.equal(canceled.balanceAtCancellation, 12000)
  assert.equal(canceled.balance, 0)
  assert.equal(sales.listSales({ debtOnly: true }).data.length, 0)
  assert.equal((await sales.payDebt({ ...payload, operationKey: 'deuda-pago-00000000002' })).ok, false)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 1)
  assert.equal(inventory.findItem(itemId).stockUnits, 10000)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('arqueo conserva movimientos y Dashboard separa ventas válidas, costos históricos y cobros', async (t) => {
  const { db, sales, open, draft, cashService, inventory, itemId } = fixture(t)
  const active = open().data
  const movement = { sessionId: active.id, operationKey: 'movimiento-00000000001',
    method: 'cash', concept: 'withdrawal', amount: '35', note: 'Retiro de prueba' }
  assert.equal(cashService.addMovement(movement).data, cashService.addMovement(movement).data)
  let cart = draft('1')
  const { sale: ticket } = (await sales.checkout({ operationKey: 'ticket-00000000003', type: 'ticket',
    revision: cart.draft.revision, expectedTotal: 10000, payments: [{ method: 'cash', amount: '100' }] })).data
  cart = draft('2')
  const { sale: debt } = (await sales.checkout({ operationKey: 'deuda-00000000003', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: 20000, payments: [] })).data
  assert.equal((await sales.payDebt({ saleId: debt.id, operationKey: 'cobro-00000000003', payments: [{ method: 'card', amount: '20' }] })).ok, true)
  assert.equal(sales.cancelSale({ saleId: ticket.id, reason: 'Prueba' }).ok, true)
  db.prepare('UPDATE inventory_items SET cost_cents = 8500, minimum_units = stock_units, cost_updated_at = NULL WHERE id = ?').run(itemId)
  assert.equal(inventory.findItem(itemId).stockUnits, 8000)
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
