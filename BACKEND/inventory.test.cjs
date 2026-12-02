const assert = require('node:assert/strict')
const test = require('node:test')
const { openDatabase } = require('./database.cjs')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const inventory = createInventoryService(createInventoryRepository(db))
  const categoryId = inventory.saveCategory({ name: 'Prueba' }).item.id
  const item = { sku: 'PRUEBA', cost: '6400', price: '16000', stock: '4', minimumStock: '2' }
  const product = { name: 'Prueba', categoryId, measureId: 1, items: [item] }
  return { db, inventory, product, item }
}

test('calcula margen, costo ponderado y ajustes sin alterar el precio', (t) => {
  const { inventory, product, item } = fixture(t)
  const created = inventory.saveProduct({
    ...product, items: [{ ...item, price: '0', priceMode: 'margin', margin: '60' }],
  }).item
  assert.equal(created.price, 16000)
  assert.equal(created.margin, 60)
  const itemId = created.items[0].id
  const restock = { itemId, quantity: '4', cost: '8000', reason: 'Ingreso', operationKey: 'reposicion-00000001' }
  assert.equal(inventory.restock({ ...restock, quantity: '0,5' }).ok, false)
  const restocked = inventory.restock(restock).item
  assert.equal(inventory.restock(restock).item.stock, 8)
  assert.deepEqual([restocked.stock, restocked.cost, restocked.price, restocked.margin], [8, 7200, 16000, 55])
  const editedDraft = { ...product, id: created.id, revision: restocked.revision,
    items: [{ ...item, id: itemId, stock: '7', cost: '7200' }] }
  assert.equal(inventory.saveProduct(editedDraft).ok, false)
  editedDraft.items[0].reason = 'Recuento'
  const corrected = inventory.saveProduct(editedDraft).item
  assert.deepEqual([corrected.stock, corrected.cost, corrected.price], [7, 7200, 16000])
  assert.deepEqual(inventory.history({ itemId }).item.map(({ kind }) => kind), ['adjustment', 'restock', 'initial'])
  assert.equal(inventory.saveProduct(editedDraft).ok, false)
})

test('aísla variantes, impide duplicados y conserva consistencia ante fallos', (t) => {
  const { db, inventory, product, item } = fixture(t)
  const variant = { ...item, valueOne: 'Rojo' }
  assert.equal(inventory.saveProduct({
    ...product, attributeOne: 'Color', items: [variant, { ...variant, sku: 'OTRO', valueOne: 'ROJO' }],
  }).ok, false)
  assert.equal(inventory.list().products.length, 0)
  const saved = inventory.saveProduct({
    ...product, attributeOne: 'Color', items: [variant, { ...variant, sku: 'OTRO', valueOne: 'Verde' }],
  }).item
  const itemId = saved.items[0].id
  assert.equal(inventory.saveCategory({ id: product.categoryId, name: 'Prueba', active: false }).ok, false)
  db.exec("CREATE TEMP TRIGGER fail_history BEFORE INSERT ON inventory_movements BEGIN SELECT RAISE(ABORT, 'fail'); END")
  const restock = { itemId, quantity: '2', cost: '9000', reason: 'Reposición', operationKey: 'reposicion-00000002' }
  assert.throws(() => inventory.restock(restock), /fail/)
  assert.deepEqual(inventory.list().products[0].items.map(({ stock }) => stock), [4, 4])
  db.exec('DROP TRIGGER fail_history')
  assert.equal(inventory.restock(restock).ok, true)
  assert.deepEqual(inventory.list().products[0].items.map(({ stock }) => stock), [6, 4])
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
})
