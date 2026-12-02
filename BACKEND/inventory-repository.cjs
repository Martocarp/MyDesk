const { transaction } = require('./database.cjs')

const productColumns = `
  id, revision, category_id AS categoryId, measure_id AS measureId, name, description, brand,
  attribute_one AS attributeOne, attribute_two AS attributeTwo, active
`
const itemColumns = `
  id, product_id AS productId, value_one AS valueOne, value_two AS valueTwo, sku, barcode,
  cost_cents AS costCents, price_cents AS priceCents, stock_units AS stockUnits,
  minimum_units AS minimumUnits, cost_updated_at AS costUpdatedAt, active
`

function createInventoryRepository(database) {
  const categories = database.prepare('SELECT id, name, active FROM inventory_categories')
  const categoryById = database.prepare('SELECT id, name, active FROM inventory_categories WHERE id = ?')
  const activeProducts = database.prepare('SELECT 1 FROM inventory_products WHERE category_id = ? AND active = 1 LIMIT 1')
  const insertCategory = database.prepare(`
    INSERT INTO inventory_categories (name, name_key) VALUES (?, ?) RETURNING id, name, active
  `)
  const updateCategory = database.prepare(`
    UPDATE inventory_categories SET name = ?, name_key = ?, active = ? WHERE id = ? RETURNING id, name, active
  `)
  const measures = database.prepare('SELECT id, name, fractional FROM inventory_measures ORDER BY id')
  const measureById = database.prepare('SELECT id, name, fractional FROM inventory_measures WHERE id = ?')
  const insertMeasure = database.prepare('INSERT INTO inventory_measures (name, fractional) VALUES (?, ?) RETURNING id, name, fractional')
  const products = database.prepare(`SELECT ${productColumns} FROM inventory_products`)
  const productById = database.prepare(`SELECT ${productColumns} FROM inventory_products WHERE id = ?`)
  const insertProduct = database.prepare(`
    INSERT INTO inventory_products (category_id, measure_id, name, description, brand, attribute_one, attribute_two, active)
    VALUES ($categoryId, $measureId, $name, $description, $brand, $attributeOne, $attributeTwo, $active)
    RETURNING ${productColumns}
  `)
  const updateProduct = database.prepare(`
    UPDATE inventory_products SET category_id = $categoryId, measure_id = $measureId, name = $name,
      description = $description, brand = $brand, attribute_one = $attributeOne,
      attribute_two = $attributeTwo, active = $active, revision = revision + 1
    WHERE id = $id RETURNING ${productColumns}
  `)
  const items = database.prepare(`SELECT ${itemColumns} FROM inventory_items ORDER BY id`)
  const itemsByProduct = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE product_id = ? ORDER BY id`)
  const itemById = database.prepare(`SELECT ${itemColumns} FROM inventory_items WHERE id = ?`)
  const insertItem = database.prepare(`
    INSERT INTO inventory_items (product_id, value_one, value_two, variant_key, sku, sku_key,
      barcode, cost_cents, price_cents, stock_units, minimum_units, cost_updated_at, active)
    VALUES ($productId, $valueOne, $valueTwo, $variantKey, $sku, $skuKey, $barcode, $costCents,
      $priceCents, $stockUnits, $minimumUnits, CURRENT_TIMESTAMP, $active)
    RETURNING ${itemColumns}
  `)
  const updateItem = database.prepare(`
    UPDATE inventory_items SET product_id = $productId, value_one = $valueOne, value_two = $valueTwo,
      variant_key = $variantKey, sku = $sku, sku_key = $skuKey, barcode = $barcode, price_cents = $priceCents,
      cost_updated_at = CASE WHEN cost_cents <> $costCents THEN CURRENT_TIMESTAMP ELSE cost_updated_at END,
      cost_cents = $costCents, stock_units = $stockUnits, minimum_units = $minimumUnits, active = $active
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

  return {
    transaction: (action) => transaction(database, action),
    list: () => transaction(database, () => ({
      categories: categories.all(), measures: measures.all(), products: products.all(), items: items.all(),
    }), false),
    findCategory: (id) => categoryById.get(id),
    hasActiveProducts: (id) => Boolean(activeProducts.get(id)),
    addCategory: (name, key) => insertCategory.get(name, key),
    renameCategory: (id, name, key, active) => updateCategory.get(name, key, active, id),
    addMeasure: (name, fractional) => insertMeasure.get(name, fractional),
    findMeasure: (id) => measureById.get(id),
    findProduct: (id) => productById.get(id),
    findItems: (id) => itemsByProduct.all(id),
    findItem: (id) => itemById.get(id),
    addProduct: (input) => insertProduct.get(input),
    updateProduct: (id, input) => updateProduct.get({ ...input, id }),
    addItem: (input) => insertItem.get(input),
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
  }
}

module.exports = { createInventoryRepository }
