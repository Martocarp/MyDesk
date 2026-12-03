const saleColumns = `
  id, type, debtor, note, subtotal_cents AS subtotal, discount_cents AS discount,
  surcharge_cents AS surcharge, total_cents AS total, canceled_at AS canceledAt,
  cancel_reason AS cancelReason, settlement_pending AS settlementPending, created_at AS createdAt
`
const catalogColumns = `
  i.id, i.product_id AS productId, i.sku, i.barcode, i.value_one AS valueOne, i.value_two AS valueTwo,
  i.price_cents AS price, i.cost_cents AS cost, i.stock_units AS stock, COALESCE(i.name, p.name) AS name, c.name AS category,
  m.fractional, (i.active AND p.active AND c.active) AS active
`
const catalogJoins = `
  FROM inventory_items i JOIN inventory_products p ON p.id = i.product_id
  JOIN inventory_categories c ON c.id = COALESCE(i.category_id, p.category_id)
  JOIN inventory_measures m ON m.id = COALESCE(i.measure_id, p.measure_id)
`

function createSalesRepository(database) {
  const getCart = database.prepare('SELECT revision, draft FROM sale_cart WHERE id = 1')
  const setCart = database.prepare('UPDATE sale_cart SET draft = ?, revision = revision + 1 WHERE id = 1')
  const itemById = database.prepare(`SELECT ${catalogColumns} ${catalogJoins} WHERE i.id = ?`)
  const catalog = database.prepare(`SELECT ${catalogColumns} ${catalogJoins} WHERE i.active = 1 AND p.active = 1 AND c.active = 1 ORDER BY p.name COLLATE NOCASE, i.id`)
  const saleById = database.prepare(`SELECT ${saleColumns} FROM sales WHERE id = ?`)
  const saleByKey = database.prepare('SELECT id FROM sales WHERE operation_key = ?')
  const salesPage = database.prepare(`SELECT ${saleColumns} FROM sales WHERE id < ? ORDER BY id DESC LIMIT 40`)
  const debtPage = database.prepare(`
    SELECT ${saleColumns} FROM sales WHERE id < ? AND type = 'debt' AND canceled_at IS NULL
      AND total_cents > (SELECT COALESCE(SUM(amount_cents), 0) FROM sale_payments WHERE sale_id = sales.id)
    ORDER BY id DESC LIMIT 40
  `)
  const lines = database.prepare(`
    SELECT item_id AS itemId, product_name AS name, category_name AS category, variant_name AS variant, sku,
      quantity_units AS quantity, unit_price_cents AS price, unit_cost_cents AS cost, subtotal_cents AS subtotal
    FROM sale_lines WHERE sale_id = ? ORDER BY id
  `)
  const payments = database.prepare(`
    SELECT id, method, amount_cents AS amount, attachment_name AS attachmentName, created_at AS createdAt
    FROM sale_payments WHERE sale_id = ? ORDER BY id
  `)
  const paymentTotal = database.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM sale_payments WHERE sale_id = ?')
  const insertSale = database.prepare(`
    INSERT INTO sales (operation_key, type, debtor, note, subtotal_cents, discount_cents, surcharge_cents, total_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `)
  const insertLine = database.prepare(`
    INSERT INTO sale_lines (sale_id, item_id, product_name, category_name, variant_name, sku, quantity_units,
      unit_price_cents, unit_cost_cents, subtotal_cents, cost_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const batchByKey = database.prepare('SELECT sale_id AS saleId FROM sale_payment_batches WHERE operation_key = ?')
  const insertBatch = database.prepare('INSERT INTO sale_payment_batches (operation_key, sale_id, kind) VALUES (?, ?, ?) RETURNING id')
  const insertPayment = database.prepare(`
    INSERT INTO sale_payments (batch_id, sale_id, cash_movement_id, method, amount_cents, attachment_name, attachment)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const attachment = database.prepare('SELECT attachment_name AS name, attachment AS bytes FROM sale_payments WHERE id = ?')
  const cancelSale = database.prepare(`
    UPDATE sales SET canceled_at = CURRENT_TIMESTAMP, cancel_reason = ?, settlement_pending = 1 WHERE id = ?
  `)

  return {
    getCart: () => { const item = getCart.get(); return { revision: item.revision, ...JSON.parse(item.draft) } },
    setCart: (draft) => setCart.run(JSON.stringify(draft)),
    getItem: (id) => itemById.get(id),
    listCatalog: () => catalog.all(),
    getSale: (id) => saleById.get(id),
    getSaleByKey: (key) => saleByKey.get(key),
    listSales: (before, debtOnly) => (debtOnly ? debtPage : salesPage).all(before),
    listLines: (id) => lines.all(id),
    listPayments: (id) => payments.all(id),
    getPaid: (id) => paymentTotal.get(id).total,
    createSale: (key, type, debtor, cart) =>
      insertSale.get(key, type, debtor, cart.note, cart.subtotal, cart.discount, cart.surcharge, cart.total).id,
    createLine: (saleId, line) => insertLine.run(saleId, line.id, line.name, line.category, line.variant, line.sku,
      line.quantity, line.price, line.cost, line.subtotal, line.costSubtotal),
    getPaymentBatch: (key) => batchByKey.get(key),
    createBatch: (key, saleId, kind) => insertBatch.get(key, saleId, kind).id,
    createPayment: (batchId, saleId, movementId, payment) => insertPayment.run(
      batchId, saleId, movementId, payment.method, payment.amount, payment.attachmentName, payment.attachment,
    ),
    getAttachment: (id) => attachment.get(id),
    cancelSale: (id, reason) => cancelSale.run(reason, id),
  }
}

module.exports = { createSalesRepository }
