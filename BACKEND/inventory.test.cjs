const assert = require('node:assert/strict')
const test = require('node:test')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { openDatabase, schemaVersion } = require('./database.cjs')
const { createCashRepository } = require('./cash-repository.cjs')
const { createSalesRepository } = require('./sales-repository.cjs')
const { createSalesService } = require('./sales-service.cjs')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const repository = createInventoryRepository(db)
  const inventory = createInventoryService(repository)
  const categoryId = inventory.saveCategory({ name: 'Prueba' }).item.id
  const product = { name: 'Prueba', categoryId, measureId: 1, sku: 'PRUEBA', cost: '6400', price: '16000', stock: '4', minimumStock: '2' }
  return { db, repository, inventory, product }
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

test('elimina físicamente sin historial y exige un retiro explícito con ventas o movimientos', (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const sales = createSalesService(db, createSalesRepository(db), createCashRepository(db), repository)
  const empty = { ...product, sku: '', stock: '0' }
  const draft = inventory.saveProduct(empty).item
  assert.equal(inventory.deleteProduct(draft).ok, true)
  assert.equal(repository.findItem(draft.items[0].id), undefined)
  const replacement = inventory.saveProduct(empty).item
  assert.ok(replacement.id > draft.id && replacement.items[0].id > draft.items[0].id)
  const historic = inventory.saveProduct(product).item
  const itemId = historic.items[0].id
  assert.equal(inventory.deleteProduct(historic).retirementRequired, true)
  assert.equal(repository.findProduct(historic.id).active, 1)
  const cart = sales.saveCart({ revision: sales.getRegister().draft.revision, lines: [{ itemId, quantity: '1' }] }).data
  const sale = sales.checkout({ operationKey: 'inventario-deuda-001', type: 'debt', debtor: 'Prueba',
    revision: cart.draft.revision, expectedTotal: cart.totals.total, payments: [] }).data.sale
  const current = inventory.list().products.find(row => row.id === historic.id)
  assert.equal(inventory.deleteProduct(historic).ok, false)
  const blocked = inventory.deleteProduct(current)
  assert.deepEqual([blocked.ok, blocked.retirementRequired, repository.findProduct(historic.id).active], [false, true, 1])
  assert.equal(inventory.deleteProduct({ ...current, retire: true }).ok, true)
  assert.equal(repository.findProduct(historic.id).active, 0)
  assert.deepEqual(sales.listSales().data, [sale])
  assert.deepEqual(inventory.history({ itemId }).item.map(({ kind }) => kind), ['sale', 'initial'])
  assert.ok(!sales.getRegister().catalog.some(item => item.id === itemId))
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('revierte un retiro de categoría si falla alguna escritura', (t) => {
  const { db, repository, inventory, product } = fixture(t)
  const first = inventory.saveProduct(product).item
  const second = inventory.saveProduct({ ...product, sku: 'SIN-STOCK', stock: '0' }).item
  const category = inventory.list().categories[0]
  const deletion = { id: category.id, name: category.name, productIds: [first.id, second.id] }
  assert.equal(inventory.deleteCategory({ ...deletion, productIds: [first.id] }).ok, false)
  db.exec("CREATE TEMP TRIGGER fail_category BEFORE UPDATE ON inventory_categories BEGIN SELECT RAISE(ABORT, 'fail'); END")
  assert.throws(() => inventory.deleteCategory(deletion), /fail/)
  assert.ok(repository.findProduct(second.id))
  assert.equal(repository.findProduct(first.id).active, 1)
  db.exec('DROP TRIGGER fail_category')
  assert.equal(inventory.deleteCategory(deletion).ok, true)
  assert.equal(repository.findProduct(second.id), undefined)
  assert.equal(repository.findCategory(category.id).active, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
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
    assert.equal(inventory.deleteProduct({ id: 31, itemId: 42, revision: result.item.revision }).ok, true)
  } finally {
    migrated.close()
  }
  const reopened = openDatabase(filename)
  try {
    const inventory = createInventoryService(createInventoryRepository(reopened))
    assert.deepEqual(inventory.list().products[0].items.map(item => [item.id, item.name, item.formatReference]), [[41, 'Legado editado', 1.25]])
    assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    reopened.close()
  }
})
