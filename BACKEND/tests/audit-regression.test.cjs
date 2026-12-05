const assert = require('node:assert/strict')
const { test } = require('node:test')
const { mkdtempSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { openDatabase } = require('../database/database.cjs')
const { createCashService } = require('../services/cash-service.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')
const { stageRestore } = require('../services/backups.cjs')
const { createLoginAttempts } = require('../security/login-attempts.cjs')
const { validAttachment } = require('../validators/attachment.cjs')
const { validatePdfs } = require('../validators/pdf.cjs')
const { fixturePdf, fixturePng } = require('./attachment-fixtures.cjs')
const createQpdf = require('@soulehshaikh99/qpdf-wasm')

const createBusiness = db => db.exec(`INSERT INTO business (id, name, category, theme, password_salt, password_hash)
  VALUES (1, 'Prueba', 'Prueba', 'blue', zeroblob(16), zeroblob(64))`)
const tempfile = () => join(mkdtempSync(join(tmpdir(), 'mydesk-audit-regression-')), 'test.sqlite')
const cashFor = db => createCashService(db, createCashRepository(db))

test('Caja valida el efectivo del negocio, la sesión y el origen virtual dentro de la escritura', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  createBusiness(db)
  const cash = cashFor(db)
  assert.equal(cash.initializeCapital({ capitalMode: 'existing', capitalCash: '100', capitalVirtual: '10' }).ok, true)
  assert.equal(cash.openCash({ opening: '500' }).ok, false)
  const { id } = cash.openCash({ opening: '50' }).data
  const out = (method, amount) => cash.addMovement({ sessionId: id, concept: 'expense', method, amount, note: 'Prueba',
    operationKey: 'retiro-no-excede-caja' })
  assert.equal(out('cash', '150').ok, false)
  assert.equal(out('cash', '60').ok, false)
  assert.equal(out('transfer', '11').ok, false)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 0)
  assert.equal(cash.closeCash({ sessionId: id, expected: 5000, counted: '50' }).ok, true)
  assert.deepEqual(cash.getCash().available, { physical: 10000, virtual: 1000, total: 11000, unverifiedCardIncome: 0 })
})

test('la base v16 conserva el conteo de cierre, el cajón activo y su efectivo después de reabrir', () => {
  const file = tempfile()
  let db = openDatabase(file, 16)
  createBusiness(db)
  db.exec(`UPDATE business SET cash_initialized = 1;
    INSERT INTO cash_sessions (id, opening_cents, closed_at, expected_cents, counted_cents) VALUES (1, 50000, CURRENT_TIMESTAMP, 50000, 50000);
    INSERT INTO cash_sessions (id, opening_cents) VALUES (2, 5000);
    INSERT INTO cash_movements (session_id, method, direction, concept, amount_cents) VALUES (2, 'cash', 1, 'other_income', 200)`)
  db.close()
  db = openDatabase(file)
  try {
    const cash = cashFor(db)
    assert.equal(cash.getCash().available.physical, 50200)
    assert.equal(cash.getCash().active.expected, 5200)
    assert.equal(cash.closeCash({ sessionId: 2, expected: 5200, counted: '52' }).ok, true)
  } finally { db.close() }
  db = openDatabase(file)
  try {
    assert.equal(cashFor(db).openCash({ opening: '50' }).ok, true)
    assert.equal(cashFor(db).getCash().available.physical, 50200)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM business_capital').get().n, 0)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM legacy_cash_baseline').get().n, 1)
  } finally { db.close() }
})

test('una clave de traslado conserva su solicitud incluso después de reabrir SQLite', () => {
  const file = tempfile()
  let db = openDatabase(file)
  createBusiness(db)
  let cash = cashFor(db)
  cash.initializeCapital({ capitalMode: 'existing', capitalCash: '100' })
  const { id } = cash.openCash({ opening: '100' }).data
  const input = { sessionId: id, from: 'cash', amount: '10', operationKey: 'traslado-audit-regresion' }
  const result = cash.transfer(input)
  assert.equal(result.ok, true)
  db.close()
  db = openDatabase(file)
  try {
    cash = cashFor(db)
    assert.deepEqual(cash.transfer({ ...input, amount: '10,00' }), result)
    assert.equal(cash.transfer({ ...input, amount: '15' }).ok, false)
    assert.equal(cash.transfer({ ...input, from: 'transfer' }).ok, false)
    assert.equal(cash.transfer({ ...input, sessionId: id + 1 }).ok, false)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 2)
  } finally { db.close() }
})

test('el límite de inicio de sesión persiste, vence y permite limpiar el contador', () => {
  const file = tempfile()
  let db = openDatabase(file)
  createBusiness(db)
  const attempts = createLoginAttempts(db)
  for (let i = 0; i < 5; i++) attempts.fail(1000)
  db.close()
  db = openDatabase(file)
  try {
    const restored = createLoginAttempts(db)
    assert.equal(restored.blocked(15999), true)
    restored.fail(12000)
    assert.equal(restored.blocked(16000), false)
    restored.fail(16000)
    restored.clear()
    assert.deepEqual({ ...db.prepare('SELECT login_failures, login_retry_after FROM business').get() },
      { login_failures: 0, login_retry_after: 0 })
  } finally { db.close() }
})

test('la validación de adjuntos exige estructura, integridad y límites de imagen', async () => {
  const png = fixturePng()
  const pdf = fixturePdf()
  assert.equal(await validatePdfs([pdf]), null)
  assert.match(await validatePdfs([pdf.subarray(0, -10)]), /dañado/)
  assert.equal(validAttachment('png', png), true)
  assert.equal(validAttachment('png', png.subarray(0, -6)), false)
  const corrupted = Buffer.from(png)
  corrupted[45] ^= 1
  assert.equal(validAttachment('png', corrupted), false)
  const oversize = Buffer.from(png)
  oversize.writeUInt32BE(4097, 16)
  assert.equal(validAttachment('png', oversize), false)
})

test('qpdf acepta referencias comprimidas y rechaza un índice dañado y un PDF con contraseña', async () => {
  const pdf = fixturePdf()
  const qpdf = await createQpdf()
  qpdf.FS.writeFile('/original.pdf', pdf)
  assert.equal(qpdf.callMain(['/original.pdf', '--object-streams=generate', '/comprimido.pdf']), 0)
  assert.equal(qpdf.callMain(['/original.pdf', '--encrypt', 'clave-de-prueba', 'titular-de-prueba', '256', '--', '/protegido.pdf']), 0)
  const wrongIndex = Buffer.from(pdf.toString('ascii').replace(/(startxref\n)\d+/, (_, prefix) => prefix + '9'))
  assert.equal(await validatePdfs([qpdf.FS.readFile('/comprimido.pdf'), pdf]), null)
  assert.match(await validatePdfs([wrongIndex]), /dañado/)
  assert.match(await validatePdfs([qpdf.FS.readFile('/protegido.pdf')]), /contraseña/)
})

function catalogAndSales(db) {
  const repository = createInventoryRepository(db)
  const catalog = createInventoryService(repository)
  const categoryId = catalog.saveCategory({ name: 'Prueba Catálogo' }).item.id
  const product = (name, sku) => catalog.saveProduct({
    name, sku, categoryId, stock: '2', cost: '1', price: '10', minimumStock: '0',
  }).item.items[0]
  const sales = createSalesService(db, createSalesRepository(db), createCashRepository(db), repository)
  return { catalog, sales, product }
}

test('el PDF se comprueba antes de confirmar y luego se revalida la sesión', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  createBusiness(db)
  const cash = cashFor(db)
  cash.initializeCapital({ capitalMode: 'zero' })
  const { sales, product } = catalogAndSales(db)
  const item = product('PDF de prueba', 'PDF-QA')
  const draft = sales.saveCart({ revision: 0, lines: [{ itemId: item.id, quantity: '1' }] }).data
  const pdf = fixturePdf()
  const request = { operationKey: 'audit-pdf-preflight-v1', revision: draft.draft.revision, expectedTotal: 1000,
    type: 'debt', debtor: 'Cliente QA', documents: [{ name: 'archivo.pdf', bytes: pdf }] }
  const malformed = { ...request, documents: [{ name: 'archivo.pdf', bytes: pdf.subarray(0, -10) }] }
  assert.equal((await sales.checkout(malformed)).ok, false)
  assert.equal((await sales.checkout({ ...request, documents: [{ name: 'archivo.pdf', bytes: Buffer.alloc(5 * 1024 * 1024 + 1) }] })).ok, false)
  await assert.rejects(() => sales.checkout(request, () => { throw new Error('Sesión revocada') }), /Sesión revocada/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sales').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM operation_requests').get().n, 0)
  const [first, retry] = await Promise.all([sales.checkout(request), sales.checkout(request)])
  assert.equal(first.ok, true)
  assert.equal(retry.data.sale.id, first.data.sale.id)
  const sale = first.data.sale
  const oldBytes = pdf.subarray(0, -10)
  const legacy = db.prepare(`INSERT INTO sale_documents (sale_id, operation_key, position, name, bytes)
    VALUES (?, 'adjunto-legado', 0, 'legado.pdf', ?) RETURNING id`).get(sale.id, oldBytes)
  assert.deepEqual(Buffer.from(sales.getDocument(legacy.id).data.bytes), oldBytes)
  assert.equal(sales.getSale({ id: sale.id }).data.documents.length, 2)
})

test('restaurar un respaldo descuadrado conserva la base activa y sus adjuntos', async () => {
  const file = tempfile()
  const profile = require('node:path').dirname(file)
  const db = openDatabase(file)
  try {
    createBusiness(db)
    const cash = cashFor(db)
    cash.initializeCapital({ capitalMode: 'zero' })
    cash.openCash({ opening: '0' })
    const { sales, product } = catalogAndSales(db)
    const item = product('Venta de prueba', 'VENTA-QA')
    const cart = sales.saveCart({ revision: 0, lines: [{ itemId: item.id, quantity: '1' }] }).data
    const png = fixturePng()
    const ticket = (await sales.checkout({ operationKey: 'respaldo-audit-ticket', revision: cart.draft.revision, expectedTotal: 1000,
      type: 'ticket', payments: [{ method: 'cash', amount: '10' }], documents: [{ name: 'adjunto.png', bytes: png }] }))
    assert.equal(ticket.ok, true)
    const corrupt = join(profile, 'inconsistente.sqlite')
    db.prepare('VACUUM INTO ?').run(corrupt)
    const copy = openDatabase(corrupt)
    copy.exec('UPDATE cash_movements SET amount_cents = amount_cents + 1')
    copy.close()
    assert.throws(() => stageRestore(profile, corrupt), /no coincide con su movimiento/)
    const record = sales.getSale({ id: ticket.data.sale.id }).data
    assert.deepEqual(Buffer.from(sales.getDocument(record.documents[0].id).data.bytes), png)
    assert.equal(cash.getCash().available.physical, 1000)
  } finally { db.close() }
})

test('los filtros buscan más allá de la página de Inventario y Ventas y mantienen el carrito', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  createBusiness(db)
  const { catalog, sales, product } = catalogAndSales(db)
  for (let index = 0; index < 60; index++) product('Muestra ' + index, 'P-' + index)
  const last = product('Última Ñandú', 'FIN-QA')
  const start = catalog.page({}).item
  assert.equal(start.products.length, 60)
  assert.equal(start.hasMore, true)
  assert.notEqual(catalog.page({ skip: 60 }).item.products[0].id, start.products[0].id)
  assert.deepEqual(catalog.page({ query: 'nandu' }).item.products.map(row => row.id), [last.id])
  assert.deepEqual(sales.catalogPage({ query: 'nandu' }).data.items.map(row => row.id), [last.id])
  assert.equal(sales.catalogPage({}).data.items.length, 60)
  assert.equal(sales.saveCart({ revision: 0, lines: [{ itemId: last.id, quantity: '1' }] }).ok, true)
  assert.equal(sales.getRegister({ compact: true }).totals.lines[0].id, last.id)
})

test('un ticket conserva el límite acumulado de adjuntos y un reintento no duplica archivos', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  createBusiness(db)
  const cash = cashFor(db)
  cash.initializeCapital({ capitalMode: 'zero' })
  const { sales, product } = catalogAndSales(db)
  const item = product('Adjuntos de prueba', 'ADJUNTOS-QA')
  const cart = sales.saveCart({ revision: 0, lines: [{ itemId: item.id, quantity: '1' }] }).data
  const payload = { operationKey: 'audit-adjuntos-limite', revision: cart.draft.revision, expectedTotal: 1000,
    type: 'debt', debtor: 'Cliente QA', payments: [] }
  const { sale } = (await sales.checkout(payload)).data
  assert.equal((await sales.checkout({ ...payload, debtor: 'Otro cliente' })).ok, false)
  const documents = Array.from({ length: 5 }, (_, index) => ({ name: `adjunto-${index}.png`, bytes: fixturePng() }))
  for (let group = 0; group < 5; group++) {
    const request = { saleId: sale.id, operationKey: 'audit-adjuntos-grupo-' + group, documents }
    const result = (await sales.addDocuments(request))
    assert.equal(result.ok, true)
    assert.equal((await sales.addDocuments(request)).data.length, (group + 1) * 5)
  }
  assert.equal((await sales.addDocuments({ saleId: sale.id, operationKey: 'audit-adjuntos-exceso', documents: [documents[0]] })).ok, false)
  assert.equal(sales.getSale({ id: sale.id }).data.documents.length, 25)
})

test('Dashboard e Historial conservan el centavo que supera el entero seguro de JavaScript', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  createBusiness(db)
  const { sales, product } = catalogAndSales(db)
  const item = product('Importes grandes', 'GRANDE-QA')
  const max = 999999999999n
  db.exec('BEGIN')
  const add = db.prepare(`INSERT INTO sales (operation_key,type,debtor,note,subtotal_cents,discount_cents,surcharge_cents,total_cents)
    VALUES (?,'debt','QA','',?,0,0,?)`)
  add.run('centavo-inicial', 1, 1)
  for (let index = 0; index < 9008; index++) add.run('centavo-volumen-' + index, max, max)
  db.prepare(`INSERT INTO sale_lines (sale_id,item_id,product_name,category_name,variant_name,sku,quantity_units,
    unit_price_cents,unit_cost_cents,subtotal_cents,cost_cents)
    SELECT id,?,'Producto QA','Carga','','QA',1000,subtotal_cents,0,subtotal_cents,0 FROM sales`).run(item.id)
  db.exec('COMMIT')
  const period = { from: '2000-01-01', to: '2100-01-01' }
  const expected = String(max * 9008n + 1n)
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  assert.equal(dashboard(period).data.summary.sales, expected)
  const compact = dashboard({ ...period, compact: true }).data
  assert.deepEqual([compact.summary.pendingDebt, compact.alerts.debts.length, compact.alerts.counts.debts],
    [expected, 12, 9009])
  assert.equal(sales.history(period).data.summary.registered, expected)
})
