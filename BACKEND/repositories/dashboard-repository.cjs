const { creditedPayment } = require('./sales-repository.cjs')
const { exact, compact } = require('../utils/exact-integers.cjs')

function createDashboardRepository(database) {
  const sales = database.prepare(`
    SELECT id, subtotal_cents AS subtotal, total_cents AS total, date(created_at, 'localtime') AS day
    FROM sales WHERE created_at >= ? AND created_at < ? AND canceled_at IS NULL ORDER BY id
  `)
  const lines = database.prepare(`
    SELECT l.sale_id AS saleId, i.product_id AS productId, l.product_name AS name, l.category_name AS category,
      l.combo_snapshot IS NOT NULL AS bundle,
      l.quantity_units AS quantity, l.subtotal_cents AS subtotal, l.cost_cents AS cost
    FROM sale_lines l JOIN sales s ON s.id = l.sale_id JOIN inventory_items i ON i.id = l.item_id
    WHERE s.created_at >= ? AND s.created_at < ? AND s.canceled_at IS NULL ORDER BY l.sale_id, l.id
  `)
  const payments = exact(database.prepare(`
    SELECT p.method, MAX(p.payment_method_id) AS methodId, p.payment_method_name AS methodName, b.kind, SUM(p.amount_cents) AS amount
    FROM sale_payments p JOIN sale_payment_batches b ON b.id = p.batch_id
    WHERE p.created_at >= ? AND p.created_at < ? GROUP BY p.method, p.payment_method_name, b.kind
  `))
  const income = exact(database.prepare(`
    SELECT date(created_at, 'localtime') AS day, SUM(amount_cents) AS amount
    FROM cash_movements WHERE created_at >= ? AND created_at < ? AND direction = 1
      AND concept <> 'internal_transfer' GROUP BY day ORDER BY day
  `))
  const outstanding = `
    SELECT s.id, s.debtor, s.created_at AS createdAt, s.total_cents - COALESCE(SUM(${creditedPayment}), 0) AS balance
    FROM sales s LEFT JOIN sale_payments p ON p.sale_id = s.id LEFT JOIN sale_payment_batches b ON b.id = p.batch_id
    WHERE s.type = 'debt' AND s.canceled_at IS NULL GROUP BY s.id HAVING balance > 0
  `
  const debts = database.prepare(outstanding + ' ORDER BY s.id DESC')
  const debtsPreview = exact(database.prepare(`
    WITH outstanding AS (${outstanding})
    SELECT id, debtor, createdAt, balance, COUNT(*) OVER() AS totalCount,
      SUM(CASE WHEN createdAt >= ? AND createdAt < ? THEN balance ELSE 0 END) OVER() AS periodBalance
    FROM outstanding ORDER BY id DESC LIMIT 12
  `))
  const products = database.prepare(`
    SELECT p.id, p.name FROM inventory_products p
    WHERE p.active = 1 AND p.is_combo = 0 AND p.deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM inventory_items i JOIN inventory_categories c ON c.id = COALESCE(i.category_id, p.category_id)
      WHERE i.product_id = p.id AND i.active = 1 AND i.deleted_at IS NULL AND c.active = 1 AND c.deleted_at IS NULL
    ) ORDER BY p.name COLLATE NOCASE, p.id
  `)
  const alerts = database.prepare(`
    SELECT i.id, i.sku, COALESCE(i.name, p.name) AS name, i.value_one AS valueOne, i.value_two AS valueTwo, i.stock_units AS stock,
      i.minimum_units AS minimum, i.cost_updated_at AS costUpdatedAt,
      (i.stock_units <= i.minimum_units) AS low, (i.cost_updated_at IS NULL OR i.cost_updated_at <= datetime('now', '-7 days')) AS stale
    FROM inventory_items i JOIN inventory_products p ON p.id = i.product_id
    JOIN inventory_categories c ON c.id = COALESCE(i.category_id, p.category_id)
    WHERE p.active = 1 AND p.is_combo = 0 AND i.active = 1 AND c.active = 1
      AND p.deleted_at IS NULL AND i.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY p.name COLLATE NOCASE, i.id
  `)
  return {
    sales: (start, end) => sales.all(start, end),
    lines: (start, end) => lines.all(start, end),
    payments: (start, end) => payments.all(start, end),
    income: (start, end) => income.all(start, end).map(row => ({ ...row, amount: compact(row.amount) })),
    debts: () => debts.all(),
    debtsPreview: (start, end) => {
      const rows = debtsPreview.all(start, end)
      return {
        count: compact(rows[0]?.totalCount ?? 0n),
        periodBalance: compact(rows[0]?.periodBalance ?? 0n),
        rows: rows.map(({ id, debtor, createdAt, balance }) =>
          ({ id: compact(id), debtor, createdAt, balance: compact(balance) })),
      }
    },
    products: () => products.all(),
    alerts: () => alerts.all(),
  }
}

module.exports = { createDashboardRepository }
