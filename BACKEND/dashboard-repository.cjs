function createDashboardRepository(database) {
  const sales = database.prepare(`
    SELECT id, subtotal_cents AS subtotal, total_cents AS total, date(created_at, 'localtime') AS day
    FROM sales WHERE created_at >= ? AND created_at < ? AND canceled_at IS NULL ORDER BY id
  `)
  const lines = database.prepare(`
    SELECT l.sale_id AS saleId, i.product_id AS productId, l.product_name AS name, l.category_name AS category,
      l.quantity_units AS quantity, l.subtotal_cents AS subtotal, l.cost_cents AS cost
    FROM sale_lines l JOIN sales s ON s.id = l.sale_id JOIN inventory_items i ON i.id = l.item_id
    WHERE s.created_at >= ? AND s.created_at < ? AND s.canceled_at IS NULL ORDER BY l.sale_id, l.id
  `)
  const payments = database.prepare(`
    SELECT p.method, b.kind, SUM(p.amount_cents) AS amount
    FROM sale_payments p JOIN sale_payment_batches b ON b.id = p.batch_id
    WHERE p.created_at >= ? AND p.created_at < ? GROUP BY p.method, b.kind
  `)
  const income = database.prepare(`
    SELECT date(created_at, 'localtime') AS day, SUM(amount_cents) AS amount
    FROM cash_movements WHERE created_at >= ? AND created_at < ? AND direction = 1 GROUP BY day ORDER BY day
  `)
  const debts = database.prepare(`
    SELECT s.id, s.debtor, s.created_at AS createdAt, s.total_cents - COALESCE(SUM(p.amount_cents), 0) AS balance
    FROM sales s LEFT JOIN sale_payments p ON p.sale_id = s.id
    WHERE s.type = 'debt' AND s.canceled_at IS NULL GROUP BY s.id HAVING balance > 0
    ORDER BY s.id DESC
  `)
  const products = database.prepare(`
    SELECT id, name FROM inventory_products WHERE active = 1 ORDER BY name COLLATE NOCASE, id
  `)
  const alerts = database.prepare(`
    SELECT i.id, i.sku, COALESCE(i.name, p.name) AS name, i.value_one AS valueOne, i.value_two AS valueTwo, i.stock_units AS stock,
      i.minimum_units AS minimum, i.cost_updated_at AS costUpdatedAt,
      (i.stock_units <= i.minimum_units) AS low, (i.cost_updated_at IS NULL OR i.cost_updated_at <= datetime('now', '-7 days')) AS stale
    FROM inventory_items i JOIN inventory_products p ON p.id = i.product_id
    WHERE p.active = 1 AND i.active = 1 ORDER BY p.name COLLATE NOCASE, i.id
  `)
  return {
    sales: (start, end) => sales.all(start, end),
    lines: (start, end) => lines.all(start, end),
    payments: (start, end) => payments.all(start, end),
    income: (start, end) => income.all(start, end),
    debts: () => debts.all(),
    products: () => products.all(),
    alerts: () => alerts.all(),
  }
}

module.exports = { createDashboardRepository }
