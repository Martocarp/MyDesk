const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const test = require('node:test')
const { openDatabase, schemaVersion } = require('../database/database.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createCombosService } = require('../services/combos-service.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createCashService } = require('../services/cash-service.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')
const { createPaymentMethods } = require('../services/payment-methods.cjs')

const ok = result => { assert.equal(result.ok, true, result.message); return result.data ?? result.item }
const selection = (itemId, quantity) => ({ itemId, quantity })
const version = item => ({ id: item.id, revision: item.revision })

function connect(db) {
  const inventory = createInventoryRepository(db)
  const cash = createCashRepository(db)
  return {
    inventory, catalog: createInventoryService(inventory), combos: createCombosService(db, inventory),
    cash: createCashService(db, cash), sales: createSalesService(db, createSalesRepository(db), cash, inventory),
  }
}

function setup(db) {
  db.exec(`INSERT INTO business (id, name, category, theme, password_salt, password_hash, cash_initialized)
    VALUES (1, 'Prueba', 'Prueba', 'blue', zeroblob(16), zeroblob(64), 1)`)
  const services = connect(db)
  const { catalog, combos } = services
  const category = ok(catalog.saveCategory({ name: 'Suplementos' }))
  const values = { categoryId: category.id, minimumStock: '0', measureId: 1 }
  const creatine = { ...values, name: 'Creatina', sku: 'CREA', cost: '20000', price: '30000', stock: '10' }
  const protein = { ...values, name: 'Proteína', sku: 'PROT', cost: '15000', price: '20000', stock: '6' }
  const a = ok(catalog.saveProduct(creatine))
  const b = ok(catalog.saveProduct(protein))
  const composition = [selection(a.items[0].id, '2'), selection(b.items[0].id, '1')]
  const input = { name: 'Entrenamiento', sku: 'PACK', components: composition, discountMode: 'percent', discount: '10' }
  return { ...services, input, a, b, category, creatine, protein, make: () => ok(combos.save(input)) }
}

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  return { db, ...setup(db) }
}

function saveCart(sales, lines, extra = {}) {
  return ok(sales.saveCart({ revision: sales.getRegister().draft.revision, lines, ...extra }))
}

function editProduct(catalog, product, data, changes) {
  const latest = catalog.list().products.find(item => item.id === product.id)
  return ok(catalog.saveProduct({ ...data, ...changes, ...version(latest), itemId: latest.items[0].id, reason: 'Prueba de cambios' }))
}

test('acumula componentes repetidos, valida descuentos y protege la categoría del sistema', t => {
  const { db, combos, catalog, input, a, b, make, category } = fixture(t)
  const aId = a.items[0].id
  const bId = b.items[0].id
  const legacyCategory = ok(catalog.saveCategory({ name: 'COMBOS' }))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_categories WHERE is_combo_category = 1').get().n, 0)
  for (const changes of [{ components: [selection(aId, '1')] }, { components: [selection(aId, '2,5')] },
    { discount: '101' }, { discount: '-1' }, { discountMode: 'fixed', discount: '80000,01' }, { name: '   ' }, { sku: 'crea' }]) {
    assert.equal(combos.save({ ...input, ...changes }).ok, false)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_categories WHERE is_combo_category = 1').get().n, 0)
  const combo = make()
  assert.deepEqual([combo.accrued, combo.cost, combo.discount, combo.price, combo.profit, combo.available],
    [8000000, 5500000, 800000, 7200000, 1700000, 5])
  const same = ok(combos.save({ ...input, name: 'Repetidos', sku: '', discountMode: 'fixed', discount: '3,21',
    components: [selection(aId, '1'), selection(aId, '1'), selection(bId, '1')] }))
  assert.match(same.sku, /^SKU-/)
  assert.equal(same.price, 7999679)
  assert.deepEqual(same.components.map(item => [item.itemId, item.quantity]), [[aId, 2000], [bId, 1000]])
  assert.equal(combos.save({ ...input, sku: 'NEST', components: [selection(combo.id, '2')] }).ok, false)
  assert.equal(catalog.saveProduct({ name: 'Duplicado', sku: combo.sku, categoryId: category.id, stock: '0',
    minimumStock: '0', price: '0', cost: '0' }).field, 'sku')
  const system = db.prepare('SELECT id FROM inventory_categories WHERE is_combo_category = 1').get().id
  assert.notEqual(system, legacyCategory.id)
  assert.equal(catalog.setActive({ type: 'category', id: system, active: false }).ok, false)
  assert.equal(catalog.previewDeletion({ type: 'category', id: system }).ok, false)
  assert.equal(catalog.saveCategory({ id: system, name: 'Otro' }).ok, false)
  assert.equal(catalog.list().products.length, 2)
  assert.equal(catalog.options().categories.length, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n, 2)
})

test('recalcula métricas y disponibilidad sin cambiar el precio guardado ni sustituir IDs eliminados', t => {
  const { db, combos, catalog, input, a, b, creatine, protein, make } = fixture(t)
  const combo = make()
  editProduct(catalog, a, creatine, { cost: '28500', price: '35000' })
  assert.deepEqual([combos.get(combo.id).profit, combos.get(combo.id).needsReview], [0, false])
  editProduct(catalog, a, creatine, { cost: '30000', price: '35000', stock: '0' })
  const fresh = combos.get(combo.id)
  assert.deepEqual([fresh.price, fresh.accrued, fresh.cost, fresh.profit, fresh.savings, fresh.needsReview, fresh.available],
    [7200000, 9000000, 7500000, -300000, 1800000, true, 0])
  const edited = ok(combos.save({ ...input, ...version(combo), name: 'Nombre actualizado' }))
  assert.equal(edited.price, 7200000)
  const repriced = ok(combos.save({ ...input, ...version(edited), reprice: true }))
  assert.deepEqual([repriced.price, repriced.needsReview], [8100000, false])
  const noStock = ok(combos.save({ ...input, sku: 'NUEVO', discount: '0' }))
  assert.equal(noStock.available, 0)

  editProduct(catalog, a, creatine, { stock: '10' })
  const state = { type: 'product', id: b.id, itemId: b.items[0].id }
  ok(catalog.setActive({ ...state, active: false }))
  assert.match(combos.get(combo.id).reason, /inactivo/)
  ok(catalog.setActive({ ...state, active: true }))
  assert.equal(combos.get(combo.id).available, 5)
  const { confirmation } = ok(catalog.previewDeletion(state))
  ok(catalog.deleteProduct({ ...state, confirmation }))
  const replacement = ok(catalog.saveProduct(protein))
  assert.notEqual(replacement.items[0].id, state.itemId)
  assert.match(combos.get(combo.id).reason, /eliminó/)
  assert.equal(combos.get(combo.id).components[1].itemId, state.itemId)
  assert.equal(combos.save({ ...input, ...version(repriced) }).ok, false)
  const repaired = ok(combos.save({ ...input, ...version(repriced), components: [input.components[0], selection(replacement.items[0].id, '1')] }))
  assert.equal(repaired.available, 5)
  ok(combos.setActive({ ...version(repaired), active: false }))
  assert.equal(combos.get(combo.id).available, 0)
  ok(combos.setActive({ ...version(combos.get(combo.id)), active: true }))
  ok(combos.delete(version(combos.get(combo.id))))
  assert.equal(combos.get(combo.id), undefined)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cash_movements').get().n, 0)
  assert.equal(catalog.list().products.find(product => product.id === replacement.id).stock, 6)
})

test('resuelve stock compartido en una transacción y respeta descuentos generales y pagos mixtos', async t => {
  const { db, combos, sales, cash, inventory, input, a, b, make } = fixture(t)
  const aId = a.items[0].id
  const bId = b.items[0].id
  const combo = make()
  const other = ok(combos.save({ ...input, name: 'Doble creatina', sku: 'PACK-B', discount: '0', components: [selection(aId, '2')] }))
  const register = sales.getRegister()
  assert.deepEqual(register.catalog.filter(item => item.isCombo).map(item => item.id).sort(), [combo.id, other.id].sort())
  ok(cash.openCash({ opening: '0' }))
  const over = saveCart(sales, [selection(combo.id, '2'), selection(other.id, '2'), selection(aId, '3')])
  assert.match(over.stockWarning, /todo el carrito/)
  const args = { operationKey: 'combo-carrito-mixto', type: 'ticket', revision: over.draft.revision, expectedTotal: over.totals.total }
  assert.match((await sales.checkout(args)).message, /Stock insuficiente/)
  assert.equal(inventory.findItem(aId).stockUnits, 10000)

  const cart = saveCart(sales, [selection(combo.id, '2'), selection(other.id, '2'), selection(aId, '1')], { discountMode: 'fixed', discount: '1000' })
  assert.equal(cart.stockWarning, '')
  assert.equal(cart.totals.subtotal, 29400000)
  assert.equal(cart.totals.total, 29300000)
  const payload = { ...args, revision: cart.draft.revision, expectedTotal: cart.totals.total,
    payments: [{ method: 'cash', amount: '13000' }, { method: 'transfer', amount: '280000' }] }
  db.exec(`CREATE TEMP TRIGGER reject_combo_stock BEFORE INSERT ON inventory_movements
    WHEN NEW.kind = 'sale' AND NEW.item_id = ${bId} BEGIN SELECT RAISE(ABORT, 'prueba stock'); END`)
  await assert.rejects(async () => (await sales.checkout(payload)), /prueba stock/)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(inventory.findItem(aId).stockUnits, 10000)
  assert.equal(sales.getRegister().draft.lines.length, 3)
  assert.equal(cash.getCash().active.totals.length, 0)
  db.exec('DROP TRIGGER reject_combo_stock')
  const { sale } = ok((await sales.checkout(payload)))
  assert.equal(ok((await sales.checkout(payload))).sale.id, sale.id)
  assert.deepEqual([sale.lines.length, sale.paid, sale.balance, sale.discount], [3, 29300000, 0, 100000])
  assert.equal(sale.lines[0].combo.price, 7200000)
  assert.deepEqual([inventory.findItem(aId).stockUnits, inventory.findItem(bId).stockUnits], [1000, 4000])
  assert.deepEqual([combos.get(combo.id).available, combos.get(other.id).available], [0, 0])
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM inventory_movements WHERE kind = 'sale'").get().n, 2)
  ok(sales.cancelSale({ saleId: sale.id, reason: 'Se devolvieron los combos' }))
  assert.deepEqual([inventory.findItem(aId).stockUnits, inventory.findItem(bId).stockUnits], [10000, 6000])
})

test('registra deuda, costo y utilidad una vez y anula con la composición histórica', async t => {
  const { db, sales, cash, combos, catalog, inventory, input, a, b, creatine, make } = fixture(t)
  const aId = a.items[0].id
  const bId = b.items[0].id
  const combo = make()
  const cart = saveCart(sales, [selection(combo.id, '1')])
  const args = { type: 'debt', debtor: 'Cliente', operationKey: 'deuda-combo-principal', revision: cart.draft.revision,
    expectedTotal: cart.totals.total, payments: [{ method: 'cash', amount: '30000' }] }
  assert.match((await sales.checkout(args)).message, /Abrí Caja/)
  ok(cash.openCash({ opening: '0' }))
  const { sale } = ok((await sales.checkout(args)))
  assert.deepEqual([sale.total, sale.paid, sale.balance, sale.lines[0].cost], [7200000, 3000000, 4200000, 5500000])
  assert.deepEqual(sale.lines[0].combo.components.map(row => [row.itemId, row.quantity, row.cost, row.price]),
    [[aId, 2000, 2000000, 3000000], [bId, 1000, 1500000, 2000000]])
  const method = ok(createPaymentMethods(db).save({ name: 'Transferencia QR', rate: '2,5' }))
  const paymentArgs = { saleId: sale.id, operationKey: 'deuda-combo-cobro-posterior', payments: [{ method: method.id, amount: '20000' }] }
  assert.equal(ok((await sales.payDebt(paymentArgs))).balance, 2200000)
  assert.equal(ok((await sales.payDebt(paymentArgs))).balance, 2200000)
  assert.equal((await sales.payDebt({ ...paymentArgs, operationKey: 'deuda-combo-cobro-excesivo', payments: [{ method: 'cash', amount: '22000,01' }] })).ok, false)
  assert.equal(cash.getCash().available.total, 5050000)

  const period = { from: '2000-01-01', to: '2099-12-31' }
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const { summary } = ok(dashboard(period))
  assert.deepEqual([summary.sales, summary.cost, summary.gross, summary.units, summary.activeProducts], [7200000, 5500000, 1700000, 1000, 2])
  editProduct(catalog, a, creatine, { cost: '30000', price: '40000', stock: '8' })
  const edited = ok(combos.save({ ...input, ...version(combo), discount: '0', components: [selection(bId, '2')] }))
  ok(combos.delete(version(edited)))
  const deleteInput = { type: 'product', id: a.id, itemId: aId }
  ok(catalog.deleteProduct({ ...deleteInput, confirmation: ok(catalog.previewDeletion(deleteInput)).confirmation }))
  const newA = ok(catalog.saveProduct(creatine))
  assert.deepEqual(ok(sales.getSale({ id: sale.id })).lines, sale.lines)
  const cancellation = { saleId: sale.id, reason: 'Devolución' }
  ok(sales.cancelSale(cancellation))
  assert.equal(sales.cancelSale(cancellation).ok, false)
  assert.equal(inventory.findItem(aId), undefined)
  assert.equal(inventory.findStockItem(aId).stockUnits, 10000)
  assert.equal(inventory.findItem(newA.items[0].id).stockUnits, 10000)
  assert.equal(inventory.findItem(bId).stockUnits, 6000)
  assert.equal(ok(dashboard(period)).summary.sales, 0)
  assert.equal(cash.getCash().available.total, 5050000)
})

test('migra desde la v14 y conserva combos fraccionados, carrito y tickets al reabrir SQLite', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'MyDesk-combos-'))
  let db
  t.after(() => {
    if (db?.isOpen) db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const file = join(dir, 'mydesk.sqlite')
  const old = openDatabase(file, 14)
  old.close()
  db = openDatabase(file)
  const { combos, sales, catalog, category } = setup(db)
  const product = ok(catalog.saveProduct({ name: 'Alimento a granel', sku: 'GRANEL', categoryId: category.id,
    cost: '1,25', price: '2,35', stock: '10,125', minimumStock: '0', measureId: 2 }))
  const id = product.items[0].id
  const recipe = { name: 'Granel familiar', sku: 'GRANEL-2', discountMode: 'fixed', discount: '0',
    components: [selection(id, '1,125'), selection(id, '0,875')] }
  const combo = ok(combos.save(recipe))
  assert.deepEqual([combo.available, combo.price, combo.cost], [5, 470, 250])
  const cart = saveCart(sales, [selection(combo.id, '1')])
  db.close()

  db = openDatabase(file)
  let reopened = connect(db)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, schemaVersion)
  assert.deepEqual(reopened.sales.getRegister().draft, cart.draft)
  const changed = ok(reopened.combos.save({ ...recipe, ...version(combo), name: 'Granel grande' }))
  const args = { type: 'debt', debtor: 'Cliente', operationKey: 'combo-reabierto-sin-caja', expectedTotal: combo.price }
  assert.match((await reopened.sales.checkout({ ...args, revision: cart.draft.revision })).message, /Cambió el combo/)
  assert.equal(changed.price, combo.price)
  const refreshed = saveCart(reopened.sales, cart.draft.lines)
  const { sale } = ok((await reopened.sales.checkout({ ...args, revision: refreshed.draft.revision })))
  assert.equal(sale.balance, 470)
  db.close()

  db = openDatabase(file)
  reopened = connect(db)
  assert.equal(reopened.inventory.findItem(id).stockUnits, 8125)
  assert.equal(reopened.combos.get(combo.id).available, 4)
  assert.deepEqual(ok(reopened.sales.getSale({ id: sale.id })), sale)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  db.close()
})
