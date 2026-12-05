const assert = require('node:assert/strict')
const { fixturePdf } = require('./attachment-fixtures.cjs')
const test = require('node:test')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { openDatabase, schemaVersion } = require('../database/database.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createCashService } = require('../services/cash-service.cjs')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  db.exec(`INSERT INTO business (id, name, category, theme, password_salt, password_hash, cash_initialized)
    VALUES (1, 'Prueba', 'Prueba', 'blue', zeroblob(16), zeroblob(64), 1)`)
  const repository = createInventoryRepository(db)
  const inventory = createInventoryService(repository)
  const categoryId = inventory.saveCategory({ name: 'Prueba' }).item.id
  const product = { name: 'Prueba', categoryId, measureId: 1, sku: 'PRUEBA', cost: '6400', price: '16000', stock: '4', minimumStock: '2' }
  return { db, repository, inventory, product }
}

function deletionFor(inventory, type, id, itemId) {
  const input = { type, id, itemId }
  const preview = inventory.previewDeletion(input)
  assert.equal(preview.ok, true, preview.message)
  return { input: { ...input, confirmation: preview.item.confirmation }, preview: preview.item }
}

test('calcula margen, costo ponderado y ajustes sin alterar el precio', (t) => {
  const { inventory, product } = fixture(t)
  const created = inventory.saveProduct({ ...product, priceMode: 'margin', margin: '60' }).item
  assert.equal(created.price, 16000)
  assert.equal(created.margin, 60)
  const itemId = created.items[0].id
  const restock = { itemId, quantity: '4', cost: '8000', reason: 'Ingreso', operationKey: 'reposicion-00000001' }
  assert.equal(inventory.restock({ ...restock, quantity: '0,5' }).ok, false)
  const restocked = inventory.restock(restock).item
  assert.equal(inventory.restock(restock).item.stock, 8)
  assert.deepEqual([restocked.stock, restocked.cost, restocked.price, restocked.margin], [8, 7200, 16000, 55])
  const edit = { ...product, id: created.id, itemId, revision: restocked.revision, stock: '7', cost: '7200' }
  assert.equal(inventory.saveProduct(edit).ok, false)
  const corrected = inventory.saveProduct({ ...edit, reason: 'Recuento' }).item
  assert.deepEqual([corrected.stock, corrected.cost, corrected.price], [7, 7200, 16000])
  assert.deepEqual(inventory.history({ itemId }).item.map(({ kind }) => kind), ['adjustment', 'restock', 'initial'])
  assert.equal(inventory.saveProduct(edit).ok, false)
})

test('crea y reutiliza formatos, separa referencias de stock y revierte altas inválidas', (t) => {
  const { inventory, product } = fixture(t)
  const base = { ...product, sku: '', measureId: undefined, stock: '15', minimumStock: '2', cost: '60', price: '100' }
  const kg = inventory.saveProduct({ ...base, name: 'Creatina 1 KG', formatName: ' kg ', formatReference: '1' }).item
  const double = inventory.saveProduct({ ...base, name: 'Creatina 2 KG', brand: ' Marca Prueba ', formatName: 'KG', formatReference: '2' }).item
  const units = inventory.saveProduct({ ...base, name: 'Servicio', categoryName: 'Prestaciones',
    formatName: ' servicios ', formatReference: '30', stock: '2,5' }).item
  assert.equal(kg.formatId, double.formatId)
  assert.deepEqual([kg.formatReference, double.formatReference, units.formatReference], [1, 2, 30])
  assert.deepEqual([double.stock, double.price, units.stock], [15, 100, 2.5])
  assert.notEqual(kg.sku, double.sku)
  const saved = inventory.list()
  assert.equal(saved.products.find(row => row.id === double.id).brand, 'Marca Prueba')
  assert.equal(kg.brand, '')
  assert.deepEqual(saved.formats.map(format => format.name), ['KG', 'SERVICIOS', 'UNITARIO'])
  assert.ok(saved.categories.some(category => category.name === 'Prestaciones'))
  const edited = inventory.saveProduct({ ...base, id: double.id, itemId: double.items[0].id, revision: double.revision,
    formatId: units.formatId, formatReference: '2,75' }).item
  assert.equal(edited.brand, 'Marca Prueba')
  assert.deepEqual([edited.items[0].id, edited.formatId, edited.formatReference, edited.price, edited.stock],
    [double.items[0].id, units.formatId, 2.75, 100, 15])
  assert.equal(inventory.saveProduct({ ...base, sku: kg.sku.toLowerCase(), categoryName: 'Sin guardar',
    formatName: 'Sin guardar', formatReference: '1' }).field, 'sku')
  assert.equal(inventory.saveProduct({ ...base, formatId: kg.formatId, formatReference: '0' }).field, 'formatReference')
  assert.equal(inventory.saveProduct({ ...base, formatId: kg.formatId, formatReference: '1,2345' }).field, 'formatReference')
  assert.equal(inventory.saveProduct({ ...base, brand: 'M'.repeat(81) }).field, 'brand')
  assert.equal(inventory.saveProduct({ ...base, items: [{}, {}] }).ok, false)
  assert.equal(inventory.options().formats.length, 3)
  assert.equal(inventory.options().categories.length, 2)
})

test('exige importes y stock explícitos y conserva texto y fracciones válidas', (t) => {
  const { inventory, product } = fixture(t)
  for (const field of ['cost', 'price', 'stock', 'minimumStock']) {
    for (const value of [undefined, null, '', '  ', '-1', '1e2', 'Infinity', 'NaN', '10000000000']) {
      assert.equal(inventory.saveProduct({ ...product, [field]: value }).field, field, `${field} = ${value}`)
    }
  }
  assert.equal(inventory.saveProduct({ ...product, name: '   ' }).field, 'name')
  assert.equal(inventory.saveProduct({ ...product, name: 'Café\x1b' }).field, 'name')
  assert.equal(inventory.saveProduct({ ...product, cost: '0', priceMode: 'margin', margin: '100' }).field, 'margin')
  assert.equal(inventory.list().products.length, 0)
  const saved = inventory.saveProduct({ ...product, measureId: 2, name: '  Cafe\u0301 & té (x2)  ',
    cost: '0,01', stock: '1,125', minimumStock: '0', formatReference: '  ', priceMode: 'margin', margin: '60' })
  assert.equal(saved.ok, true)
  assert.deepEqual([saved.item.name, saved.item.cost, saved.item.price, saved.item.stock, saved.item.formatReference],
    ['Café & té (x2)', 0.01, 0.03, 1.125, null])
})

test('elimina del catálogo con o sin historial y permite reutilizar el código con un ID nuevo', async (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const cash = createCashRepository(db)
  const sales = createSalesService(db, createSalesRepository(db), cash, repository)
  const dashboard = createDashboardService(db, createDashboardRepository(db))
  const period = { from: '2000-01-01', to: '2100-01-01' }
  const empty = { ...product, sku: '', stock: '0' }
  const draft = inventory.saveProduct(empty).item
  const erase = deletionFor(inventory, 'product', draft.id, draft.items[0].id)
  assert.equal(erase.preview.stock, 0)
  assert.equal(inventory.deleteProduct(erase.input).ok, true)
  assert.equal(repository.findProduct(draft.id), undefined)
  assert.equal(repository.findItem(draft.items[0].id), undefined)
  assert.ok(db.prepare('SELECT deleted_at FROM inventory_items WHERE id = ?').get(draft.items[0].id).deleted_at)
  const replacement = inventory.saveProduct(empty).item
  assert.ok(replacement.id > draft.id && replacement.items[0].id > draft.items[0].id)
  const staleErase = deletionFor(inventory, 'product', replacement.id, replacement.items[0].id)
  assert.equal(inventory.restock({ itemId: replacement.items[0].id, quantity: '1', cost: '6400',
    reason: 'Ingreso entre confirmaciones', operationKey: 'restock-before-delete' }).ok, true)
  assert.equal(inventory.deleteProduct(staleErase.input).ok, false)
  assert.equal(repository.findProduct(replacement.id).active, 1)
  assert.equal(inventory.deleteProduct(deletionFor(inventory, 'product', replacement.id, replacement.items[0].id).input).ok, true)

  const parameters = { ...product, brand: 'Marca de prueba', formatName: 'KG', formatReference: '1,25' }
  const historic = inventory.saveProduct(parameters).item
  const itemId = historic.items[0].id
  const beforeSale = deletionFor(inventory, 'product', historic.id, itemId)
  assert.equal(beforeSale.preview.stock, 4)
  assert.equal(repository.findProduct(historic.id).active, 1)
  assert.equal(createCashService(db, cash).openCash({ opening: '0' }).ok, true)
  const cart = sales.saveCart({ revision: sales.getRegister().draft.revision, lines: [{ itemId, quantity: '1' }] }).data
  const sale = (await sales.checkout({ operationKey: 'inventario-deuda-001', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: cart.totals.total,
    payments: [{ method: 'transfer', amount: '100', attachment: { name: 'comprobante.pdf', bytes: fixturePdf() } }] })).data.sale
  const before = dashboard(period).data.summary
  assert.equal(before.sales, 16000 * 100)
  assert.equal(inventory.deleteProduct(beforeSale.input).ok, false)
  assert.equal(inventory.setActive({ type: 'product', id: historic.id, itemId, active: false }).ok, true)
  assert.equal(inventory.saveProduct(parameters).field, 'sku')
  assert.equal(inventory.deleteProduct(deletionFor(inventory, 'product', historic.id, itemId).input).ok, true)
  assert.equal(inventory.setActive({ type: 'product', id: historic.id, itemId, active: true }).ok, false)
  assert.equal(inventory.saveProduct({ ...parameters, id: historic.id, itemId }).ok, false)
  assert.equal(inventory.restock({ itemId, operationKey: 'restock-after-deleted' }).ok, false)
  assert.deepEqual(sales.listSales().data, [sale])
  assert.deepEqual(inventory.history({ itemId }).item.map(({ kind }) => kind), ['sale', 'initial'])
  assert.deepEqual(sales.getAttachment(sale.payments[0].id).data.bytes, new Uint8Array(fixturePdf()))
  assert.ok(!sales.getRegister().catalog.some(item => item.id === itemId))
  const after = dashboard(period).data.summary
  for (const field of ['sales', 'received', 'gross', 'cost', 'pendingDebt']) assert.equal(after[field], before[field])
  assert.equal(after.activeProducts, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cash_movements').get().count, 1)
  const newProduct = inventory.saveProduct(parameters).item
  assert.notEqual(newProduct.id, historic.id)
  assert.notEqual(newProduct.items[0].id, itemId)
  assert.equal(newProduct.stock, 4)
  assert.deepEqual(inventory.history({ itemId: newProduct.items[0].id }).item.map(({ kind }) => kind), ['initial'])
  const newPrice = inventory.saveProduct({ ...parameters, id: newProduct.id, itemId: newProduct.items[0].id,
    revision: newProduct.revision, price: '45000' })
  assert.equal(newPrice.item.price, 45000)
  const stored = db.prepare('SELECT id, stock_units, deleted_at FROM inventory_items WHERE sku = ? ORDER BY id').all(product.sku)
  assert.deepEqual(stored.map(row => [row.id, row.stock_units, Boolean(row.deleted_at)]),
    [[itemId, 3000, true], [newProduct.items[0].id, 4000, false]])
  assert.equal(sales.listSales().data[0].lines[0].itemId, itemId)
  assert.equal(sales.listSales().data[0].lines[0].price, 16000 * 100)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('elimina categorías vacías o con productos sin historial y rechaza una confirmación desactualizada', (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const empty = inventory.saveCategory({ name: 'Vacía' }).item
  const eraseEmpty = deletionFor(inventory, 'category', empty.id)
  assert.equal(eraseEmpty.preview.count, 0)
  assert.equal(inventory.deleteCategory(eraseEmpty.input).ok, true)
  assert.equal(repository.findCategory(empty.id), undefined)

  const old = deletionFor(inventory, 'category', product.categoryId)
  const first = inventory.saveProduct({ ...product, stock: '0' }).item
  const second = inventory.saveProduct({ ...product, sku: 'OTRO', stock: '0' }).item
  assert.equal(inventory.deleteCategory(old.input).ok, false)
  const erase = deletionFor(inventory, 'category', product.categoryId)
  assert.equal(erase.preview.count, 2)
  db.exec("CREATE TEMP TRIGGER fail_category BEFORE UPDATE OF deleted_at ON inventory_categories BEGIN SELECT RAISE(ABORT, 'fail'); END")
  assert.throws(() => inventory.deleteCategory(erase.input), /fail/)
  assert.ok(repository.findProduct(first.id))
  assert.ok(repository.findProduct(second.id))
  db.exec('DROP TRIGGER fail_category')
  assert.equal(inventory.deleteCategory(erase.input).ok, true)
  assert.equal(repository.findCategory(product.categoryId), undefined)
  for (const item of [first, second]) {
    assert.equal(repository.findProduct(item.id), undefined)
    assert.equal(repository.findItem(item.items[0].id), undefined)
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('elimina una categoría inactiva con ventas, preserva referencias y permite reutilizar su nombre', async (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const sales = createSalesService(db, createSalesRepository(db), createCashRepository(db), repository)
  const first = inventory.saveProduct(product).item
  const second = inventory.saveProduct({ ...product, sku: 'SIN-STOCK', stock: '0' }).item
  const category = inventory.list().categories[0]
  const itemId = first.items[0].id
  const cart = sales.saveCart({ revision: 0, lines: [{ itemId, quantity: '1' }] }).data
  const sale = (await sales.checkout({ operationKey: 'venta-categoria-01', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: cart.totals.total })).data.sale
  assert.equal(inventory.setActive({ type: 'category', id: category.id, active: false }).ok, true)
  assert.equal(inventory.saveCategory({ name: category.name.toUpperCase() }).ok, false)
  const { input: deletion, preview } = deletionFor(inventory, 'category', category.id)
  assert.deepEqual([preview.count, preview.stockedCount], [2, 1])
  assert.equal(inventory.deleteCategory(deletion).ok, true)
  assert.equal(repository.findProduct(second.id), undefined)
  assert.equal(repository.findProduct(first.id), undefined)
  assert.equal(repository.findCategory(category.id), undefined)
  assert.equal(inventory.setActive({ type: 'category', id: category.id, active: true }).ok, false)
  assert.equal(inventory.saveProduct({ ...product, sku: 'NUEVO' }).ok, false)
  assert.deepEqual(sales.listSales().data, [sale])
  assert.equal(inventory.history({ itemId }).item[0].kind, 'sale')
  const recreated = inventory.saveCategory({ name: category.name }).item
  assert.notEqual(recreated.id, category.id)
  assert.deepEqual(inventory.options().categories, [recreated])
  assert.equal(inventory.list().products.length, 0)
  assert.equal(db.prepare('SELECT category_id FROM inventory_products WHERE id = ?').get(first.id).category_id, category.id)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('una línea eliminada queda pendiente de retirar y jamás se confirma ni altera Caja o stock', async (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const sales = createSalesService(db, createSalesRepository(db), createCashRepository(db), repository)
  const first = inventory.saveProduct(product).item
  const second = inventory.saveProduct({ ...product, sku: 'SEGUNDO' }).item
  const items = [first, second].map(entry => ({ itemId: entry.items[0].id, quantity: '1' }))
  const cart = sales.saveCart({ revision: 0, lines: items }).data
  assert.equal(inventory.deleteProduct(deletionFor(inventory, 'product', first.id, items[0].itemId).input).ok, true)
  const register = sales.getRegister()
  assert.deepEqual(register.draft.lines, items)
  assert.equal(register.totals.total, 16000 * 100)
  assert.match(register.warning, /Quitá los productos no disponibles/)
  const checkout = (await sales.checkout({ operationKey: 'venta-carrito-invalida', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: cart.totals.total }))
  assert.equal(checkout.ok, false)
  assert.equal(sales.saveCart({ revision: cart.draft.revision, lines: [{ ...items[0], quantity: '3' }] }).ok, false)
  const removed = sales.saveCart({ revision: cart.draft.revision, lines: items.slice(1) })
  assert.equal(removed.ok, true)
  assert.equal(removed.data.warning, null)
  assert.equal(removed.data.totals.total, register.totals.total)
  assert.equal(sales.listSales().data.length, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM cash_movements').get().total, 0)
  assert.equal(repository.findItem(items[1].itemId).stockUnits, 4000)
})

test('protege registros inactivos y recupera los permisos solo al reactivarlos', (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const sales = createSalesService(db, createSalesRepository(db), createCashRepository(db), repository)
  const created = inventory.saveProduct(product).item
  const itemId = created.items[0].id
  const productStatus = { type: 'product', id: created.id, itemId }
  const categoryStatus = { type: 'category', id: product.categoryId }
  const edit = () => ({ ...product, id: created.id, itemId, revision: repository.findProduct(created.id).revision })
  const restock = { itemId, quantity: '1', cost: '8000', reason: 'Ingreso', operationKey: 'test-inactive-restock' }
  const cart = lines => sales.saveCart({ revision: sales.getRegister().draft.revision, lines })
  const line = { itemId, quantity: '1' }
  const removed = inventory.saveProduct({ ...product, sku: 'RETIRADO', stock: '0' }).item
  assert.equal(inventory.deleteProduct(deletionFor(inventory, 'product', removed.id, removed.items[0].id).input).ok, true)
  assert.equal(cart([line]).ok, true)
  assert.equal(inventory.setActive({ ...productStatus, active: false }).ok, true)
  assert.equal(inventory.saveProduct(edit()).ok, false)
  assert.equal(inventory.restock(restock).ok, false)
  assert.equal(cart([{ ...line, quantity: '2' }]).ok, false)
  assert.equal(cart([]).ok, true)
  assert.equal(cart([line]).ok, false)

  assert.equal(inventory.setActive({ ...categoryStatus, active: false }).ok, true)
  assert.equal(inventory.saveCategory({ id: product.categoryId, name: 'Renombrada', active: true }).ok, false)
  assert.equal(inventory.saveProduct({ ...product, sku: 'NUEVO' }).ok, false)
  const reactivation = inventory.setActive({ ...productStatus, active: true })
  assert.equal(reactivation.ok, false)
  assert.match(reactivation.message, /primero la categoría/)
  assert.equal(inventory.setActive({ ...categoryStatus, active: true }).ok, true)
  assert.equal(repository.findProduct(removed.id), undefined)
  assert.equal(cart([line]).ok, false)
  assert.equal(inventory.setActive({ ...productStatus, active: true }).ok, true)
  assert.equal(inventory.saveProduct(edit()).ok, true)
  assert.equal(inventory.restock(restock).ok, true)
  assert.equal(cart([line]).ok, true)

  assert.equal(inventory.setActive({ ...categoryStatus, active: false }).ok, true)
  assert.equal(inventory.saveProduct(edit()).ok, false)
  assert.equal(inventory.restock({ ...restock, operationKey: 'test-inactive-restock-2' }).ok, false)
  assert.equal(sales.getRegister().catalog.length, 0)
  assert.equal(inventory.setActive({ ...categoryStatus, active: true }).ok, true)
  assert.ok(sales.getRegister().catalog.some(item => item.id === itemId))
})

test('migra la V9 y permite editar o eliminar un registro anterior sin afectar a los demás', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mydesk-inventory-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const filename = join(directory, 'inventory.sqlite')
  const original = openDatabase(filename, 9)
  try {
    original.exec(`
      INSERT INTO inventory_categories VALUES (21, 'Legado', 'legado', 1);
      INSERT INTO inventory_products (id, category_id, measure_id, name, description, brand, attribute_one, attribute_two, active)
        VALUES (31, 21, 2, 'Legado', '', '', 'Color', '', 1);
      INSERT INTO inventory_items (id, product_id, value_one, value_two, variant_key, sku, sku_key, barcode,
        cost_cents, price_cents, stock_units, minimum_units, active)
        VALUES (41, 31, 'Rojo', '', '["rojo",""]', 'LEGADO', 'legado', '1234', 675, 1200, 1250, 500, 1),
        (42, 31, 'Verde', '', '["verde",""]', 'VERDE', 'verde', NULL, 950, 1500, 0, 0, 1);
      INSERT INTO inventory_movements (id, item_id, kind, stock_before, stock_after, cost_before, cost_after, reason, operation_key)
        VALUES (51, 42, 'adjustment', 1000, 0, 950, 950, 'Recuento anterior', 'recuento-migrado-01');
      INSERT INTO sales (id, operation_key, type, debtor, note, subtotal_cents, discount_cents, surcharge_cents, total_cents)
        VALUES (61, 'venta-migrada-01', 'debt', 'Prueba', '', 1500, 0, 0, 1500);
      INSERT INTO sale_lines (id, sale_id, item_id, product_name, category_name, variant_name, sku, quantity_units, unit_price_cents,
        unit_cost_cents, subtotal_cents, cost_cents) VALUES (71, 61, 42, 'Legado', 'Legado', 'Verde', 'VERDE', 1000, 1500, 950, 1500, 950);
      UPDATE inventory_ids SET last_id = 42;
    `)
  } finally {
    original.close()
  }
  const migrated = openDatabase(filename)
  try {
    assert.equal(migrated.prepare('PRAGMA user_version').get().user_version, schemaVersion)
    const inventory = createInventoryService(createInventoryRepository(migrated))
    const current = inventory.list().products[0]
    assert.deepEqual(current.items.map(item => [item.id, item.sku, item.stock]), [[41, 'LEGADO', 1.25], [42, 'VERDE', 0]])
    const result = inventory.saveProduct({ id: 31, itemId: 41, revision: current.revision, categoryId: 21,
      name: 'Legado editado', brand: 'Marca de la presentación', cost: '6,75', price: '12', stock: '1,25', minimumStock: '0,5',
      formatName: 'KG', formatReference: '1,25' })
    assert.equal(result.ok, true)
    assert.deepEqual(result.item.items.map(item => item.brand), ['Marca de la presentación', null])
    assert.equal(createSalesRepository(migrated).getItem(41).barcode, '1234')
    assert.equal(createSalesRepository(migrated).getItem(42).name, 'Legado')
    const erase = deletionFor(inventory, 'product', 31, 42)
    assert.equal(inventory.deleteProduct(erase.input).ok, true)
  } finally {
    migrated.close()
  }
  const reopened = openDatabase(filename)
  try {
    const inventory = createInventoryService(createInventoryRepository(reopened))
    assert.deepEqual(inventory.list().products[0].items.map(item => [item.id, item.name, item.formatReference]), [[41, 'Legado editado', 1.25]])
    assert.equal(createSalesRepository(reopened).listLines(61)[0].itemId, 42)
    assert.equal(createSalesRepository(reopened).listLines(61)[0].cost, 950)
    assert.equal(inventory.history({ itemId: 42 }).item[0].id, 51)
    assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    reopened.close()
  }
})

test('eliminar una categoría anterior conserva presentaciones movidas a otra categoría', (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const other = inventory.saveCategory({ name: 'Destino' }).item
  const created = inventory.saveProduct({ ...product, categoryId: other.id }).item
  const itemId = created.items[0].id
  db.prepare('UPDATE inventory_products SET category_id = ? WHERE id = ?').run(product.categoryId, created.id)
  db.prepare('UPDATE inventory_items SET category_id = ? WHERE id = ?').run(other.id, itemId)
  const erase = deletionFor(inventory, 'category', product.categoryId)
  assert.equal(erase.preview.count, 0)
  assert.equal(inventory.deleteCategory(erase.input).ok, true)
  assert.equal(repository.findCategory(product.categoryId), undefined)
  assert.equal(repository.findProduct(created.id).categoryId, product.categoryId)
  assert.equal(repository.findItem(itemId).categoryId, other.id)
  assert.equal(repository.findProduct(created.id).active, 1)
  assert.equal(inventory.history({ itemId }).item[0].kind, 'initial')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})
