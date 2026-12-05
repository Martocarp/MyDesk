const comboColumns = `
  i.id, p.id AS productId, p.revision, p.name, i.sku, i.price_cents AS price,
  c.discount_mode AS discountMode, c.discount_value AS discountValue, c.discount_cents AS discount,
  p.active AS active, 'COMBOS' AS category
`
const comboSource = `
  FROM inventory_combos c JOIN inventory_items i ON i.id = c.item_id
  JOIN inventory_products p ON p.id = i.product_id
  WHERE p.is_combo = 1 AND p.deleted_at IS NULL AND i.deleted_at IS NULL
`
const componentColumns = `
  i.id AS itemId, p.id AS productId, COALESCE(i.name, p.name) AS name,
  i.value_one AS valueOne, i.value_two AS valueTwo, i.sku, COALESCE(i.brand, p.brand) AS brand, i.cost_cents AS cost,
  i.price_cents AS price, i.stock_units AS stock, m.fractional,
  (i.deleted_at IS NOT NULL OR p.deleted_at IS NOT NULL OR c.deleted_at IS NOT NULL) AS deleted,
  (i.active AND p.active AND c.active) AS active
`
const componentSource = `
  JOIN inventory_products p ON p.id = i.product_id
  JOIN inventory_categories c ON c.id = COALESCE(i.category_id, p.category_id)
  JOIN inventory_measures m ON m.id = COALESCE(i.measure_id, p.measure_id)
  WHERE p.is_combo = 0
`

function createCombosRepository(database) {
  const list = database.prepare(`SELECT ${comboColumns} ${comboSource} ORDER BY p.name COLLATE NOCASE, i.id`)
  const get = database.prepare(`SELECT ${comboColumns} ${comboSource} AND i.id = ?`)
  const components = `SELECT q.combo_item_id AS comboId, q.quantity_units AS quantity, ${componentColumns}
    FROM inventory_combo_components q JOIN inventory_items i ON i.id = q.item_id
    JOIN inventory_items combo ON combo.id = q.combo_item_id AND combo.deleted_at IS NULL ${componentSource}`
  const listComponents = database.prepare(`${components} ORDER BY q.combo_item_id, i.id`)
  const getComponents = database.prepare(`${components} AND q.combo_item_id = ? ORDER BY i.id`)
  const component = database.prepare(`SELECT ${componentColumns} FROM inventory_items i ${componentSource} AND i.id = ?`)
  const choices = database.prepare(`SELECT ${componentColumns} FROM inventory_items i ${componentSource}
    AND i.deleted_at IS NULL AND p.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY COALESCE(i.name, p.name), i.id`)
  const save = database.prepare(`
    INSERT INTO inventory_combos (item_id, discount_mode, discount_value, discount_cents) VALUES (?, ?, ?, ?)
    ON CONFLICT(item_id) DO UPDATE SET discount_mode = excluded.discount_mode,
      discount_value = excluded.discount_value, discount_cents = excluded.discount_cents
  `)
  const clear = database.prepare('DELETE FROM inventory_combo_components WHERE combo_item_id = ?')
  const add = database.prepare('INSERT INTO inventory_combo_components (combo_item_id, item_id, quantity_units) VALUES (?, ?, ?)')

  return {
    list: () => list.all(), get: id => get.get(id), component: id => component.get(id), choices: () => choices.all(),
    listComponents: () => listComponents.all(), getComponents: id => getComponents.all(id),
    save: (id, mode, value, discount, rows) => {
      save.run(id, mode, value, discount)
      clear.run(id)
      for (const row of rows) add.run(id, row.itemId, row.quantity)
    },
  }
}

module.exports = { createCombosRepository }
