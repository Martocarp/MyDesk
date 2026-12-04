const { transaction } = require('../database/database.cjs')

const productColumns = `
  id, revision, category_id AS categoryId, measure_id AS measureId, name, description, brand,
  attribute_one AS attributeOne, active
`
const itemColumns = `
  id, product_id AS productId, value_one AS valueOne, value_two AS valueTwo, sku, barcode,
  cost_cents AS costCents, price_cents AS priceCents, stock_units AS stockUnits,
  minimum_units AS minimumUnits, cost_updated_at AS costUpdatedAt, name, brand,
  category_id AS categoryId, measure_id AS measureId, format_id AS formatId,
  format_reference AS formatReference, active, retired
`

function createInventoryRepository(database) {
  const nextId = database.prepare('UPDATE inventory_ids SET last_id = last_id + 1 WHERE entity = ? RETURNING last_id')
  const categories = database.prepare('SELECT id, name, active FROM inventory_categories WHERE is_combo_category = 0 AND deleted_at IS NULL')
  const categoryById = database.prepare('SELECT id, name, active FROM inventory_categories WHERE id = ? AND is_combo_category = 0 AND deleted_at IS NULL')
  const comboCategory = database.prepare('SELECT id FROM inventory_categories WHERE is_combo_category = 1')
  const addComboCategory = database.prepare(`
    INSERT INTO inventory_categories (id, name, name_key, is_combo_category)
    VALUES (?, 'COMBOS', char(0) || 'combos', 1) RETURNING id
  `)
  const categoryProducts = database.prepare(`
    SELECT DISTINCT p.id, p.revision, p.category_id AS categoryId
    FROM inventory_items i JOIN inventory_products p ON p.id = i.product_id
    WHERE COALESCE(i.category_id, p.category_id) = ? AND i.deleted_at IS NULL AND p.deleted_at IS NULL
    ORDER BY p.id
  `)
  const insertCategory = database.prepare(`
    INSERT INTO inventory_categories (id, name, name_key) VALUES (?, ?, ?) RETURNING id, name, active
  `)
  const updateCategory = database.prepare(`
    UPDATE inventory_categories SET name = ?, name_key = ? WHERE id = ? RETURNING id, name, active
  `)
  const formats = database.prepare('SELECT id, name FROM inventory_formats ORDER BY name_key')
  const formatById = database.prepare('SELECT id FROM inventory_formats WHERE id = ?')
  const formatByKey = database.prepare('SELECT id FROM inventory_formats WHERE name_key = ?')
  const insertFormat = database.prepare('INSERT INTO inventory_formats (name, name_key) VALUES (?, ?) RETURNING id')
  const measureById = database.prepare('SELECT id, name, fractional FROM inventory_measures WHERE id = ?')
  const products = database.prepare(`SELECT ${productColumns} FROM inventory_products WHERE is_combo = 0 AND deleted_at IS NULL`)
  const productById = database.prepare(`SELECT ${productColumns} FROM inventory_products WHERE id = ? AND is_combo = 0 AND deleted_at IS NULL`)
  const insertProduct = database.prepare(`
    INSERT INTO inventory_products (id, category_id, measure_id, name, description, brand, attribute_one, attribute_two, active, is_combo)
    VALUES ($id, $categoryId, $measureId, $name, '', $brand, '', '', $active, $isCombo)
    RETURNING ${productColumns}
  `)
  const updateProduct = database.prepare(`
    UPDATE inventory_products SET category_id = $categoryId, measure_id = $measureId, name = $name,
      brand = $brand, active = $active, revision = revision + 1
    WHERE id = $id RETURNING ${productColumns}
  `)
  const physicalItem = 'product_id IN (SELECT id FROM inventory_products WHERE is_combo = 0)'
  const items = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE ${physicalItem} AND deleted_at IS NULL ORDER BY id`)
  const itemsByProduct = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE product_id = ? AND ${physicalItem} AND deleted_at IS NULL ORDER BY id`)
  const itemById = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE id = ? AND ${physicalItem} AND deleted_at IS NULL`)
  const stockItemById = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE id = ? AND ${physicalItem}`)
  const skuExists = database.prepare('SELECT 1 FROM inventory_items WHERE sku_key = ? AND deleted_at IS NULL')
  const insertItem = database.prepare(`
    INSERT INTO inventory_items (id, product_id, value_one, value_two, variant_key, sku, sku_key,
      cost_cents, price_cents, stock_units, minimum_units, cost_updated_at, active, name, brand, category_id, measure_id, format_id, format_reference)
    VALUES ($id, $productId, '', '', '["",""]', $sku, $skuKey, $costCents,
      $priceCents, $stockUnits, $minimumUnits, CURRENT_TIMESTAMP, 1, $name, $brand, $categoryId, $measureId, $formatId, $formatReference)
    RETURNING ${itemColumns}
  `)
  const updateItem = database.prepare(`
    UPDATE inventory_items SET sku = $sku, sku_key = $skuKey, price_cents = $priceCents,
      cost_updated_at = CASE WHEN cost_cents <> $costCents THEN CURRENT_TIMESTAMP ELSE cost_updated_at END,
      cost_cents = $costCents, stock_units = $stockUnits, minimum_units = $minimumUnits,
      name = $name, brand = $brand, category_id = $categoryId, measure_id = $measureId,
      format_id = $formatId, format_reference = $formatReference
    WHERE id = $id RETURNING ${itemColumns}
  `)
  const bumpProduct = database.prepare('UPDATE inventory_products SET revision = revision + 1 WHERE id = ?')
  const updateStock = database.prepare(`
    UPDATE inventory_items SET stock_units = ?, cost_cents = ?,
      cost_updated_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE cost_updated_at END
    WHERE id = ? RETURNING ${itemColumns}
  `)
  const insertMovement = database.prepare(`
    INSERT INTO inventory_movements (item_id, kind, stock_before, stock_after, cost_before, cost_after, acquisition_cost, reason, operation_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const movementByKey = database.prepare('SELECT item_id AS itemId FROM inventory_movements WHERE operation_key = ?')
  const movementHistory = database.prepare(`
    SELECT id, kind, stock_before AS stockBefore, stock_after AS stockAfter, cost_before AS costBefore,
      cost_after AS costAfter, acquisition_cost AS acquisitionCost, reason, created_at AS createdAt
    FROM inventory_movements WHERE item_id = ? AND id < ? ORDER BY id DESC LIMIT 100
  `)

  const setItemActive = database.prepare('UPDATE inventory_items SET active = ?, retired = CASE WHEN ? THEN 0 ELSE retired END WHERE id = ?')
  const setProductActive = database.prepare('UPDATE inventory_products SET active = ?, revision = revision + 1 WHERE id = ?')
  const deleteItem = database.prepare('UPDATE inventory_items SET active = 0, deleted_at = CURRENT_TIMESTAMP WHERE id = ?')
  const deleteProduct = database.prepare('UPDATE inventory_products SET active = 0, deleted_at = CURRENT_TIMESTAMP, revision = revision + 1 WHERE id = ?')
  const deleteCategory = database.prepare('UPDATE inventory_categories SET active = 0, deleted_at = CURRENT_TIMESTAMP WHERE id = ?')
  const setCategoryActive = database.prepare('UPDATE inventory_categories SET active = ? WHERE id = ?')

  return {
    transaction: (action, writable) => transaction(database, action, writable),
    list: () => transaction(database, () => ({
      categories: categories.all(), formats: formats.all(), products: products.all(), items: items.all(),
    }), false),
    options: () => ({ categories: categories.all(), formats: formats.all() }),
    findCategory: (id) => categoryById.get(id),
    getOrCreateComboCategory: () => comboCategory.get() ?? addComboCategory.get(nextId.get('category').last_id),
    categoryProducts: (id) => categoryProducts.all(id),
    addCategory: (name, key) => insertCategory.get(nextId.get('category').last_id, name, key),
    renameCategory: (id, name, key) => updateCategory.get(name, key, id),
    setCategoryActive: (id, active) => setCategoryActive.run(active, id),
    findMeasure: (id) => measureById.get(id),
    findFormat: (id) => formatById.get(id),
    getOrCreateFormat: (name, key) => formatByKey.get(key) ?? insertFormat.get(name, key),
    findProduct: (id) => productById.get(id),
    findItems: (id) => itemsByProduct.all(id),
    findItem: (id) => itemById.get(id),
    findStockItem: (id) => stockItemById.get(id),
    addProduct: (input) => insertProduct.get({ isCombo: 0, ...input, id: nextId.get('product').last_id }),
    updateProduct: (id, input) => updateProduct.get({ ...input, id }),
    bumpProduct: (id) => bumpProduct.run(id),
    addItem: (input) => insertItem.get({ ...input, id: nextId.get('item').last_id }),
    updateItem: (id, input) => updateItem.get({ ...input, id }),
    updateStock: (id, stock, cost, updateCostDate) => {
      const item = updateStock.get(stock, cost, Number(updateCostDate), id)
      bumpProduct.run(item.productId)
      return item
    },
    findMovement: (key) => movementByKey.get(key),
    recordMovement: (kind, previous, current, reason, acquisitionCost = null, operationKey = null) => insertMovement.run(
      current.id, kind, previous?.stockUnits ?? 0, current.stockUnits, previous?.costCents ?? 0,
      current.costCents, acquisitionCost, reason, operationKey,
    ),
    history: (id, before) => movementHistory.all(id, before),
    hasSku: (sku) => Boolean(skuExists.get(sku)),
    setItemActive: (id, active) => setItemActive.run(active, active, id),
    setProductActive: (id, active) => setProductActive.run(active, id),
    deleteItem: (id) => deleteItem.run(id),
    deleteProduct: (id) => deleteProduct.run(id),
    deleteCategory: (id) => deleteCategory.run(id),
  }
}

module.exports = { createInventoryRepository }
